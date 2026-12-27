// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Contributors to GPU Stats

export const SETTINGS = Object.freeze({
    REFRESH_INTERVAL: 'refresh-interval',
    PANEL_POSITION: 'panel-position',
    PANEL_DISPLAY_STYLE: 'panel-display-style',
    SHOW_ICONS: 'show-icons',
    ITEM_SPACING: 'item-spacing',
    VISIBLE_METRICS: 'visible-metrics',
    VRAM_FORMAT: 'vram-format',
    TEMP_UNIT: 'temperature-unit',
    TEMP_COLOR_ENABLED: 'temp-color-enabled',
    TEMP_WARNING: 'temp-warning-threshold',
    TEMP_CRITICAL: 'temp-critical-threshold',
    USAGE_COLOR_ENABLED: 'usage-color-enabled',
    USAGE_WARNING: 'usage-warning-threshold',
    USAGE_CRITICAL: 'usage-critical-threshold',
    OPTIMUS_POWER_CHECK: 'optimus-power-check',
    SUSPENDED_BEHAVIOR: 'suspended-behavior',
});

export const METRIC_KEYS = Object.freeze({
    UTILIZATION: 'utilization',
    TEMPERATURE: 'temperature',
    MEMORY: 'memory',
    POWER: 'power',
    FAN: 'fan',
});

export const METRICS = Object.freeze([
    Object.freeze({
        key: METRIC_KEYS.UTILIZATION,
        label: 'GPU Utilization',
        icon: 'gpu-symbolic',
    }),
    Object.freeze({
        key: METRIC_KEYS.TEMPERATURE,
        label: 'Temperature',
        icon: 'temp-symbolic',
    }),
    Object.freeze({
        key: METRIC_KEYS.MEMORY,
        label: 'VRAM Usage',
        icon: 'vram-symbolic',
    }),
    Object.freeze({
        key: METRIC_KEYS.POWER,
        label: 'Power Draw',
        icon: 'power-symbolic',
    }),
    Object.freeze({
        key: METRIC_KEYS.FAN,
        label: 'Fan Speed',
        icon: 'fan-symbolic',
    }),
]);

export const PANEL_POSITIONS = Object.freeze([
    Object.freeze({value: 'left', label: 'Left'}),
    Object.freeze({value: 'center', label: 'Center'}),
    Object.freeze({value: 'right', label: 'Right'}),
]);

export const PANEL_DISPLAY_STYLES = Object.freeze([
    Object.freeze({value: 'numbers', label: 'Numbers only (Bars off)'}),
    Object.freeze({value: 'bars', label: 'Vertical Bars (Astra-style)'}),
    Object.freeze({value: 'bars-and-numbers', label: 'Vertical Bars + Numbers'}),
]);

export const VRAM_FORMATS = Object.freeze([
    Object.freeze({value: 'gb-used-total', label: 'GB (Used / Total)'}),
    Object.freeze({value: 'gb-used', label: 'GB (Used)'}),
    Object.freeze({value: 'percent', label: 'Percentage (%)'}),
]);

export const TEMP_UNITS = Object.freeze([
    Object.freeze({value: 'celsius', label: 'Celsius (°C)'}),
    Object.freeze({value: 'fahrenheit', label: 'Fahrenheit (°F)'}),
]);

export const SUSPENDED_BEHAVIORS = Object.freeze([
    Object.freeze({value: 'show-suspended', label: 'Show "Suspended" label'}),
    Object.freeze({value: 'hide-metrics', label: 'Hide metrics (icon only)'}),
]);

export const NVIDIA_SMI_QUERY_FIELDS = Object.freeze([
    'index',
    'utilization.gpu',
    'temperature.gpu',
    'memory.used',
    'memory.total',
    'fan.speed',
    'power.draw',
    'power.limit',
    'clocks.current.graphics',
    'clocks.current.memory',
    'pstate',
    'driver_version',
    'name',
]);

export const NVIDIA_SMI_ARGV = Object.freeze([
    'nvidia-smi',
    `--query-gpu=${NVIDIA_SMI_QUERY_FIELDS.join(',')}`,
    '--format=csv,noheader,nounits',
]);

export const NVIDIA_SMI_PMON_ARGV = Object.freeze([
    'nvidia-smi',
    'pmon',
    '-c',
    '1',
    '-s',
    'm',
]);
