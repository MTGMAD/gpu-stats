// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Contributors to NVIDIA GPU Stats Revived

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    METRICS,
    PANEL_DISPLAY_STYLES,
    PANEL_POSITIONS,
    SETTINGS,
    SUSPENDED_BEHAVIORS,
    TEMP_UNITS,
    VRAM_FORMATS,
} from './lib/constants.js';

/**
 * Create a string-backed Adw.ComboRow synchronized with a GSettings string key.
 *
 * @param {{
 *   settings: Gio.Settings,
 *   key: string,
 *   title: string,
 *   subtitle?: string,
 *   options: ReadonlyArray<{value: string, label: string}>,
 *   settingsSignals: number[],
 * }} params
 * @returns {Adw.ComboRow}
 */
function createStringComboRow({settings, key, title, subtitle, options, settingsSignals}) {
    const model = Gtk.StringList.new(options.map(option => option.label));
    const row = new Adw.ComboRow({
        title,
        subtitle: subtitle ?? '',
        model,
    });

    const syncFromSettings = () => {
        const currentValue = settings.get_string(key);
        const index = options.findIndex(option => option.value === currentValue);
        row.selected = index >= 0 ? index : 0;
    };

    syncFromSettings();

    row.connect('notify::selected', () => {
        const chosen = options[row.selected];
        if (chosen && settings.get_string(key) !== chosen.value)
            settings.set_string(key, chosen.value);
    });

    settingsSignals.push(settings.connect(`changed::${key}`, syncFromSettings));
    return row;
}

/**
 * Create an Adw.SpinRow bound to an integer GSettings key.
 *
 * @param {{
 *   settings: Gio.Settings,
 *   key: string,
 *   title: string,
 *   subtitle?: string,
 *   lower: number,
 *   upper: number,
 *   step?: number,
 * }} params
 * @returns {Adw.SpinRow}
 */
function createIntSpinRow({settings, key, title, subtitle, lower, upper, step = 1}) {
    const adjustment = new Gtk.Adjustment({
        lower,
        upper,
        step_increment: step,
        page_increment: 5,
    });
    const row = new Adw.SpinRow({
        title,
        subtitle: subtitle ?? '',
        adjustment,
        numeric: true,
    });

    settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

/**
 * Create an Adw.SwitchRow bound to a boolean GSettings key.
 *
 * @param {{
 *   settings: Gio.Settings,
 *   key: string,
 *   title: string,
 *   subtitle?: string,
 * }} params
 * @returns {Adw.SwitchRow}
 */
function createBoolSwitchRow({settings, key, title, subtitle}) {
    const row = new Adw.SwitchRow({
        title,
        subtitle: subtitle ?? '',
    });

    settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

export default class NvidiaGpuStatsPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window._settings = settings;

        const settingsSignals = [];
        let syncingMetrics = false;

        const page = new Adw.PreferencesPage({
            title: 'General',
            icon_name: 'preferences-system-symbolic',
        });

        // 1. Panel & Polling group
        const panelGroup = new Adw.PreferencesGroup({
            title: 'Panel & Polling',
            description: 'Configure update cadence and top-bar appearance.',
        });

        panelGroup.add(createIntSpinRow({
            settings,
            key: SETTINGS.REFRESH_INTERVAL,
            title: 'Refresh Interval (seconds)',
            subtitle: 'Single async nvidia-smi query per interval',
            lower: 1,
            upper: 30,
        }));

        panelGroup.add(createStringComboRow({
            settings,
            key: SETTINGS.PANEL_POSITION,
            title: 'Panel Position',
            subtitle: 'Where the indicator appears in the GNOME top bar',
            options: PANEL_POSITIONS,
            settingsSignals,
        }));

        panelGroup.add(createStringComboRow({
            settings,
            key: SETTINGS.PANEL_DISPLAY_STYLE,
            title: 'Panel Display Style',
            subtitle: 'Switch between numbers, Astra-style vertical bars, or both',
            options: PANEL_DISPLAY_STYLES,
            settingsSignals,
        }));

        panelGroup.add(createBoolSwitchRow({
            settings,
            key: SETTINGS.SHOW_ICONS,
            title: 'Show Metric Icons',
            subtitle: 'Display monochrome symbolic icons beside each metric',
        }));

        panelGroup.add(createIntSpinRow({
            settings,
            key: SETTINGS.ITEM_SPACING,
            title: 'Item Spacing (px)',
            subtitle: 'Horizontal gap between visible metrics in the top bar',
            lower: 0,
            upper: 24,
        }));

        page.add(panelGroup);

        // 2. Visible Metrics group
        const metricsGroup = new Adw.PreferencesGroup({
            title: 'Top Bar Metrics',
            description: 'Choose which metrics are pinned to the top bar (also toggleable from the dropdown menu).',
        });

        const metricRows = new Map();
        for (const metric of METRICS) {
            const row = new Adw.SwitchRow({
                title: metric.label,
            });
            row.connect('notify::active', () => {
                if (syncingMetrics)
                    return;
                const current = new Set(settings.get_strv(SETTINGS.VISIBLE_METRICS));
                if (row.active)
                    current.add(metric.key);
                else
                    current.delete(metric.key);

                const ordered = METRICS
                    .map(m => m.key)
                    .filter(key => current.has(key));
                settings.set_strv(SETTINGS.VISIBLE_METRICS, ordered);
            });
            metricRows.set(metric.key, row);
            metricsGroup.add(row);
        }

        const syncMetricRows = () => {
            syncingMetrics = true;
            try {
                const visible = new Set(settings.get_strv(SETTINGS.VISIBLE_METRICS));
                for (const [key, row] of metricRows.entries())
                    row.active = visible.has(key);
            } finally {
                syncingMetrics = false;
            }
        };
        syncMetricRows();
        settingsSignals.push(settings.connect(`changed::${SETTINGS.VISIBLE_METRICS}`, syncMetricRows));

        page.add(metricsGroup);

        // 3. Display & Temperature Thresholds group
        const displayGroup = new Adw.PreferencesGroup({
            title: 'Formatting & Temperature Alerts',
            description: 'Customize VRAM units, temperature units, and warning color thresholds.',
        });

        displayGroup.add(createStringComboRow({
            settings,
            key: SETTINGS.VRAM_FORMAT,
            title: 'VRAM Display Format',
            subtitle: 'Show gigabytes used/total, gigabytes used, or percentage',
            options: VRAM_FORMATS,
            settingsSignals,
        }));

        displayGroup.add(createStringComboRow({
            settings,
            key: SETTINGS.TEMP_UNIT,
            title: 'Temperature Unit',
            subtitle: 'Thresholds below are always evaluated in Celsius',
            options: TEMP_UNITS,
            settingsSignals,
        }));

        const tempColorRow = createBoolSwitchRow({
            settings,
            key: SETTINGS.TEMP_COLOR_ENABLED,
            title: 'Temperature Color Thresholds',
            subtitle: 'Tint temperature text yellow (warning) or red (critical)',
        });
        displayGroup.add(tempColorRow);

        const warningRow = createIntSpinRow({
            settings,
            key: SETTINGS.TEMP_WARNING,
            title: 'Warning Threshold (°C)',
            subtitle: 'Temperature at which text turns yellow',
            lower: 30,
            upper: 110,
        });
        settings.bind(SETTINGS.TEMP_COLOR_ENABLED, warningRow, 'sensitive', Gio.SettingsBindFlags.GET);
        displayGroup.add(warningRow);

        const criticalRow = createIntSpinRow({
            settings,
            key: SETTINGS.TEMP_CRITICAL,
            title: 'Critical Threshold (°C)',
            subtitle: 'Temperature at which text turns red',
            lower: 40,
            upper: 120,
        });
        settings.bind(SETTINGS.TEMP_COLOR_ENABLED, criticalRow, 'sensitive', Gio.SettingsBindFlags.GET);
        displayGroup.add(criticalRow);

        settingsSignals.push(settings.connect(`changed::${SETTINGS.TEMP_WARNING}`, () => {
            const warn = settings.get_int(SETTINGS.TEMP_WARNING);
            const crit = settings.get_int(SETTINGS.TEMP_CRITICAL);
            if (warn > crit)
                settings.set_int(SETTINGS.TEMP_CRITICAL, Math.min(120, warn));
        }));

        settingsSignals.push(settings.connect(`changed::${SETTINGS.TEMP_CRITICAL}`, () => {
            const warn = settings.get_int(SETTINGS.TEMP_WARNING);
            const crit = settings.get_int(SETTINGS.TEMP_CRITICAL);
            if (crit < warn)
                settings.set_int(SETTINGS.TEMP_WARNING, Math.max(30, crit));
        }));

        const usageColorRow = createBoolSwitchRow({
            settings,
            key: SETTINGS.USAGE_COLOR_ENABLED,
            title: 'Usage Color Coding (All Metrics)',
            subtitle: 'Tint GPU %, VRAM, Fan, Power (% of TDP), and Temp in muted green, orange, and red',
        });
        displayGroup.add(usageColorRow);

        const usageWarningRow = createIntSpinRow({
            settings,
            key: SETTINGS.USAGE_WARNING,
            title: 'Elevated Usage Threshold (%)',
            subtitle: 'Percentage at which metric numbers turn muted orange',
            lower: 10,
            upper: 95,
        });
        settings.bind(SETTINGS.USAGE_COLOR_ENABLED, usageWarningRow, 'sensitive', Gio.SettingsBindFlags.GET);
        displayGroup.add(usageWarningRow);

        const usageCriticalRow = createIntSpinRow({
            settings,
            key: SETTINGS.USAGE_CRITICAL,
            title: 'High Usage Threshold (%)',
            subtitle: 'Percentage at which metric numbers turn muted red',
            lower: 20,
            upper: 100,
        });
        settings.bind(SETTINGS.USAGE_COLOR_ENABLED, usageCriticalRow, 'sensitive', Gio.SettingsBindFlags.GET);
        displayGroup.add(usageCriticalRow);

        settingsSignals.push(settings.connect(`changed::${SETTINGS.USAGE_WARNING}`, () => {
            const warn = settings.get_int(SETTINGS.USAGE_WARNING);
            const crit = settings.get_int(SETTINGS.USAGE_CRITICAL);
            if (warn > crit)
                settings.set_int(SETTINGS.USAGE_CRITICAL, Math.min(100, warn));
        }));

        settingsSignals.push(settings.connect(`changed::${SETTINGS.USAGE_CRITICAL}`, () => {
            const warn = settings.get_int(SETTINGS.USAGE_WARNING);
            const crit = settings.get_int(SETTINGS.USAGE_CRITICAL);
            if (crit < warn)
                settings.set_int(SETTINGS.USAGE_WARNING, Math.max(10, crit));
        }));

        page.add(displayGroup);

        // 4. Optimus / Hybrid Laptops group
        const optimusGroup = new Adw.PreferencesGroup({
            title: 'Optimus / Hybrid Laptops',
            description: 'Prevent draining laptop battery by avoiding nvidia-smi while the discrete GPU is in D3cold sleep.',
        });

        optimusGroup.add(createBoolSwitchRow({
            settings,
            key: SETTINGS.OPTIMUS_POWER_CHECK,
            title: 'Skip Polling When GPU Is Suspended',
            subtitle: 'Checks /sys/bus/pci/devices/.../power/runtime_status before spawning nvidia-smi',
        }));

        const suspendedBehaviorRow = createStringComboRow({
            settings,
            key: SETTINGS.SUSPENDED_BEHAVIOR,
            title: 'Suspended GPU Display',
            subtitle: 'How the top bar behaves while the discrete GPU is asleep',
            options: SUSPENDED_BEHAVIORS,
            settingsSignals,
        });
        settings.bind(
            SETTINGS.OPTIMUS_POWER_CHECK,
            suspendedBehaviorRow,
            'sensitive',
            Gio.SettingsBindFlags.GET
        );
        optimusGroup.add(suspendedBehaviorRow);

        page.add(optimusGroup);
        window.add(page);

        window.connect('close-request', () => {
            for (const id of settingsSignals)
                settings.disconnect(id);
            settingsSignals.length = 0;
            window._settings = null;
            return false;
        });
    }
}
