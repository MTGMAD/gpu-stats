// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Contributors to NVIDIA GPU Stats Revived

import {METRIC_KEYS} from './constants.js';

export const NA_TEXT = 'N/A';

const MIB_PER_GIB = 1024;

/**
 * Convert degrees Celsius to Fahrenheit.
 *
 * @param {number} celsius
 * @returns {number}
 */
export function celsiusToFahrenheit(celsius) {
    return (celsius * 9) / 5 + 32;
}

/**
 * Format a percentage reading (GPU utilization or fan speed).
 *
 * @param {number|null|undefined} value
 * @returns {string}
 */
export function formatPercent(value) {
    if (typeof value !== 'number' || !Number.isFinite(value))
        return NA_TEXT;

    return `${Math.round(value)}%`;
}

/**
 * Format a temperature reading from Celsius into the selected display unit.
 *
 * @param {number|null|undefined} celsius
 * @param {'celsius'|'fahrenheit'} unit
 * @returns {string}
 */
export function formatTemperature(celsius, unit = 'celsius') {
    if (typeof celsius !== 'number' || !Number.isFinite(celsius))
        return NA_TEXT;

    if (unit === 'fahrenheit')
        return `${Math.round(celsiusToFahrenheit(celsius))}°F`;

    return `${Math.round(celsius)}°C`;
}

/**
 * Classify a Celsius temperature against user-defined warning/critical thresholds.
 *
 * @param {number|null|undefined} celsius
 * @param {{enabled?: boolean, warningC?: number, criticalC?: number, colorLow?: boolean}} options
 * @returns {'normal'|'low'|'warning'|'critical'}
 */
export function getTemperatureLevel(celsius, options = {}) {
    const {
        enabled = true,
        warningC = 75,
        criticalC = 85,
        colorLow = false,
    } = options;

    if (!enabled || typeof celsius !== 'number' || !Number.isFinite(celsius))
        return 'normal';

    if (celsius >= criticalC)
        return 'critical';

    if (celsius >= warningC)
        return 'warning';

    return colorLow ? 'low' : 'normal';
}

/**
 * Classify a percentage metric (0-100%) into muted green (low), orange (warning), or red (critical).
 *
 * @param {number|null|undefined} percent
 * @param {{enabled?: boolean, warningPct?: number, criticalPct?: number}} options
 * @returns {'normal'|'low'|'warning'|'critical'}
 */
export function getUsageLevel(percent, options = {}) {
    const {
        enabled = false,
        warningPct = 50,
        criticalPct = 80,
    } = options;

    if (!enabled || typeof percent !== 'number' || !Number.isFinite(percent))
        return 'normal';

    if (percent >= criticalPct)
        return 'critical';

    if (percent >= warningPct)
        return 'warning';

    return 'low';
}

/**
 * Compute a percentage from a numerator and positive denominator, returning null if unavailable.
 *
 * @param {number|null|undefined} value
 * @param {number|null|undefined} total
 * @returns {number|null}
 */
function ratioPercent(value, total) {
    if (typeof value !== 'number' || !Number.isFinite(value))
        return null;
    if (typeof total !== 'number' || !Number.isFinite(total) || total <= 0)
        return null;

    return (value / total) * 100;
}

/**
 * Format a GiB total cleanly (e.g. 16.0 -> "16", 15.6 -> "15.6").
 *
 * @param {number} gib
 * @returns {string}
 */
function formatTotalGiB(gib) {
    const rounded = Math.round(gib * 10) / 10;
    return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
}

/**
 * Format VRAM usage from MiB values returned by nvidia-smi.
 *
 * @param {number|null|undefined} usedMiB
 * @param {number|null|undefined} totalMiB
 * @param {'gb-used-total'|'gb-used'|'percent'} format
 * @returns {string}
 */
export function formatVram(usedMiB, totalMiB, format = 'gb-used-total') {
    const hasUsed = typeof usedMiB === 'number' && Number.isFinite(usedMiB);
    const hasTotal = typeof totalMiB === 'number' && Number.isFinite(totalMiB) && totalMiB > 0;

    if (!hasUsed)
        return NA_TEXT;

    if (format === 'percent') {
        if (!hasTotal)
            return NA_TEXT;
        return `${Math.round((usedMiB / totalMiB) * 100)}%`;
    }

    const usedGiB = usedMiB / MIB_PER_GIB;
    if (format === 'gb-used' || !hasTotal)
        return `${usedGiB.toFixed(1)} GB`;

    const totalGiB = totalMiB / MIB_PER_GIB;
    return `${usedGiB.toFixed(1)} / ${formatTotalGiB(totalGiB)} GB`;
}

/**
 * Format GPU power draw in Watts.
 *
 * @param {number|null|undefined} watts
 * @returns {string}
 */
export function formatPower(watts) {
    if (typeof watts !== 'number' || !Number.isFinite(watts))
        return NA_TEXT;

    return `${Math.round(watts)}W`;
}

/**
 * Format any supported metric for display along with its alert/usage color level.
 *
 * @param {string} metricKey
 * @param {object|null} gpu
 * @param {{
 *   vramFormat?: 'gb-used-total'|'gb-used'|'percent',
 *   tempUnit?: 'celsius'|'fahrenheit',
 *   tempColorEnabled?: boolean,
 *   tempWarningC?: number,
 *   tempCriticalC?: number,
 *   usageColorEnabled?: boolean,
 *   usageWarningPct?: number,
 *   usageCriticalPct?: number,
 * }} options
 * @returns {{text: string, level: 'normal'|'low'|'warning'|'critical'}}
 */
export function formatMetric(metricKey, gpu, options = {}) {
    if (!gpu)
        return {text: NA_TEXT, level: 'normal'};

    const usageOpts = {
        enabled: options.usageColorEnabled,
        warningPct: options.usageWarningPct,
        criticalPct: options.usageCriticalPct,
    };

    switch (metricKey) {
    case METRIC_KEYS.UTILIZATION:
        return {
            text: formatPercent(gpu.utilization),
            level: getUsageLevel(gpu.utilization, usageOpts),
        };
    case METRIC_KEYS.TEMPERATURE:
        return {
            text: formatTemperature(gpu.temperature, options.tempUnit),
            level: getTemperatureLevel(gpu.temperature, {
                enabled: options.tempColorEnabled,
                warningC: options.tempWarningC,
                criticalC: options.tempCriticalC,
                colorLow: Boolean(options.usageColorEnabled),
            }),
        };
    case METRIC_KEYS.MEMORY:
        return {
            text: formatVram(gpu.memoryUsedMiB, gpu.memoryTotalMiB, options.vramFormat),
            level: getUsageLevel(ratioPercent(gpu.memoryUsedMiB, gpu.memoryTotalMiB), usageOpts),
        };
    case METRIC_KEYS.POWER:
        return {
            text: formatPower(gpu.power),
            level: getUsageLevel(ratioPercent(gpu.power, gpu.powerLimit), usageOpts),
        };
    case METRIC_KEYS.FAN:
        return {
            text: formatPercent(gpu.fan),
            level: getUsageLevel(gpu.fan, usageOpts),
        };
    default:
        return {text: NA_TEXT, level: 'normal'};
    }
}
