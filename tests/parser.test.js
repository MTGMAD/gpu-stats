// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Contributors to NVIDIA GPU Stats Revived

import assert from 'node:assert/strict';
import test from 'node:test';

import {
    areAllDevicesSuspended,
    isNvidiaDisplayDevice,
    parseNumericField,
    parseSmiOutput,
} from '../extension/lib/parser.js';

test('parseNumericField handles valid numbers and nvidia-smi sentinel strings', () => {
    assert.equal(parseNumericField('42'), 42);
    assert.equal(parseNumericField(' 185.73 '), 185.73);
    assert.equal(parseNumericField('0'), 0);
    assert.equal(parseNumericField('[N/A]'), null);
    assert.equal(parseNumericField('[Not Supported]'), null);
    assert.equal(parseNumericField('N/A'), null);
    assert.equal(parseNumericField(''), null);
    assert.equal(parseNumericField(undefined), null);
});

test('parseSmiOutput parses single-GPU CSV output accurately', () => {
    const sample = '0, 42, 64, 11469, 16384, 55, 185.40, 320.00, NVIDIA GeForce RTX 4080\n';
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
    });
});

test('parseSmiOutput parses multi-GPU rows and preserves [N/A] laptop fields', () => {
    const sample = [
        '0, 99, 78, 22528, 24564, 72, 342.10, 450.00, NVIDIA GeForce RTX 4090',
        '1, 5, 45, 512, 8192, [Not Supported], [N/A], [N/A], NVIDIA GeForce RTX 4060 Laptop GPU',
    ].join('\r\n');

    const gpus = parseSmiOutput(sample);
    assert.equal(gpus.length, 2);
    assert.equal(gpus[0].index, 0);
    assert.equal(gpus[0].name, 'NVIDIA GeForce RTX 4090');
    assert.equal(gpus[0].memoryUsedMiB, 22528);
    assert.equal(gpus[0].memoryTotalMiB, 24564);
    assert.equal(gpus[0].powerLimit, 450);

    assert.equal(gpus[1].index, 1);
    assert.equal(gpus[1].name, 'NVIDIA GeForce RTX 4060 Laptop GPU');
    assert.equal(gpus[1].fan, null);
    assert.equal(gpus[1].power, null);
    assert.equal(gpus[1].powerLimit, null);
});

test('parseSmiOutput preserves GPU names containing commas', () => {
    const sample = '0, 10, 50, 1024, 8192, 30, 40.0, 200.0, NVIDIA RTX, Workstation Edition\n';
    const gpus = parseSmiOutput(sample);

    assert.equal(gpus.length, 1);
    assert.equal(gpus[0].name, 'NVIDIA RTX, Workstation Edition');
});

test('parseSmiOutput returns empty array for empty or malformed output', () => {
    assert.deepEqual(parseSmiOutput(''), []);
    assert.deepEqual(parseSmiOutput('   \n  '), []);
    assert.deepEqual(parseSmiOutput('NVIDIA-SMI has failed because it couldn\'t communicate with the NVIDIA driver.'), []);
});

test('isNvidiaDisplayDevice matches NVIDIA VGA and 3D controllers only', () => {
    assert.equal(isNvidiaDisplayDevice('0x10de\n', '0x030000\n'), true);
    assert.equal(isNvidiaDisplayDevice('0x10DE', '0x030200'), true);
    // Reject NVIDIA HDMI audio / USB-C controllers on the same PCI card
    assert.equal(isNvidiaDisplayDevice('0x10de', '0x040300'), false);
    assert.equal(isNvidiaDisplayDevice('0x10de', '0x0c0330'), false);
    // Reject Intel / AMD GPUs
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
