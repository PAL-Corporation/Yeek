'use strict';
const fs = require('node:fs');
const path = require('node:path');
const output = path.join(__dirname, 'out');
if (fs.existsSync(output)) {
  fs.rmSync(output, { recursive: true, force: true });
  console.log('[Yeek] Removed previous build output.');
}
