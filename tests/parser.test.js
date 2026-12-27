// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Contributors to GPU Stats

import assert from 'node:assert/strict';
import test from 'node:test';

import {
    areAllDevicesSuspended,
    isNvidiaDisplayDevice,
    parseNumericField,
    parsePmonOutput,
    parseSmiOutput,
    parseTextField,
} from '../extension/lib/parser.js';

test('parseNumericField handles valid numbers and nvidia-smi sentinel strings', () => {
    assert.equal(parseNumericField('42'), 42);
    assert.equal(parseNumericField(' 185.73 '), 185.73);
    assert.equal(parseNumericField('0'), 0);
    assert.equal(parseNumericField('-'), null);
    assert.equal(parseNumericField('[N/A]'), null);
    assert.equal(parseNumericField('[Not Supported]'), null);
    assert.equal(parseNumericField('N/A'), null);
    assert.equal(parseNumericField(''), null);
    assert.equal(parseNumericField(undefined), null);
});

test('parseTextField returns clean strings and filters sentinel values', () => {
    assert.equal(parseTextField(' P0 '), 'P0');
    assert.equal(parseTextField('570.124.04'), '570.124.04');
    assert.equal(parseTextField('-'), null);
    assert.equal(parseTextField('[N/A]'), null);
    assert.equal(parseTextField('[Not Supported]'), null);
    assert.equal(parseTextField(''), null);
});

test('parseSmiOutput parses single-GPU CSV output including clocks, P-state, and driver', () => {
    const sample = '0, 42, 64, 11469, 16384, 55, 185.40, 320.00, 2505, 11201, P0, 570.124.04, NVIDIA GeForce RTX 4080\n';
    const gpus = parseSmiOutput(sample);

    assert.equal(gpus.length, 1);
    assert.deepEqual(gpus[0], {
        index: 0,
        name: 'NVIDIA GeForce RTX 4080',
        utilization: 42,
        temperature: 64,
        memoryUsedMiB: 11469,
        memoryTotalMiB: 16384,
        fan: 55,
        power: 185.4,
        powerLimit: 320,
        graphicsClockMHz: 2505,
        memoryClockMHz: 11201,
        pstate: 'P0',
        driverVersion: '570.124.04',
    });
});

test('parseSmiOutput parses multi-GPU rows and preserves [N/A] laptop fields', () => {
    const sample = [
        '0, 99, 78, 22528, 24564, 72, 342.10, 450.00, 2730, 10501, P0, 570.124.04, NVIDIA GeForce RTX 4090',
        '1, 5, 45, 512, 8192, [Not Supported], [N/A], [N/A], 210, 405, P8, 570.124.04, NVIDIA GeForce RTX 4060 Laptop GPU',
    ].join('\r\n');

    const gpus = parseSmiOutput(sample);
    assert.equal(gpus.length, 2);
    assert.equal(gpus[0].index, 0);
    assert.equal(gpus[0].name, 'NVIDIA GeForce RTX 4090');
    assert.equal(gpus[0].powerLimit, 450);
    assert.equal(gpus[0].pstate, 'P0');

    assert.equal(gpus[1].index, 1);
    assert.equal(gpus[1].name, 'NVIDIA GeForce RTX 4060 Laptop GPU');
    assert.equal(gpus[1].fan, null);
    assert.equal(gpus[1].power, null);
    assert.equal(gpus[1].powerLimit, null);
    assert.equal(gpus[1].pstate, 'P8');
    assert.equal(gpus[1].graphicsClockMHz, 210);
});

test('parseSmiOutput preserves GPU names containing commas', () => {
    const sample = '0, 10, 50, 1024, 8192, 30, 40.0, 200.0, 1500, 7000, P2, 565.77, NVIDIA RTX, Workstation Edition\n';
    const gpus = parseSmiOutput(sample);

    assert.equal(gpus.length, 1);
    assert.equal(gpus[0].name, 'NVIDIA RTX, Workstation Edition');
});

test('parseSmiOutput returns empty array for empty or malformed output', () => {
    assert.deepEqual(parseSmiOutput(''), []);
    assert.deepEqual(parseSmiOutput('   \n  '), []);
    assert.deepEqual(parseSmiOutput('NVIDIA-SMI has failed because it couldn\'t communicate with the NVIDIA driver.'), []);
});

test('parsePmonOutput parses newer drivers with ccpm column, sorts by VRAM, and caps results', () => {
    const sample = [
        '# gpu        pid  type     fb   ccpm    command',
        '# Idx          #   C/G     MB     MB    name',
        '    0       1111     G    312      -    /usr/bin/gnome-shell',
        '    0       2222     C   9420      0    /usr/local/bin/ollama',
        '    0       3333   C+G   3100      0    /opt/chrome/chrome --render-node=/dev/dri/renderD129 --cr',
        '    0       4444   C+G    129      -    Antigravity --g',
    ].join('\n');

    const procs = parsePmonOutput(sample, 4);
    assert.equal(procs.length, 4);
    assert.deepEqual(procs[0], {gpuIndex: 0, pid: 2222, type: 'C', memoryMiB: 9420, name: 'ollama'});
    assert.deepEqual(procs[1], {gpuIndex: 0, pid: 3333, type: 'C+G', memoryMiB: 3100, name: 'chrome'});
    assert.deepEqual(procs[2], {gpuIndex: 0, pid: 1111, type: 'G', memoryMiB: 312, name: 'gnome-shell'});
    assert.deepEqual(procs[3], {gpuIndex: 0, pid: 4444, type: 'C+G', memoryMiB: 129, name: 'Antigravity'});
});

test('parsePmonOutput parses older drivers without ccpm and skips idle placeholder rows', () => {
    const sample = [
        '# gpu        pid  type     fb    command',
        '# Idx          #   C/G     MB    name',
        '    0          -     -      -    -',
        '    1       9001     G    640    Xorg',
    ].join('\n');

    const procs = parsePmonOutput(sample);
    assert.equal(procs.length, 1);
    assert.deepEqual(procs[0], {gpuIndex: 1, pid: 9001, type: 'G', memoryMiB: 640, name: 'Xorg'});
});

test('isNvidiaDisplayDevice matches NVIDIA VGA and 3D controllers only', () => {
    assert.equal(isNvidiaDisplayDevice('0x10de\n', '0x030000\n'), true);
    assert.equal(isNvidiaDisplayDevice('0x10DE', '0x030200'), true);
    assert.equal(isNvidiaDisplayDevice('0x10de', '0x040300'), false);
    assert.equal(isNvidiaDisplayDevice('0x10de', '0x0c0330'), false);
    assert.equal(isNvidiaDisplayDevice('0x8086', '0x030000'), false);
    assert.equal(isNvidiaDisplayDevice('0x1002', '0x030000'), false);
    assert.equal(isNvidiaDisplayDevice(null, '0x030000'), false);
});

test('areAllDevicesSuspended only returns true when every NVIDIA GPU reports suspended', () => {
    assert.equal(areAllDevicesSuspended(['suspended']), true);
    assert.equal(areAllDevicesSuspended(['suspended', 'suspended']), true);
    assert.equal(areAllDevicesSuspended(['active']), false);
    assert.equal(areAllDevicesSuspended(['suspended', 'active']), false);
    assert.equal(areAllDevicesSuspended(['suspended', null]), false);
    assert.equal(areAllDevicesSuspended([]), false);
});
