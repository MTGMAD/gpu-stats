// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Contributors to NVIDIA GPU Stats Revived

const EXPECTED_NUMERIC_COLUMNS = 8;

/**
 * Parse a numeric CSV field emitted by nvidia-smi (--format=csv,noheader,nounits).
 * Returns null for missing, N/A, or unsupported readings instead of NaN.
 *
 * @param {string|undefined} raw
 * @returns {number|null}
 */
export function parseNumericField(raw) {
    if (typeof raw !== 'string')
        return null;

    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('[') || trimmed.toUpperCase() === 'N/A')
        return null;

    const value = Number(trimmed);
    return Number.isFinite(value) ? value : null;
}

/**
 * Parse stdout from a single nvidia-smi CSV query into normalized per-GPU objects.
 * Expected column order matches NVIDIA_SMI_QUERY_FIELDS:
 *   index, utilization.gpu, temperature.gpu, memory.used, memory.total,
 *   fan.speed, power.draw, power.limit, name
 *
 * @param {string} stdout
 * @returns {Array<{
 *   index: number,
 *   name: string,
 *   utilization: number|null,
 *   temperature: number|null,
 *   memoryUsedMiB: number|null,
 *   memoryTotalMiB: number|null,
 *   fan: number|null,
 *   power: number|null,
 *   powerLimit: number|null,
 * }>}
 */
export function parseSmiOutput(stdout) {
    if (typeof stdout !== 'string' || !stdout.trim())
        return [];

    const gpus = [];
    const lines = stdout.split(/\r?\n/);

    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line)
            continue;

        const parts = line.split(',');
        if (parts.length < EXPECTED_NUMERIC_COLUMNS + 1)
            continue;

        const parsedIndex = parseNumericField(parts[0]);
        const index = parsedIndex !== null ? Math.trunc(parsedIndex) : gpus.length;
        const name = parts.slice(EXPECTED_NUMERIC_COLUMNS).join(',').trim() || `NVIDIA GPU ${index}`;

        gpus.push({
            index,
            name,
            utilization: parseNumericField(parts[1]),
            temperature: parseNumericField(parts[2]),
            memoryUsedMiB: parseNumericField(parts[3]),
            memoryTotalMiB: parseNumericField(parts[4]),
            fan: parseNumericField(parts[5]),
            power: parseNumericField(parts[6]),
            powerLimit: parseNumericField(parts[7]),
        });
    }

    return gpus;
}

const NVIDIA_VENDOR_ID = '0x10de';
const GPU_CLASS_PREFIXES = ['0x0300', '0x0302'];

/**
 * Determine whether a PCI vendor + class ID pair represents an NVIDIA GPU (VGA or 3D controller).
 *
 * @param {string|null|undefined} vendor
 * @param {string|null|undefined} pciClass
 * @returns {boolean}
 */
export function isNvidiaDisplayDevice(vendor, pciClass) {
    if (typeof vendor !== 'string' || typeof pciClass !== 'string')
        return false;

    const normalizedVendor = vendor.trim().toLowerCase();
    const normalizedClass = pciClass.trim().toLowerCase();
    if (normalizedVendor !== NVIDIA_VENDOR_ID)
        return false;

    return GPU_CLASS_PREFIXES.some(prefix => normalizedClass.startsWith(prefix));
}

/**
 * Determine whether all discovered NVIDIA PCI devices are in runtime suspend (D3cold).
 *
 * @param {Array<string|null|undefined>} statuses
 * @returns {boolean}
 */
export function areAllDevicesSuspended(statuses) {
    if (!Array.isArray(statuses) || statuses.length === 0)
        return false;

    return statuses.every(status => typeof status === 'string' && status.trim().toLowerCase() === 'suspended');
}

