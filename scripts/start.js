// Launches Electron with a clean env. VS Code terminals set ELECTRON_RUN_AS_NODE=1.
// That variable makes Electron run as plain Node, and then the app does not work.
const { spawn } = require('child_process');
const electron = require('electron');

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

// The window placer needs X11 (XWayland in a Wayland session). Electron 38 and later use Wayland by default.
const flags = process.platform === 'linux' ? ['--ozone-platform=x11'] : [];
const child = spawn(electron, [...flags, '.', ...process.argv.slice(2)], { stdio: 'inherit', env });
child.on('exit', (code) => process.exit(code ?? 0));
