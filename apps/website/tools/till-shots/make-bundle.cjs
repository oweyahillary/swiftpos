// Wraps the till's compiled preload (apps/desktop/dist/main/preload.js, read only; DESKTOP=<apps/desktop> for another
// checkout's build) for a plain browser page; the version the till shows is that build's package.json version.
// require('electron') answers with a shim whose ipcRenderer.invoke goes to window.__ipc (mock.js).
const fs = require('fs');
const path = require('path');
const DESKTOP = process.env.DESKTOP || path.resolve(__dirname, '../../../desktop');
const src = fs.readFileSync(path.join(DESKTOP, 'dist/main/preload.js'), 'utf8');
const version = JSON.parse(fs.readFileSync(path.join(DESKTOP, 'package.json'), 'utf8')).version;
const shim = `{
  contextBridge: { exposeInMainWorld: (n, api) => { window[n] = api; } },
  ipcRenderer: {
    invoke: (ch, ...a) => window.__ipc(ch, ...a),
    on: () => {}, removeListener: () => {}, send: () => {}, sendSync: () => '${version}',
  },
}`;
const out = `(function(){ var module = { exports: {} }; var exports = module.exports;
var process = { platform: 'win32', env: {}, versions: {} };
var require = function (m) { if (m === 'electron') return ${shim}; throw new Error('preload require ' + m); };
${src}
})();`;
fs.writeFileSync(__dirname + '/preload.bundle.js', out);
console.log('ok', out.length);
