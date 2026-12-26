// Installs the npm packages when they are missing or do not agree with package-lock.json (example:
// after a git pull that changed the Electron version). SlaveDriver.bat and slavedriver.sh run this
// file on each start. It only reads a few small files when the installation is up to date.
import { spawnSync } from 'child_process';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');

/** True if each direct dependency has the version of package-lock.json, and the Electron program is there. */
function upToDate() {
  try {
    const { packages } = JSON.parse(read('package-lock.json'));
    const { dependencies, devDependencies } = packages[''];
    for (const name of Object.keys({ ...dependencies, ...devDependencies })) {
      const locked = packages[`node_modules/${name}`];
      if (locked.link) {
        if (!existsSync(path.join(root, 'node_modules', name))) return false;
      } else if (JSON.parse(read(`node_modules/${name}/package.json`)).version !== locked.version) return false;
    }
    // The Electron package does not contain the program. A separate download puts it into dist/.
    const electron = packages['node_modules/electron'].version;
    return read('node_modules/electron/dist/version').trim().replace(/^v/, '') === electron
      && existsSync(path.join(root, 'node_modules/electron/dist', read('node_modules/electron/path.txt')));
  } catch {
    return false;   // a file is missing
  }
}

if (!upToDate()) {
  // The Electron download fails on an older Node.js with an error that does not tell the cause.
  const need = JSON.parse(read('package.json')).engines.node.replace(/[^\d.]/g, '');
  const [a, b] = [process.versions.node, need].map((v) => v.split('.').map(Number));
  if (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])) {
    console.error(`SlaveDriver needs Node.js ${need} or later to install its packages. This computer has ${process.versions.node}.`);
    process.exit(1);
  }
  console.log('Installing dependencies...');
  const { status } = spawnSync('npm install', { cwd: root, stdio: 'inherit', shell: true });
  if (status !== 0) {
    console.error('The installation failed. If SlaveDriver runs now, quit it and start again.');
    process.exit(1);
  }
}
