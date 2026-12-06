// Builds the web version of the app that the Windows desktop app runs:
// copies the audio library's pitch/tempo engine (loaded at runtime from
// /react-native-audio-api/signalsmithStretch.mjs) into public/, then exports.
const { execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const out = process.argv[2] || 'desktop/app';
const src = path.join(
  'node_modules/react-native-audio-api/lib/module/web-core/custom/wasm-audio-bufffer-source-node-stretcher/signalsmithStretch/SignalsmithStretch.mjs'
);
const destDir = path.join('public', 'react-native-audio-api');
fs.mkdirSync(destDir, { recursive: true });
// The library imports it with a lowercase "s".
fs.copyFileSync(src, path.join(destDir, 'signalsmithStretch.mjs'));

fs.rmSync(out, { recursive: true, force: true });
execSync(`npx expo export --platform web --output-dir ${out}`, { stdio: 'inherit' });
