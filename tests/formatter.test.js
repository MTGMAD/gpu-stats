// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Contributors to NVIDIA GPU Stats Revived

import assert from 'node:assert/strict';
import test from 'node:test';

import {METRIC_KEYS} from '../extension/lib/constants.js';
import {
    NA_TEXT,
    celsiusToFahrenheit,
    formatMetric,
    formatPercent,
    formatPower,
    formatTemperature,
    formatVram,
    getTemperatureLevel,
    getUsageLevel,
} from '../extension/lib/formatter.js';

test('formatVram formats GB used/total, GB used, and percentage cleanly', () => {
    assert.equal(formatVram(11469, 16384, 'gb-used-total'), '11.2 / 16 GB');
    assert.equal(formatVram(22528, 24564, 'gb-used-total'), '22.0 / 24 GB');
    assert.equal(formatVram(8192, 16000, 'gb-used-total'), '8.0 / 15.6 GB');
    assert.equal(formatVram(11469, 16384, 'gb-used'), '11.2 GB');
    assert.equal(formatVram(11469, 16384, 'percent'), '70%');

    assert.equal(formatVram(null, 16384, 'gb-used-total'), NA_TEXT);
    assert.equal(formatVram(1024, 0, 'percent'), NA_TEXT);
    assert.equal(formatVram(1024, null, 'gb-used-total'), '1.0 GB');
});

test('formatTemperature converts Celsius and Fahrenheit and handles missing values', () => {
    assert.equal(celsiusToFahrenheit(0), 32);
    assert.equal(celsiusToFahrenheit(100), 212);

    assert.equal(formatTemperature(64, 'celsius'), '64°C');
    assert.equal(formatTemperature(64, 'fahrenheit'), '147°F');
    assert.equal(formatTemperature(null, 'celsius'), NA_TEXT);
});

test('getTemperatureLevel evaluates warning, critical, and optional low levels correctly', () => {
    const opts = {enabled: true, warningC: 75, criticalC: 85};
    assert.equal(getTemperatureLevel(60, opts), 'normal');
    assert.equal(getTemperatureLevel(60, {...opts, colorLow: true}), 'low');
    assert.equal(getTemperatureLevel(74, opts), 'normal');
    assert.equal(getTemperatureLevel(75, opts), 'warning');
    assert.equal(getTemperatureLevel(84, opts), 'warning');
    assert.equal(getTemperatureLevel(85, opts), 'critical');
    assert.equal(getTemperatureLevel(92, opts), 'critical');
    assert.equal(getTemperatureLevel(null, opts), 'normal');
    assert.equal(getTemperatureLevel(95, {...opts, enabled: false}), 'normal');
});

test('getUsageLevel classifies percentages into low, warning, and critical when enabled', () => {
    const opts = {enabled: true, warningPct: 50, criticalPct: 80};
    assert.equal(getUsageLevel(0, opts), 'low');
    assert.equal(getUsageLevel(49.9, opts), 'low');
    assert.equal(getUsageLevel(50, opts), 'warning');
    assert.equal(getUsageLevel(79.9, opts), 'warning');
    assert.equal(getUsageLevel(80, opts), 'critical');
    assert.equal(getUsageLevel(100, opts), 'critical');
    assert.equal(getUsageLevel(null, opts), 'normal');
    assert.equal(getUsageLevel(90, {...opts, enabled: false}), 'normal');
});

test('formatPower and formatPercent handle numeric and null inputs', () => {
    assert.equal(formatPower(185.4), '185W');
    assert.equal(formatPower(185.6), '186W');
    assert.equal(formatPower(null), NA_TEXT);

    assert.equal(formatPercent(42), '42%');
    assert.equal(formatPercent(null), NA_TEXT);
});

test('formatMetric defaults to neutral usage colors when usageColorEnabled is false', () => {
    const gpu = {
        index: 0,
        name: 'RTX 4080',
        utilization: 68,
        temperature: 86,
        memoryUsedMiB: 12288,
        memoryTotalMiB: 16384,
        fan: 60,
        power: 249.8,
        powerLimit: 320,
    };

    const opts = {
        vramFormat: 'gb-used-total',
        tempUnit: 'celsius',
        tempColorEnabled: true,
        tempWarningC: 75,
        tempCriticalC: 85,
        usageColorEnabled: false,
        usageWarningPct: 50,
        usageCriticalPct: 80,
    };

    assert.deepEqual(formatMetric(METRIC_KEYS.UTILIZATION, gpu, opts), {text: '68%', level: 'normal'});
    assert.deepEqual(formatMetric(METRIC_KEYS.TEMPERATURE, gpu, opts), {text: '86°C', level: 'critical'});
    assert.deepEqual(formatMetric(METRIC_KEYS.MEMORY, gpu, opts), {text: '12.0 / 16 GB', level: 'normal'});
    assert.deepEqual(formatMetric(METRIC_KEYS.POWER, gpu, opts), {text: '250W', level: 'normal'});
    assert.deepEqual(formatMetric(METRIC_KEYS.FAN, gpu, opts), {text: '60%', level: 'normal'});
    assert.deepEqual(formatMetric(METRIC_KEYS.TEMPERATURE, null, opts), {text: NA_TEXT, level: 'normal'});
});

test('formatMetric applies muted green/orange/red levels across all 5 metrics when opted in', () => {
    const gpu = {
        index: 0,
        name: 'RTX 4080',
        utilization: 25,
        temperature: 62,
        memoryUsedMiB: 11469,
        memoryTotalMiB: 16384,
        fan: 85,
        power: 288,
        powerLimit: 320,
    };

    const opts = {
        vramFormat: 'gb-used-total',
        tempUnit: 'celsius',
        tempColorEnabled: true,
        tempWarningC: 75,
        tempCriticalC: 85,
        usageColorEnabled: true,
        usageWarningPct: 50,
        usageCriticalPct: 80,
    };

    assert.deepEqual(formatMetric(METRIC_KEYS.UTILIZATION, gpu, opts), {text: '25%', level: 'low'});
    assert.deepEqual(formatMetric(METRIC_KEYS.TEMPERATURE, gpu, opts), {text: '62°C', level: 'low'});
    assert.deepEqual(formatMetric(METRIC_KEYS.MEMORY, gpu, opts), {text: '11.2 / 16 GB', level: 'warning'});
    assert.deepEqual(formatMetric(METRIC_KEYS.POWER, gpu, opts), {text: '288W', level: 'critical'});
    assert.deepEqual(formatMetric(METRIC_KEYS.FAN, gpu, opts), {text: '85%', level: 'critical'});

    // Missing power.limit falls back cleanly to normal without error
    const noLimitGpu = {...gpu, powerLimit: null};
    assert.deepEqual(formatMetric(METRIC_KEYS.POWER, noLimitGpu, opts), {text: '288W', level: 'normal'});
});
