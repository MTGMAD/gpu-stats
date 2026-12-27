// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Contributors to GPU Stats

import assert from 'node:assert/strict';
import test from 'node:test';

import {METRIC_KEYS} from '../extension/lib/constants.js';
import {
    NA_TEXT,
    celsiusToFahrenheit,
    formatGpuSubtitle,
    formatMetric,
    formatPercent,
    formatPower,
    formatProcessMemory,
    formatTemperature,
    formatVram,
    getTemperatureLevel,
    getTemperatureRatio,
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

test('getTemperatureRatio normalizes Celsius onto 0..1 with clamping', () => {
    assert.equal(getTemperatureRatio(25, 85), 0);
    assert.equal(getTemperatureRatio(10, 85), 0);
    assert.equal(getTemperatureRatio(60, 85), 0.5);
    assert.equal(getTemperatureRatio(95, 85), 1);
    assert.equal(getTemperatureRatio(110, 85), 1);
    assert.equal(getTemperatureRatio(null, 85), null);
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

    assert.deepEqual(formatMetric(METRIC_KEYS.UTILIZATION, gpu, opts), {text: '68%', level: 'normal', ratio: 0.68});
    assert.equal(formatMetric(METRIC_KEYS.TEMPERATURE, gpu, opts).text, '86°C');
    assert.equal(formatMetric(METRIC_KEYS.TEMPERATURE, gpu, opts).level, 'critical');
    assert.deepEqual(formatMetric(METRIC_KEYS.MEMORY, gpu, opts), {
        text: '12.0 / 16 GB',
        level: 'normal',
        ratio: 0.75,
    });
    assert.equal(formatMetric(METRIC_KEYS.POWER, gpu, opts).text, '250W');
    assert.equal(formatMetric(METRIC_KEYS.POWER, gpu, opts).level, 'normal');
    assert.ok(Math.abs(formatMetric(METRIC_KEYS.POWER, gpu, opts).ratio - (249.8 / 320)) < 1e-6);
    assert.deepEqual(formatMetric(METRIC_KEYS.FAN, gpu, opts), {text: '60%', level: 'normal', ratio: 0.6});
    assert.deepEqual(formatMetric(METRIC_KEYS.TEMPERATURE, null, opts), {text: NA_TEXT, level: 'normal', ratio: null});
});

test('formatMetric applies muted green/orange/red levels and bar ratios across all 5 metrics when opted in', () => {
    const gpu = {
        index: 0,
        name: 'RTX 4080',
        utilization: 25,
        temperature: 60,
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

    assert.deepEqual(formatMetric(METRIC_KEYS.UTILIZATION, gpu, opts), {text: '25%', level: 'low', ratio: 0.25});
    assert.deepEqual(formatMetric(METRIC_KEYS.TEMPERATURE, gpu, opts), {text: '60°C', level: 'low', ratio: 0.5});
    assert.equal(formatMetric(METRIC_KEYS.MEMORY, gpu, opts).text, '11.2 / 16 GB');
    assert.equal(formatMetric(METRIC_KEYS.MEMORY, gpu, opts).level, 'warning');
    assert.ok(Math.abs(formatMetric(METRIC_KEYS.MEMORY, gpu, opts).ratio - (11469 / 16384)) < 1e-6);
    assert.deepEqual(formatMetric(METRIC_KEYS.POWER, gpu, opts), {text: '288W', level: 'critical', ratio: 0.9});
    assert.deepEqual(formatMetric(METRIC_KEYS.FAN, gpu, opts), {text: '85%', level: 'critical', ratio: 0.85});

    // Missing power.limit falls back cleanly to normal and null ratio without error
    const noLimitGpu = {...gpu, powerLimit: null};
    assert.deepEqual(formatMetric(METRIC_KEYS.POWER, noLimitGpu, opts), {text: '288W', level: 'normal', ratio: null});
});

test('formatGpuSubtitle formats P-state, GPU/VRAM clocks, and driver version gracefully', () => {
    assert.equal(
        formatGpuSubtitle({
            pstate: 'P8',
            graphicsClockMHz: 210,
            memoryClockMHz: 405,
            driverVersion: '570.124.04',
        }),
        'P8 · 210 / 405 MHz · Driver 570.124.04'
    );
    assert.equal(
        formatGpuSubtitle({
            pstate: 'P0',
            graphicsClockMHz: 2505,
            memoryClockMHz: null,
            driverVersion: null,
        }),
        'P0 · 2505 MHz'
    );
    assert.equal(formatGpuSubtitle(null), '');
});

test('formatProcessMemory formats MiB as MB or GB cleanly', () => {
    assert.equal(formatProcessMemory(420), '420 MB');
    assert.equal(formatProcessMemory(1024), '1.0 GB');
    assert.equal(formatProcessMemory(9420), '9.2 GB');
    assert.equal(formatProcessMemory(null), '—');
});
