// `capacitor-electron vendor` copies only a plugin's electron/dist, which it assumes is a
// self-contained bundle. @wawjs/ai-host's electron plugin re-exports ../../dist/electron.js, so
// its dist folder has to be vendored too, or the packaged app fails to start (ERR_MODULE_NOT_FOUND).
const fs = require('node:fs');
const path = require('node:path');

const source = path.join(__dirname, '..', 'node_modules', '@wawjs', 'ai-host', 'dist');
const target = path.join(__dirname, 'vendor', 'node_modules', '@wawjs', 'ai-host', 'dist');

if (!fs.existsSync(source)) {
	throw new Error(`${source} is missing. Run npm ci in the app folder first.`);
}
if (!fs.existsSync(path.dirname(target))) {
	throw new Error('Run `capacitor-electron vendor` before vendor-extra.cjs.');
}

fs.cpSync(source, target, { recursive: true });
console.log(`Vendored ${source} -> ${target}`);
