'use strict'
const assert = require('node:assert/strict')
const { requiresHandoffUpdate, hasHandoffUpdate } = require('../scripts/check-continuation.cjs')

assert.equal(requiresHandoffUpdate(['src/App.tsx']), true, 'UI changes require a handoff update')
assert.equal(requiresHandoffUpdate(['electron/main.ts']), true, 'Electron changes require a handoff update')
assert.equal(requiresHandoffUpdate(['tests/ui.integration.ts']), true, 'Test changes require a handoff update')
assert.equal(requiresHandoffUpdate(['AGENTS.md']), true, 'Project guidance changes require a handoff update')
assert.equal(requiresHandoffUpdate(['.gitignore']), false, 'Unrelated housekeeping can skip the handoff')
assert.equal(hasHandoffUpdate(['src/App.tsx', 'continuation/current.enc.json']), true)
assert.equal(hasHandoffUpdate(['src/App.tsx']), false)
console.log('Continuation handoff policy checks passed.')
