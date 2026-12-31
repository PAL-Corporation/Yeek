#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = __dirname;
const required = [
  ['typescript', 'typescript/bin/tsc'],
  ['electron-vite', 'electron-vite/package.json'],
  ['electron-builder', 'electron-builder/package.json'],
  ['electron', 'electron/package.json'],
  ['vite', 'vite/package.json'],
  ['react', 'react/package.json'],
  ['react-dom', 'react-dom/package.json'],
  ['lucide-react', 'lucide-react/package.json'],
  ['TypeScript command shim', process.platform === 'win32' ? '.bin/tsc.cmd' : '.bin/tsc'],
  ['Electron Vite command shim', process.platform === 'win32' ? '.bin/electron-vite.cmd' : '.bin/electron-vite'],
  ['Electron Builder command shim', process.platform === 'win32' ? '.bin/electron-builder.cmd' : '.bin/electron-builder'],
];
function missingPackages() {
  return required.filter(([, entry]) => !fs.existsSync(path.join(root, 'node_modules', entry)))
    .map(([name]) => name);
}
function repairDependencies() {
  const env = { ...process.env, NODE_ENV: 'development' };
  for (const key of Object.keys(env)) {
    if (/^npm_config_(production|omit|only)$/i.test(key)) delete env[key];
  }
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  console.log('\n[Yeek] Installing/repairing dependencies, including devDependencies...\n');
  const result = spawnSync(npm, ['install', '--include=dev', '--no-audit', '--no-fund'], {
    cwd: root, env, stdio: 'inherit', shell: process.platform === 'win32'
  });
  if (result.error) {
    console.error(`[Yeek] Could not start npm: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(`[Yeek] npm install failed with exit code ${result.status}.`);
    process.exit(result.status || 1);
  }
}
let missing = missingPackages();
if (missing.length) {
  console.log(`[Yeek] Missing packages: ${missing.join(', ')}`);
  repairDependencies();
  missing = missingPackages();
}
if (missing.length) {
  console.error(`[Yeek] Required packages remain missing: ${missing.join(', ')}`);
  console.error('[Yeek] Check npm registry access, antivirus quarantine, or permissions.');
  process.exit(1);
}
console.log('[Yeek] Dependencies verified. TypeScript, Electron, Vite and React are ready.');
