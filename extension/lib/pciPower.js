// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Contributors to NVIDIA GPU Stats Revived

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {areAllDevicesSuspended, isNvidiaDisplayDevice} from './parser.js';

const PCI_DEVICES_DIR = '/sys/bus/pci/devices';

const UTF8_DECODER = new TextDecoder('utf-8');

/**
 * Read a small UTF-8 sysfs text file asynchronously without blocking the main loop.
 *
 * @param {string} path
 * @param {Gio.Cancellable|null} cancellable
 * @returns {Promise<string|null>}
 */
function readTextFileAsync(path, cancellable) {
    const file = Gio.File.new_for_path(path);

    return new Promise((resolve, reject) => {
        file.load_contents_async(cancellable, (source, res) => {
            try {
                const [, bytes] = source.load_contents_finish(res);
                resolve(UTF8_DECODER.decode(bytes).trim());
            } catch (err) {
                if (err.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)) {
                    reject(err);
                    return;
                }
                resolve(null);
            }
        });
    });
}

/**
 * List entry names in a directory asynchronously.
 *
 * @param {string} dirPath
 * @param {Gio.Cancellable|null} cancellable
 * @returns {Promise<string[]>}
 */
function listDirectoryAsync(dirPath, cancellable) {
    const dir = Gio.File.new_for_path(dirPath);

    return new Promise((resolve, reject) => {
        dir.enumerate_children_async(
            Gio.FILE_ATTRIBUTE_STANDARD_NAME,
            Gio.FileQueryInfoFlags.NONE,
            GLib.PRIORITY_DEFAULT,
            cancellable,
            (source, res) => {
                let enumerator;
                try {
                    enumerator = source.enumerate_children_finish(res);
                } catch (err) {
                    if (err.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)) {
                        reject(err);
                        return;
                    }
                    resolve([]);
                    return;
                }

                const names = [];
                const readNextBatch = () => {
                    enumerator.next_files_async(64, GLib.PRIORITY_DEFAULT, cancellable, (enumObj, batchRes) => {
                        try {
                            const files = enumObj.next_files_finish(batchRes);
                            if (files.length === 0) {
                                enumObj.close_async(GLib.PRIORITY_DEFAULT, null, () => {});
                                resolve(names);
                                return;
                            }

                            for (const info of files)
                                names.push(info.get_name());

                            readNextBatch();
                        } catch (err) {
                            enumObj.close_async(GLib.PRIORITY_DEFAULT, null, () => {});
                            if (err.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)) {
                                reject(err);
                                return;
                            }
                            resolve(names);
                        }
                    });
                };

                readNextBatch();
            }
        );
    });
}

/**
 * Inspects /sys/bus/pci/devices/<slot>/power/runtime_status asynchronously so
 * Optimus laptops do not wake a sleeping NVIDIA dGPU by invoking nvidia-smi.
 */
export class PciPowerMonitor {
    constructor(pciDevicesDir = PCI_DEVICES_DIR) {
        this._pciDevicesDir = pciDevicesDir;
        this._nvidiaSlots = null;
    }

    /**
     * Discover and cache PCI slots belonging to NVIDIA display/3D controllers.
     *
     * @param {Gio.Cancellable|null} cancellable
     * @returns {Promise<string[]>}
     */
    async _discoverNvidiaSlots(cancellable) {
        if (this._nvidiaSlots !== null)
            return this._nvidiaSlots;

        const entries = await listDirectoryAsync(this._pciDevicesDir, cancellable);
        const slots = [];

        for (const slot of entries) {
            const basePath = `${this._pciDevicesDir}/${slot}`;
            const [vendor, pciClass] = await Promise.all([
                readTextFileAsync(`${basePath}/vendor`, cancellable),
                readTextFileAsync(`${basePath}/class`, cancellable),
            ]);

            if (isNvidiaDisplayDevice(vendor, pciClass))
                slots.push(slot);
        }

        slots.sort();
        this._nvidiaSlots = slots;
        return this._nvidiaSlots;
    }

    /**
     * Check runtime power state of all discovered NVIDIA GPUs without waking them.
     *
     * @param {Gio.Cancellable|null} cancellable
     * @returns {Promise<{gpuCount: number, allSuspended: boolean, statuses: Array<string|null>}>}
     */
    async checkPowerState(cancellable) {
        const slots = await this._discoverNvidiaSlots(cancellable);
        if (slots.length === 0) {
            return {
                gpuCount: 0,
                allSuspended: false,
                statuses: [],
            };
        }

        const statuses = await Promise.all(
            slots.map(slot => readTextFileAsync(`${this._pciDevicesDir}/${slot}/power/runtime_status`, cancellable))
        );

        return {
            gpuCount: slots.length,
            allSuspended: areAllDevicesSuspended(statuses),
            statuses,
        };
    }

    reset() {
        this._nvidiaSlots = null;
    }
}
