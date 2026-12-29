// Runs the integration tests inside VS Code with `vscode-test`.
// On Linux with no display (CI, the dev container), it wraps the run in `xvfb-run -a`.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const bin = join(
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'vscode-test.cmd' : 'vscode-test',
);
const args = process.argv.slice(2);

const needsXvfb =
  process.platform === 'linux' &&
  !process.env.DISPLAY &&
  spawnSync('which', ['xvfb-run'], { stdio: 'ignore' }).status === 0;

if (!existsSync(bin)) {
  console.error(`Cannot find ${bin}. Run npm ci first.`);
  process.exit(1);
}

const [command, commandArgs] = needsXvfb ? ['xvfb-run', ['-a', bin, ...args]] : [bin, args];
const result = spawnSync(command, commandArgs, {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
process.exit(result.status ?? 1);
