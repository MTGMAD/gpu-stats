#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Contributors to GPU Stats

import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const EXT_DIR = path.join(ROOT_DIR, 'extension');

const errors = [];

function fail(msg) {
    errors.push(msg);
}

function walkFiles(dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory())
            out.push(...walkFiles(full));
        else
            out.push(full);
    }
    return out;
}

// 1. Validate metadata.json
const metadataPath = path.join(EXT_DIR, 'metadata.json');
const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));

for (const field of ['uuid', 'name', 'description', 'shell-version', 'settings-schema', 'url']) {
    if (!metadata[field])
        fail(`metadata.json missing required field: ${field}`);
}

const expectedVersions = ['45', '46', '47', '48', '49', '50', '51'];
for (const ver of expectedVersions) {
    if (!metadata['shell-version']?.includes(ver))
        fail(`metadata.json shell-version missing GNOME ${ver}`);
}

// 2. Ensure gschemas.compiled is not shipped
const compiledSchema = path.join(EXT_DIR, 'schemas', 'gschemas.compiled');
if (fs.existsSync(compiledSchema))
    fail('extension/schemas/gschemas.compiled must not be present (rejected by EGO for GNOME 45+)');

// 3. Ensure GSettings XML schema exists and matches metadata.json
const schemaFiles = fs.readdirSync(path.join(EXT_DIR, 'schemas')).filter(f => f.endsWith('.gschema.xml'));
if (schemaFiles.length !== 1)
    fail(`Expected exactly 1 .gschema.xml file, found ${schemaFiles.length}`);

const schemaXml = fs.readFileSync(path.join(EXT_DIR, 'schemas', schemaFiles[0]), 'utf8');
if (!schemaXml.includes(`id="${metadata['settings-schema']}"`))
    fail(`Schema XML ID does not match metadata.json settings-schema (${metadata['settings-schema']})`);

// 4. Static scan of all JS files
const allFiles = walkFiles(EXT_DIR);
const jsFiles = allFiles.filter(f => f.endsWith('.js'));

const FORBIDDEN_PATTERNS = [
    {regex: /\bspawn_command_line_sync\b/, reason: 'Blocking sync subprocess call'},
    {regex: /\bspawn_sync\b/, reason: 'Blocking sync subprocess call'},
    {regex: /\bcommunicate_utf8\s*\(/, reason: 'Blocking sync communicate_utf8() call'},
    {regex: /\bload_contents\s*\(/, reason: 'Blocking sync load_contents() call'},
    {regex: /\bByteArray\b/, reason: 'Deprecated ByteArray module'},
    {regex: /Uint8Array\.prototype\.toString/, reason: 'Deprecated Uint8Array.toString()'},
    {regex: /\bimports\./, reason: 'Legacy pre-GNOME-45 imports.* syntax'},
    {regex: /\bMainloop\b/, reason: 'Deprecated Mainloop module'},
    {regex: /\bthis\.actor\b/, reason: 'Deprecated this.actor access'},
    {regex: /\b(?:add|remove)_actor\s*\(/, reason: 'Deprecated add_actor/remove_actor'},
    {regex: /\bvertical\s*:\s*true\b/, reason: 'Deprecated St vertical property'},
    {regex: /\bgetLogger\s*\(/, reason: 'GNOME 48+ only getLogger() breaks GNOME 45-47 compatibility'},
];

const importGraph = new Map();

for (const file of jsFiles) {
    const rel = path.relative(EXT_DIR, file);
    const content = fs.readFileSync(file, 'utf8');

    // Syntax check via node --check (supports ESM syntax without executing GI imports)
    try {
        execFileSync(process.execPath, ['--check', file], {stdio: 'pipe'});
    } catch (err) {
        fail(`Syntax error in ${rel}: ${err.stderr?.toString() || err.message}`);
    }

    // Line length check (EGO guideline: <= 200 chars)
    const lines = content.split('\n');
    lines.forEach((line, idx) => {
        if (line.length > 200)
            fail(`${rel}:${idx + 1} exceeds 200 characters (${line.length})`);
    });

    // Forbidden patterns
    for (const {regex, reason} of FORBIDDEN_PATTERNS) {
        if (regex.test(content))
            fail(`${rel}: ${reason} (${regex})`);
    }

    // Collect local relative imports for reachability & process-isolation checks
    const deps = [];
    const importRegex = /import\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
    let match;
    while ((match = importRegex.exec(content)) !== null) {
        const spec = match[1];
        if (spec.startsWith('./') || spec.startsWith('../')) {
            const resolved = path.resolve(path.dirname(file), spec);
            deps.push(resolved);
            if (!fs.existsSync(resolved))
                fail(`${rel}: broken relative import "${spec}"`);
        } else {
            deps.push(spec);
        }
    }
    importGraph.set(file, deps);
}

// 5. Reachability & process isolation checks
function collectReachable(entryFile) {
    const visited = new Set();
    const externalImports = new Set();
    const stack = [entryFile];

    while (stack.length > 0) {
        const cur = stack.pop();
        if (visited.has(cur))
            continue;
        visited.add(cur);

        for (const dep of importGraph.get(cur) ?? []) {
            if (dep.startsWith(EXT_DIR))
                stack.push(dep);
            else
                externalImports.add(dep);
        }
    }

    return {visited, externalImports};
}

const extReach = collectReachable(path.join(EXT_DIR, 'extension.js'));
const prefsReach = collectReachable(path.join(EXT_DIR, 'prefs.js'));

for (const file of jsFiles) {
    if (!extReach.visited.has(file) && !prefsReach.visited.has(file))
        fail(`Unreachable JS file (EGO-P-007): ${path.relative(EXT_DIR, file)}`);
}

for (const mod of extReach.externalImports) {
    if (/^gi:\/\/(Gtk|Gdk|Adw)$/.test(mod))
        fail(`extension.js dependency graph must not import ${mod}`);
}

for (const mod of prefsReach.externalImports) {
    if (/^gi:\/\/(St|Clutter|Shell|Meta)$/.test(mod))
        fail(`prefs.js dependency graph must not import ${mod}`);
}

// 6. Verify all symbolic icons declared in constants.js exist
const constantsSrc = fs.readFileSync(path.join(EXT_DIR, 'lib', 'constants.js'), 'utf8');
for (const m of constantsSrc.matchAll(/icon:\s*'([^']+)'/g)) {
    const iconFile = path.join(EXT_DIR, 'icons', `${m[1]}.svg`);
    if (!fs.existsSync(iconFile))
        fail(`Missing icon referenced in constants.js: icons/${m[1]}.svg`);
}

// 7. Verify no dead CSS classes or dead GSettings schema keys
const allJsSource = jsFiles.map(f => fs.readFileSync(f, 'utf8')).join('\n');
const stylesheetSrc = fs.readFileSync(path.join(EXT_DIR, 'stylesheet.css'), 'utf8');
for (const m of stylesheetSrc.matchAll(/\.([a-zA-Z0-9_-]+)\s*\{/g)) {
    if (!allJsSource.includes(m[1]))
        fail(`Unused CSS class in stylesheet.css: .${m[1]}`);
}

for (const m of schemaXml.matchAll(/<key name="([^"]+)"/g)) {
    if (!constantsSrc.includes(`'${m[1]}'`))
        fail(`Unused GSettings schema key: ${m[1]}`);
}

if (errors.length > 0) {
    console.error('EGO static checks failed:');
    for (const err of errors)
        console.error(`  - ${err}`);
    process.exit(1);
}

console.log(`EGO static checks passed (${jsFiles.length} JS modules verified, GNOME 45-51 compliant).`);
