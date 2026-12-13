// Launches Electron with a clean env. VS Code terminals set ELECTRON_RUN_AS_NODE=1.
// That variable makes Electron run as plain Node, and then the app does not work.
const { spawn } = require('child_process');
const electron = require('electron');

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(electron, ['.', ...process.argv.slice(2)], { stdio: 'inherit', env });
child.on('exit', (code) => process.exit(code ?? 0));
