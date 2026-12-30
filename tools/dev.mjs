// Runs the Colyseus game server (port 2567) and the Vite client (port 5173) together from the repo root.
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const kids = [
  spawn(process.execPath, ['--watch', '--env-file-if-exists=.env', '--import', './json-hook.mjs', 'src/index.ts'], {
    cwd: join(root, 'server'),
    stdio: 'inherit',
  }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host'], {
    cwd: join(root, 'client'),
    stdio: 'inherit',
  }),
];

const stop = (code = 0) => {
  for (const k of kids) if (!k.killed) k.kill();
  process.exit(code);
};
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
for (const k of kids) k.on('exit', (code) => { if (code) stop(code); });
