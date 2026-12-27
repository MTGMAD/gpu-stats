// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Contributors to GPU Stats

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {METRICS, SETTINGS} from './lib/constants.js';
import {VerticalBarGauge} from './lib/barGauge.js';
import {
    NA_TEXT,
    formatGpuSubtitle,
    formatMetric,
    formatProcessMemory,
} from './lib/formatter.js';
import {GpuMonitor} from './lib/gpuMonitor.js';

const LEVEL_LOW_CLASS = 'gpu-stats-level-low';
const LEVEL_WARNING_CLASS = 'gpu-stats-level-warning';
const LEVEL_CRITICAL_CLASS = 'gpu-stats-level-critical';

/**
 * Apply or clear usage/threshold color CSS classes on a metric label.
 *
 * @param {St.Label} label
 * @param {'normal'|'low'|'warning'|'critical'} level
 */
function applyLevelStyle(label, level) {
    label.remove_style_class_name(LEVEL_LOW_CLASS);
    label.remove_style_class_name(LEVEL_WARNING_CLASS);
    label.remove_style_class_name(LEVEL_CRITICAL_CLASS);

    if (level === 'low')
        label.add_style_class_name(LEVEL_LOW_CLASS);
    else if (level === 'warning')
        label.add_style_class_name(LEVEL_WARNING_CLASS);
    else if (level === 'critical')
        label.add_style_class_name(LEVEL_CRITICAL_CLASS);
}

const GpuStatsIndicator = GObject.registerClass(
class GpuStatsIndicator extends PanelMenu.Button {
    _init(settings, extensionPath, openPreferences) {
        super._init(0.5, 'GPU Stats');

        this._settings = settings;
        this._extensionPath = extensionPath;
        this._openPreferences = openPreferences;
        this._iconCache = new Map();
        this._settingsSignalIds = [];
        this._menuActionSignals = [];
        this._metricToggleSignals = [];
        this._menuOpenSignalId = 0;
        this._timeoutId = 0;
        this._syncingSwitches = false;
        this._lastLoggedError = null;
        this._lastPanelSignature = '';
        this._lastMenuSignature = '';
        this._panelMetricWidgets = [];
        this._menuMetricWidgets = [];
        this._menuSubtitleLabels = [];
        this._lastKnownGpuCount = 0;

        this._snapshot = {
            state: 'loading',
            gpus: [],
            gpuCount: 0,
            error: null,
        };

        this._processState = {
            status: 'idle',
            processes: [],
        };

        this._monitor = new GpuMonitor();

        this._buildPanelLayout();
        this._buildBaseMenu();
        this._connectSettings();
        this._renderAll();
        this._schedulePolling();
        this._pollNow();
    }

    _getIcon(iconName) {
        if (!this._iconCache.has(iconName)) {
            const path = `${this._extensionPath}/icons/${iconName}.svg`;
            this._iconCache.set(iconName, Gio.icon_new_for_string(path));
        }
        return this._iconCache.get(iconName);
    }

    _buildPanelLayout() {
        this._panelBox = new St.BoxLayout({
            style_class: 'panel-status-menu-box gpu-stats-panel-box',
        });

        this._anchorIcon = new St.Icon({
            gicon: this._getIcon('gpu-symbolic'),
            style_class: 'system-status-icon',
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._statusLabel = new St.Label({
            text: '',
            style_class: 'gpu-stats-value',
            y_align: Clutter.ActorAlign.CENTER,
            visible: false,
        });

        this._metricsBox = new St.BoxLayout({
            style_class: 'panel-status-menu-box gpu-stats-panel-box',
            visible: false,
        });

        this._panelBox.add_child(this._anchorIcon);
        this._panelBox.add_child(this._statusLabel);
        this._panelBox.add_child(this._metricsBox);
        this.add_child(this._panelBox);
    }

    _buildBaseMenu() {
        this._gpuSection = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._gpuSection);

        this._processSeparator = new PopupMenu.PopupSeparatorMenuItem();
        this._processSeparator.visible = false;
        this.menu.addMenuItem(this._processSeparator);

        this._processSection = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._processSection);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._refreshItem = new PopupMenu.PopupMenuItem('Refresh Now');
        this._menuActionSignals.push({
            obj: this._refreshItem,
            id: this._refreshItem.connect('activate', () => {
                this._pollNow();
                if (this.menu.isOpen)
                    this._pollProcesses();
            }),
        });
        this.menu.addMenuItem(this._refreshItem);

        this._prefsItem = new PopupMenu.PopupMenuItem('Preferences');
        this._menuActionSignals.push({
            obj: this._prefsItem,
            id: this._prefsItem.connect('activate', () => this._openPreferences()),
        });
        this.menu.addMenuItem(this._prefsItem);

        this._menuOpenSignalId = this.menu.connect('open-state-changed', (_menu, isOpen) => {
            if (isOpen)
                this._pollProcesses();
        });
    }

    _connectSettings() {
        const pollKeys = [
            SETTINGS.REFRESH_INTERVAL,
            SETTINGS.OPTIMUS_POWER_CHECK,
        ];
        const layoutKeys = [
            SETTINGS.PANEL_DISPLAY_STYLE,
            SETTINGS.SHOW_ICONS,
            SETTINGS.ITEM_SPACING,
            SETTINGS.VISIBLE_METRICS,
            SETTINGS.VRAM_FORMAT,
            SETTINGS.TEMP_UNIT,
            SETTINGS.TEMP_COLOR_ENABLED,
            SETTINGS.TEMP_WARNING,
            SETTINGS.TEMP_CRITICAL,
            SETTINGS.USAGE_COLOR_ENABLED,
            SETTINGS.USAGE_WARNING,
            SETTINGS.USAGE_CRITICAL,
            SETTINGS.SUSPENDED_BEHAVIOR,
        ];

        for (const key of pollKeys) {
            const id = this._settings.connect(`changed::${key}`, () => {
                this._schedulePolling();
                this._pollNow();
            });
            this._settingsSignalIds.push(id);
        }

        for (const key of layoutKeys) {
            const id = this._settings.connect(`changed::${key}`, () => {
                this._renderAll();
            });
            this._settingsSignalIds.push(id);
        }
    }

    _getFormatOptions() {
        return {
            vramFormat: this._settings.get_string(SETTINGS.VRAM_FORMAT),
            tempUnit: this._settings.get_string(SETTINGS.TEMP_UNIT),
            tempColorEnabled: this._settings.get_boolean(SETTINGS.TEMP_COLOR_ENABLED),
            tempWarningC: this._settings.get_int(SETTINGS.TEMP_WARNING),
            tempCriticalC: this._settings.get_int(SETTINGS.TEMP_CRITICAL),
            usageColorEnabled: this._settings.get_boolean(SETTINGS.USAGE_COLOR_ENABLED),
            usageWarningPct: this._settings.get_int(SETTINGS.USAGE_WARNING),
            usageCriticalPct: this._settings.get_int(SETTINGS.USAGE_CRITICAL),
        };
    }

    _getVisibleMetricSet() {
        return new Set(this._settings.get_strv(SETTINGS.VISIBLE_METRICS));
    }

    _toggleMetricVisibility(metricKey, enabled) {
        const current = new Set(this._settings.get_strv(SETTINGS.VISIBLE_METRICS));
        if (enabled)
            current.add(metricKey);
        else
            current.delete(metricKey);

        const ordered = METRICS
            .map(metric => metric.key)
            .filter(key => current.has(key));

        this._settings.set_strv(SETTINGS.VISIBLE_METRICS, ordered);
    }

    _schedulePolling() {
        this._removeTimeout();

        const interval = Math.max(1, this._settings.get_int(SETTINGS.REFRESH_INTERVAL));
        this._timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, interval, () => {
            this._pollNow();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _removeTimeout() {
        if (this._timeoutId > 0) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = 0;
        }
    }

    _pollNow() {
        if (!this._monitor)
            return;

        const optimusPowerCheck = this._settings.get_boolean(SETTINGS.OPTIMUS_POWER_CHECK);
        this._monitor.poll({optimusPowerCheck}).then(result => {
            if (!result || !this._monitor)
                return;

            if (result.state === 'error') {
                if (result.error && result.error !== this._lastLoggedError) {
                    console.warn(`[GPU Stats] ${result.error}`);
                    this._lastLoggedError = result.error;
                }
            } else {
                this._lastLoggedError = null;
            }

            if (result.state === 'ok' && result.gpus.length > 0)
                this._lastKnownGpuCount = result.gpus.length;

            this._snapshot = result;
            this._renderAll();
        }).catch(err => {
            console.error('[GPU Stats] Unexpected poll error:', err);
        });
    }

    _pollProcesses() {
        if (!this._monitor)
            return;

        if (this._snapshot.state === 'suspended' || this._snapshot.state === 'error') {
            this._processState = {status: this._snapshot.state, processes: []};
            this._renderProcessSection();
            return;
        }

        if (this._processState.status === 'idle') {
            this._processState = {status: 'loading', processes: []};
            this._renderProcessSection();
        }

        const optimusPowerCheck = this._settings.get_boolean(SETTINGS.OPTIMUS_POWER_CHECK);
        this._monitor.pollProcesses({optimusPowerCheck, maxProcesses: 5}).then(result => {
            if (!result || !this._monitor)
                return;

            this._processState = {
                status: result.state,
                processes: result.processes,
            };
            this._renderProcessSection();
        }).catch(err => {
            console.error('[GPU Stats] Unexpected process poll error:', err);
        });
    }

    _renderAll() {
        this._renderPanel();
        this._renderMenu();
        this._renderProcessSection();
    }

    _clearPanelMetrics() {
        for (const widget of this._panelMetricWidgets)
            widget.gauge?.destroy();
        this._panelMetricWidgets = [];
        this._metricsBox?.destroy_all_children();
    }

    _rebuildPanelMetrics(gpuCount, visibleMetrics, showIcons, spacingPx, displayStyle) {
        this._clearPanelMetrics();

        const visibleDefs = METRICS.filter(metric => visibleMetrics.has(metric.key));
        const showGpuPrefix = gpuCount > 1;
        const itemStyle = spacingPx > 0 ? `margin-right: ${spacingPx}px;` : '';
        const showBar = displayStyle === 'bars' || displayStyle === 'bars-and-numbers';
        const showLabel = displayStyle !== 'bars';

        for (let gpuIdx = 0; gpuIdx < gpuCount; gpuIdx++) {
            if (showGpuPrefix && visibleDefs.length > 0) {
                const prefix = new St.Label({
                    text: `${gpuIdx}:`,
                    style_class: 'gpu-stats-gpu-prefix',
                    y_align: Clutter.ActorAlign.CENTER,
                });
                this._metricsBox.add_child(prefix);
            }

            for (let mIdx = 0; mIdx < visibleDefs.length; mIdx++) {
                const def = visibleDefs[mIdx];
                const isLast = gpuIdx === gpuCount - 1 && mIdx === visibleDefs.length - 1;
                const container = new St.BoxLayout({
                    style_class: 'gpu-stats-metric',
                });

                if (!isLast && itemStyle)
                    container.set_style(itemStyle);

                if (showIcons) {
                    const icon = new St.Icon({
                        gicon: this._getIcon(def.icon),
                        style_class: 'system-status-icon',
                        y_align: Clutter.ActorAlign.CENTER,
                    });
                    container.add_child(icon);
                }

                let gauge = null;
                if (showBar) {
                    gauge = new VerticalBarGauge();
                    container.add_child(gauge.widget);
                }

                let label = null;
                if (showLabel) {
                    label = new St.Label({
                        text: NA_TEXT,
                        style_class: 'gpu-stats-value',
                        y_align: Clutter.ActorAlign.CENTER,
                    });
                    container.add_child(label);
                }

                this._metricsBox.add_child(container);

                this._panelMetricWidgets.push({
                    gpuIdx,
                    metricKey: def.key,
                    gauge,
                    label,
                });
            }
        }
    }

    _renderPanel() {
        const visibleMetrics = this._getVisibleMetricSet();
        const showIcons = this._settings.get_boolean(SETTINGS.SHOW_ICONS);
        const spacingPx = this._settings.get_int(SETTINGS.ITEM_SPACING);
        const displayStyle = this._settings.get_string(SETTINGS.PANEL_DISPLAY_STYLE);
        const suspendedBehavior = this._settings.get_string(SETTINGS.SUSPENDED_BEHAVIOR);
        const {state, gpus} = this._snapshot;

        this._statusLabel.remove_style_class_name('gpu-stats-suspended');
        this._statusLabel.remove_style_class_name('gpu-stats-error');

        if (state === 'loading') {
            this._anchorIcon.visible = true;
            this._statusLabel.visible = false;
            this._metricsBox.visible = false;
            return;
        }

        if (state === 'suspended') {
            this._anchorIcon.visible = true;
            this._metricsBox.visible = false;
            if (suspendedBehavior === 'show-suspended') {
                this._statusLabel.text = 'Suspended';
                this._statusLabel.add_style_class_name('gpu-stats-suspended');
                this._statusLabel.visible = true;
            } else {
                this._statusLabel.visible = false;
            }
            return;
        }

        const effectiveGpuCount = state === 'ok'
            ? gpus.length
            : Math.max(this._lastKnownGpuCount, 0);

        if (visibleMetrics.size === 0 || effectiveGpuCount === 0) {
            this._anchorIcon.visible = true;
            this._metricsBox.visible = false;
            if (state === 'error') {
                this._statusLabel.text = NA_TEXT;
                this._statusLabel.add_style_class_name('gpu-stats-error');
                this._statusLabel.visible = true;
            } else {
                this._statusLabel.visible = false;
            }
            return;
        }

        const signature = [
            effectiveGpuCount,
            [...visibleMetrics].sort().join(','),
            showIcons ? '1' : '0',
            spacingPx,
            displayStyle,
        ].join('|');

        if (signature !== this._lastPanelSignature) {
            this._rebuildPanelMetrics(
                effectiveGpuCount,
                visibleMetrics,
                showIcons,
                spacingPx,
                displayStyle
            );
            this._lastPanelSignature = signature;
        }

        this._anchorIcon.visible = false;
        this._statusLabel.visible = false;
        this._metricsBox.visible = true;

        const formatOptions = this._getFormatOptions();
        for (const widget of this._panelMetricWidgets) {
            if (state === 'error') {
                if (widget.label) {
                    widget.label.text = NA_TEXT;
                    applyLevelStyle(widget.label, 'normal');
                }
                widget.gauge?.update(null, 'normal');
                continue;
            }

            const gpu = gpus[widget.gpuIdx] ?? null;
            const formatted = formatMetric(widget.metricKey, gpu, formatOptions);
            if (widget.label) {
                widget.label.text = formatted.text;
                applyLevelStyle(widget.label, formatted.level);
            }
            widget.gauge?.update(formatted.ratio, formatted.level);
        }
    }

    _clearMenuSection() {
        for (const {obj, id} of this._metricToggleSignals)
            obj.disconnect(id);
        this._metricToggleSignals = [];
        this._menuMetricWidgets = [];
        this._menuSubtitleLabels = [];
        this._gpuSection.removeAll();
    }

    _addMetricSwitchRows(gpuIdx, visibleMetrics) {
        for (const def of METRICS) {
            const item = new PopupMenu.PopupSwitchMenuItem(def.label, visibleMetrics.has(def.key));

            const icon = new St.Icon({
                gicon: this._getIcon(def.icon),
                style_class: 'popup-menu-icon',
                y_align: Clutter.ActorAlign.CENTER,
            });
            item.insert_child_at_index(icon, 1);

            const valueLabel = new St.Label({
                text: NA_TEXT,
                style_class: 'gpu-stats-menu-value',
                y_align: Clutter.ActorAlign.CENTER,
            });
            item.insert_child_at_index(valueLabel, item.get_n_children() - 1);

            const id = item.connect('toggled', (_menuItem, state) => {
                if (this._syncingSwitches)
                    return;
                this._toggleMetricVisibility(def.key, state);
            });
            this._metricToggleSignals.push({obj: item, id});

            this._gpuSection.addMenuItem(item);
            this._menuMetricWidgets.push({
                gpuIdx,
                metricKey: def.key,
                item,
                valueLabel,
            });
        }
    }

    _addStaticItem(section, text, styleClass = 'gpu-stats-menu-header') {
        const item = new PopupMenu.PopupMenuItem(text, {
            reactive: false,
            can_focus: false,
        });
        item.label.add_style_class_name(styleClass);
        section.addMenuItem(item);
        return item;
    }

    _rebuildMenu(visibleMetrics) {
        this._clearMenuSection();

        const {state, gpus, gpuCount, error} = this._snapshot;

        if (state === 'loading') {
            this._addStaticItem(this._gpuSection, 'GPU — Loading…');
            this._addMetricSwitchRows(0, visibleMetrics);
            return;
        }

        if (state === 'suspended') {
            const title = gpuCount > 1
                ? `${gpuCount} NVIDIA GPUs — Suspended (D3cold)`
                : 'NVIDIA GPU — Suspended (D3cold)';
            this._addStaticItem(this._gpuSection, title);
            this._addStaticItem(
                this._gpuSection,
                'Skipping nvidia-smi while GPU sleeps',
                'gpu-stats-menu-status'
            );
            this._addMetricSwitchRows(0, visibleMetrics);
            return;
        }

        if (state === 'error') {
            this._addStaticItem(this._gpuSection, 'NVIDIA GPU — Unavailable');
            const detail = error
                ? `nvidia-smi error: ${error.slice(0, 72)}`
                : 'nvidia-smi unavailable — showing N/A';
            this._addStaticItem(this._gpuSection, detail, 'gpu-stats-menu-status');
            this._addMetricSwitchRows(0, visibleMetrics);
            return;
        }

        for (let i = 0; i < gpus.length; i++) {
            if (i > 0)
                this._gpuSection.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

            const gpu = gpus[i];
            const title = gpus.length > 1
                ? `GPU ${gpu.index} — ${gpu.name}`
                : gpu.name;
            this._addStaticItem(this._gpuSection, title);

            const subtitleItem = this._addStaticItem(this._gpuSection, '', 'gpu-stats-menu-meta');
            this._menuSubtitleLabels.push({gpuIdx: i, item: subtitleItem});

            this._addMetricSwitchRows(i, visibleMetrics);
        }
    }

    _renderMenu() {
        const visibleMetrics = this._getVisibleMetricSet();
        const {state, gpus, gpuCount, error} = this._snapshot;
        const gpuNames = gpus.map(g => `${g.index}:${g.name}`).join(',');
        const signature = `${state}|${gpuCount}|${gpuNames}|${error ?? ''}`;

        if (signature !== this._lastMenuSignature) {
            this._rebuildMenu(visibleMetrics);
            this._lastMenuSignature = signature;
        }

        for (const entry of this._menuSubtitleLabels) {
            const gpu = gpus[entry.gpuIdx] ?? null;
            const subtitle = formatGpuSubtitle(gpu);
            entry.item.label.text = subtitle;
            entry.item.visible = Boolean(subtitle);
        }

        const formatOptions = this._getFormatOptions();
        this._syncingSwitches = true;
        try {
            for (const entry of this._menuMetricWidgets) {
                entry.item.setToggleState(visibleMetrics.has(entry.metricKey));

                if (state === 'suspended') {
                    entry.valueLabel.text = 'Suspended';
                    applyLevelStyle(entry.valueLabel, 'normal');
                } else if (state !== 'ok') {
                    entry.valueLabel.text = NA_TEXT;
                    applyLevelStyle(entry.valueLabel, 'normal');
                } else {
                    const gpu = gpus[entry.gpuIdx] ?? null;
                    const formatted = formatMetric(entry.metricKey, gpu, formatOptions);
                    entry.valueLabel.text = formatted.text;
                    applyLevelStyle(entry.valueLabel, formatted.level);
                }
            }
        } finally {
            this._syncingSwitches = false;
        }
    }

    _renderProcessSection() {
        this._processSection.removeAll();

        if (this._snapshot.state !== 'ok') {
            this._processSeparator.visible = false;
            return;
        }

        this._processSeparator.visible = true;
        this._addStaticItem(this._processSection, 'Top VRAM Processes');

        const {status, processes} = this._processState;
        if (status === 'loading' || status === 'idle') {
            this._addStaticItem(this._processSection, 'Scanning…', 'gpu-stats-menu-status');
            return;
        }

        if (status === 'error') {
            this._addStaticItem(
                this._processSection,
                'Process query unavailable',
                'gpu-stats-menu-status'
            );
            return;
        }

        if (processes.length === 0) {
            this._addStaticItem(
                this._processSection,
                'No active GPU processes',
                'gpu-stats-menu-status'
            );
            return;
        }

        const multiGpu = this._snapshot.gpus.length > 1;
        for (const proc of processes) {
            const prefix = multiGpu ? `GPU ${proc.gpuIndex} · ` : '';
            const typeTag = proc.type ? ` (${proc.type})` : '';
            const item = new PopupMenu.PopupMenuItem(`${prefix}${proc.name}${typeTag}`, {
                reactive: false,
                can_focus: false,
            });
            item.label.x_expand = true;

            const memLabel = new St.Label({
                text: formatProcessMemory(proc.memoryMiB),
                style_class: 'gpu-stats-process-mem',
                y_align: Clutter.ActorAlign.CENTER,
            });
            item.add_child(memLabel);
            this._processSection.addMenuItem(item);
        }
    }

    destroy() {
        this._removeTimeout();

        if (this._monitor) {
            this._monitor.destroy();
            this._monitor = null;
        }

        if (this._menuOpenSignalId > 0) {
            this.menu?.disconnect(this._menuOpenSignalId);
            this._menuOpenSignalId = 0;
        }

        for (const id of this._settingsSignalIds)
            this._settings.disconnect(id);
        this._settingsSignalIds = [];

        for (const {obj, id} of this._menuActionSignals)
            obj.disconnect(id);
        this._menuActionSignals = [];

        this._clearMenuSection();
        this._processSection?.removeAll();
        this._clearPanelMetrics();

        this._iconCache.clear();
        this._settings = null;
        this._openPreferences = null;

        super.destroy();
    }
});

export default class GpuStatsExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._indicator = null;
        this._positionSignalId = this._settings.connect(
            `changed::${SETTINGS.PANEL_POSITION}`,
            () => this._mountIndicator()
        );

        this._mountIndicator();
    }

    _mountIndicator() {
        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }

        const position = this._settings.get_string(SETTINGS.PANEL_POSITION);
        const index = position === 'right' ? 0 : -1;

        this._indicator = new GpuStatsIndicator(
            this._settings,
            this.path,
            () => this.openPreferences()
        );
        Main.panel.addToStatusArea(this.uuid, this._indicator, index, position);
    }

    disable() {
        if (this._positionSignalId) {
            this._settings?.disconnect(this._positionSignalId);
            this._positionSignalId = 0;
        }

        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }

        this._settings = null;
    }
}
