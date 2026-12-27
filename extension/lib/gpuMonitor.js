// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Contributors to GPU Stats

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {NVIDIA_SMI_ARGV, NVIDIA_SMI_PMON_ARGV} from './constants.js';
import {parsePmonOutput, parseSmiOutput} from './parser.js';
import {PciPowerMonitor} from './pciPower.js';

/**
 * Execute a subprocess asynchronously using Gio.Subprocess without blocking the GNOME Shell main thread.
 *
 * @param {readonly string[]} argv
 * @param {Gio.Cancellable|null} cancellable
 * @returns {Promise<string>}
 */
function execCommunicateAsync(argv, cancellable = null) {
    const proc = new Gio.Subprocess({
        argv: [...argv],
        flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE,
    });
    proc.init(cancellable);

    let cancelId = 0;
    if (cancellable instanceof Gio.Cancellable)
        cancelId = cancellable.connect(() => proc.force_exit());

    return new Promise((resolve, reject) => {
        proc.communicate_utf8_async(null, cancellable, (source, res) => {
            try {
                const [, stdout, stderr] = source.communicate_utf8_finish(res);
                if (!source.get_successful()) {
                    const status = source.get_exit_status();
                    const detail = stderr?.trim() || GLib.strerror(status) || `exit status ${status}`;
                    reject(new Error(detail));
                    return;
                }

                resolve(stdout ?? '');
            } catch (err) {
                reject(err);
            } finally {
                if (cancelId > 0 && cancellable instanceof Gio.Cancellable)
                    cancellable.disconnect(cancelId);
            }
        });
    });
}

/**
 * Single-call asynchronous NVIDIA GPU poller with Optimus D3cold sleep protection,
 * single-flight concurrency control, and on-demand VRAM process inspection.
 */
export class GpuMonitor {
    constructor() {
        this._cancellable = new Gio.Cancellable();
        this._pciPower = new PciPowerMonitor();
        this._inFlight = false;
        this._procInFlight = false;
    }

    /**
     * Poll NVIDIA GPU metrics once.
     * Returns null if a poll is already in flight or was cancelled during teardown.
     *
     * @param {{optimusPowerCheck?: boolean}} options
     * @returns {Promise<{
     *   state: 'ok'|'suspended'|'error',
     *   gpus: Array<object>,
     *   gpuCount: number,
     *   error: string|null,
     * }|null>}
     */
    async poll(options = {}) {
        const {optimusPowerCheck = true} = options;

        if (this._inFlight || !this._cancellable || this._cancellable.is_cancelled())
            return null;

        this._inFlight = true;
        const cancellable = this._cancellable;

        try {
            if (optimusPowerCheck) {
                const powerState = await this._pciPower.checkPowerState(cancellable);
                if (powerState.allSuspended) {
                    return {
                        state: 'suspended',
                        gpus: [],
                        gpuCount: powerState.gpuCount,
                        error: null,
                    };
                }
            }

            const stdout = await execCommunicateAsync(NVIDIA_SMI_ARGV, cancellable);
            const gpus = parseSmiOutput(stdout);

            if (gpus.length === 0) {
                return {
                    state: 'error',
                    gpus: [],
                    gpuCount: 0,
                    error: 'nvidia-smi returned no GPU metrics',
                };
            }

            return {
                state: 'ok',
                gpus,
                gpuCount: gpus.length,
                error: null,
            };
        } catch (err) {
            if (err.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                return null;

            return {
                state: 'error',
                gpus: [],
                gpuCount: 0,
                error: err.message || String(err),
            };
        } finally {
            this._inFlight = false;
        }
    }

    /**
     * Fetch top VRAM-using GPU processes on demand (only called when dropdown menu opens).
     * Respects Optimus D3cold sleep check so opening the menu never wakes a suspended dGPU.
     *
     * @param {{optimusPowerCheck?: boolean, maxProcesses?: number}} options
     * @returns {Promise<{state: 'ok'|'suspended'|'error', processes: Array<object>}|null>}
     */
    async pollProcesses(options = {}) {
        const {optimusPowerCheck = true, maxProcesses = 5} = options;

        if (this._procInFlight || !this._cancellable || this._cancellable.is_cancelled())
            return null;

        this._procInFlight = true;
        const cancellable = this._cancellable;

        try {
            if (optimusPowerCheck) {
                const powerState = await this._pciPower.checkPowerState(cancellable);
                if (powerState.allSuspended)
                    return {state: 'suspended', processes: []};
            }

            const stdout = await execCommunicateAsync(NVIDIA_SMI_PMON_ARGV, cancellable);
            return {
                state: 'ok',
                processes: parsePmonOutput(stdout, maxProcesses),
            };
        } catch (err) {
            if (err.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                return null;

            return {state: 'error', processes: []};
        } finally {
            this._procInFlight = false;
        }
    }

    destroy() {
        if (this._cancellable) {
            this._cancellable.cancel();
            this._cancellable = null;
        }
        this._pciPower?.reset();
        this._pciPower = null;
        this._inFlight = false;
        this._procInFlight = false;
    }
}
