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
 * @param {{enabled?: boolean, warningC?: number, criticalC?: number}} options
 * @returns {'normal'|'warning'|'critical'}
 */
export function getTemperatureLevel(celsius, options = {}) {
    const {
        enabled = true,
        warningC = 75,
        criticalC = 85,
    } = options;

    if (!enabled || typeof celsius !== 'number' || !Number.isFinite(celsius))
        return 'normal';

    if (celsius >= criticalC)
        return 'critical';

    if (celsius >= warningC)
        return 'warning';

    return 'normal';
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
 * Format any supported metric for display along with its alert level.
 *
 * @param {string} metricKey
 * @param {object|null} gpu
 * @param {{
 *   vramFormat?: 'gb-used-total'|'gb-used'|'percent',
 *   tempUnit?: 'celsius'|'fahrenheit',
 *   tempColorEnabled?: boolean,
 *   tempWarningC?: number,
 *   tempCriticalC?: number,
 * }} options
 * @returns {{text: string, level: 'normal'|'warning'|'critical'}}
 */
export function formatMetric(metricKey, gpu, options = {}) {
    if (!gpu)
        return {text: NA_TEXT, level: 'normal'};

    switch (metricKey) {
    case METRIC_KEYS.UTILIZATION:
        return {text: formatPercent(gpu.utilization), level: 'normal'};
    case METRIC_KEYS.TEMPERATURE:
        return {
            text: formatTemperature(gpu.temperature, options.tempUnit),
            level: getTemperatureLevel(gpu.temperature, {
                enabled: options.tempColorEnabled,
                warningC: options.tempWarningC,
                criticalC: options.tempCriticalC,
            }),
        };
    case METRIC_KEYS.MEMORY:
        return {
            text: formatVram(gpu.memoryUsedMiB, gpu.memoryTotalMiB, options.vramFormat),
            level: 'normal',
        };
    case METRIC_KEYS.POWER:
        return {text: formatPower(gpu.power), level: 'normal'};
    case METRIC_KEYS.FAN:
        return {text: formatPercent(gpu.fan), level: 'normal'};
    default:
        return {text: NA_TEXT, level: 'normal'};
    }
}
