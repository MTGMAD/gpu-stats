// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Contributors to NVIDIA GPU Stats Revived

import Clutter from 'gi://Clutter';
import St from 'gi://St';

const LEVEL_COLORS = Object.freeze({
    normal: [0.161, 0.714, 0.965, 0.95], // Astra-style cyan (#29b6f6)
    low: [0.506, 0.788, 0.584, 0.95], // Muted sage green (#81c995)
    warning: [0.902, 0.663, 0.420, 0.95], // Muted warm orange (#e6a96b)
    critical: [0.902, 0.486, 0.451, 0.95], // Muted coral red (#e67c73)
});

/**
 * Trace a rounded rectangle path in Cairo.
 *
 * @param {object} cr
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {number} radius
 */
function traceRoundedRect(cr, x, y, w, h, radius) {
    const r = Math.max(0, Math.min(radius, w / 2, h / 2));
    cr.newSubPath();
    cr.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
    cr.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    cr.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    cr.arc(x + r, y + r, r, Math.PI, (3 * Math.PI) / 2);
    cr.closePath();
}

/**
 * Compact vertical pill-shaped meter widget inspired by Astra Monitor.
 * Renders via St.DrawingArea + Cairo so it stays razor-sharp at any HiDPI scale.
 */
export class VerticalBarGauge {
    constructor() {
        this._ratio = null;
        this._level = 'normal';

        this._area = new St.DrawingArea({
            style_class: 'nvidia-gpu-stats-bar',
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._repaintId = this._area.connect('repaint', area => this._onRepaint(area));
    }

    get widget() {
        return this._area;
    }

    /**
     * Update bar fill ratio (0..1 or null for N/A) and color level, repainting only on change.
     *
     * @param {number|null} ratio
     * @param {'normal'|'low'|'warning'|'critical'} level
     */
    update(ratio, level) {
        const nextRatio = typeof ratio === 'number' && Number.isFinite(ratio)
            ? Math.max(0, Math.min(1, ratio))
            : null;
        const nextLevel = level || 'normal';

        if (this._ratio === nextRatio && this._level === nextLevel)
            return;

        this._ratio = nextRatio;
        this._level = nextLevel;
        this._area?.queue_repaint();
    }

    _getBorderRgba(area) {
        try {
            const fg = area.get_theme_node().get_foreground_color();
            if (fg)
                return [fg.red / 255, fg.green / 255, fg.blue / 255, 0.45];
        } catch {
            // Fall back to subtle light border if theme node is unavailable
        }
        return [1, 1, 1, 0.45];
    }

    _onRepaint(area) {
        const cr = area.get_context();
        try {
            const [width, height] = area.get_surface_size();
            if (width <= 2 || height <= 2)
                return;

            const stroke = Math.max(1, Math.round(width / 9));
            const halfStroke = stroke / 2;
            const outerW = width - stroke;
            const outerH = height - stroke;
            const outerRadius = Math.min(outerW / 2, height * 0.22);

            // Subtle dark interior track
            traceRoundedRect(cr, halfStroke, halfStroke, outerW, outerH, outerRadius);
            cr.setSourceRGBA(0, 0, 0, 0.28);
            cr.fill();

            // Bottom-up rounded fill clipped cleanly inside the pill border
            if (this._ratio !== null && this._ratio > 0) {
                const inset = stroke + Math.max(0.5, stroke * 0.25);
                const innerW = Math.max(1, width - inset * 2);
                const innerH = Math.max(1, height - inset * 2);
                const innerRadius = Math.max(1, outerRadius - stroke);

                cr.save();
                traceRoundedRect(cr, inset, inset, innerW, innerH, innerRadius);
                cr.clip();

                const fillH = Math.max(stroke * 1.5, innerH * this._ratio);
                const fillY = inset + innerH - fillH;
                const [r, g, b, a] = LEVEL_COLORS[this._level] ?? LEVEL_COLORS.normal;

                cr.setSourceRGBA(r, g, b, a);
                cr.rectangle(inset, fillY, innerW, fillH);
                cr.fill();
                cr.restore();
            }

            // Crisp pill outline adapting to light or dark panel themes
            const [br, bg, bb, ba] = this._getBorderRgba(area);
            traceRoundedRect(cr, halfStroke, halfStroke, outerW, outerH, outerRadius);
            cr.setSourceRGBA(br, bg, bb, ba);
            cr.setLineWidth(stroke);
            cr.stroke();
        } finally {
            cr.$dispose();
        }
    }

    destroy() {
        if (this._area && this._repaintId > 0) {
            this._area.disconnect(this._repaintId);
            this._repaintId = 0;
        }
        this._area = null;
    }
}
