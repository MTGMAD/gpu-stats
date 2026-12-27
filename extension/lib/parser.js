// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Contributors to GPU Stats

const EXPECTED_PREFIX_COLUMNS = 12;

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
    if (!trimmed || trimmed === '-' || trimmed.startsWith('[') || trimmed.toUpperCase() === 'N/A')
        return null;

    const value = Number(trimmed);
    return Number.isFinite(value) ? value : null;
}

/**
 * Parse a string CSV field emitted by nvidia-smi, returning null for sentinel values.
 *
 * @param {string|undefined} raw
 * @returns {string|null}
 */
export function parseTextField(raw) {
    if (typeof raw !== 'string')
        return null;

    const trimmed = raw.trim();
    if (!trimmed || trimmed === '-' || trimmed.startsWith('[') || trimmed.toUpperCase() === 'N/A')
        return null;

    return trimmed;
}

/**
 * Parse stdout from a single nvidia-smi CSV query into normalized per-GPU objects.
 * Expected column order matches NVIDIA_SMI_QUERY_FIELDS:
 *   index, utilization.gpu, temperature.gpu, memory.used, memory.total,
 *   fan.speed, power.draw, power.limit, clocks.current.graphics,
 *   clocks.current.memory, pstate, driver_version, name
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
 *   graphicsClockMHz: number|null,
 *   memoryClockMHz: number|null,
 *   pstate: string|null,
 *   driverVersion: string|null,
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
        if (parts.length < EXPECTED_PREFIX_COLUMNS + 1)
            continue;

        const parsedIndex = parseNumericField(parts[0]);
        const index = parsedIndex !== null ? Math.trunc(parsedIndex) : gpus.length;
        const name = parts.slice(EXPECTED_PREFIX_COLUMNS).join(',').trim() || `GPU ${index}`;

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
            graphicsClockMHz: parseNumericField(parts[8]),
            memoryClockMHz: parseNumericField(parts[9]),
            pstate: parseTextField(parts[10]),
            driverVersion: parseTextField(parts[11]),
        });
    }

    return gpus;
}

/**
 * Extract the clean executable basename from a pmon command string, stripping directory
 * prefixes and trailing CLI flags (e.g. "/usr/bin/chrome --render-node=/dev/dri/renderD129" -> "chrome").
 *
 * @param {string} rawCommand
 * @returns {string}
 */
function shortProcessName(rawCommand) {
    const trimmed = rawCommand.trim();
    if (!trimmed)
        return '';

    const flagIdx = trimmed.search(/\s+-/);
    const executable = (flagIdx >= 0 ? trimmed.slice(0, flagIdx) : trimmed).trim();
    const slashIdx = executable.lastIndexOf('/');
    return slashIdx >= 0 ? executable.slice(slashIdx + 1) : executable;
}

/**
 * Parse stdout from `nvidia-smi pmon -c 1 -s m` into top GPU processes sorted by VRAM usage.
 * Reads the `# gpu ...` header dynamically so it works across older and newer drivers
 * (including drivers that add columns such as `ccpm`).
 *
 * @param {string} stdout
 * @param {number} [maxProcesses]
 * @returns {Array<{
 *   gpuIndex: number,
 *   pid: number,
 *   type: string,
 *   memoryMiB: number|null,
 *   name: string,
 * }>}
 */
export function parsePmonOutput(stdout, maxProcesses = 5) {
    if (typeof stdout !== 'string' || !stdout.trim())
        return [];

    let colGpu = 0;
    let colPid = 1;
    let colType = 2;
    let colFb = 3;
    let colCommand = 4;

    const rows = [];
    const lines = stdout.split(/\r?\n/);

    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line)
            continue;

        if (line.startsWith('#')) {
            const headerTokens = line.replace(/^#+\s*/, '').split(/\s+/).map(t => t.toLowerCase());
            if (headerTokens.includes('gpu') && headerTokens.includes('pid') && headerTokens.includes('command')) {
                colGpu = headerTokens.indexOf('gpu');
                colPid = headerTokens.indexOf('pid');
                colType = headerTokens.includes('type') ? headerTokens.indexOf('type') : -1;
                colFb = headerTokens.includes('fb') ? headerTokens.indexOf('fb') : -1;
                colCommand = headerTokens.indexOf('command');
            }
            continue;
        }

        const tokens = line.split(/\s+/);
        const minCols = Math.max(colGpu, colPid, colCommand) + 1;
        if (tokens.length < minCols)
            continue;

        const pid = parseNumericField(tokens[colPid]);
        if (pid === null)
            continue;

        const gpuIndex = parseNumericField(tokens[colGpu]);
        const memoryMiB = colFb >= 0 ? parseNumericField(tokens[colFb]) : null;
        const type = colType >= 0 ? (parseTextField(tokens[colType]) ?? '') : '';
        const rawName = tokens.slice(colCommand).join(' ');
        const name = shortProcessName(rawName) || `PID ${Math.trunc(pid)}`;

        rows.push({
            gpuIndex: gpuIndex !== null ? Math.trunc(gpuIndex) : 0,
            pid: Math.trunc(pid),
            type,
            memoryMiB,
            name,
        });
    }

    rows.sort((a, b) => {
        const memA = a.memoryMiB ?? -1;
        const memB = b.memoryMiB ?? -1;
        if (memB !== memA)
            return memB - memA;
        return a.pid - b.pid;
    });

    return rows.slice(0, maxProcesses);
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
