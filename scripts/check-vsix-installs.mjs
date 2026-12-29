// Installs a packaged VSIX into a downloaded copy of VS Code and checks that it is listed.
// Usage: node scripts/check-vsix-installs.mjs path/to/approved.vsix
import { execFileSync } from 'node:child_process';
import {
  downloadAndUnzipVSCode,
  resolveCliArgsFromVSCodeExecutablePath,
} from '@vscode/test-electron';

const vsix = process.argv[2];
if (!vsix) {
  console.error('Usage: node scripts/check-vsix-installs.mjs path/to/approved.vsix');
  process.exit(1);
}

const executable = await downloadAndUnzipVSCode('stable');
const [cli, ...cliArgs] = resolveCliArgsFromVSCodeExecutablePath(executable);
const options = { encoding: 'utf8', shell: process.platform === 'win32' };

console.log(execFileSync(cli, [...cliArgs, '--install-extension', vsix, '--force'], options));
const installed = execFileSync(cli, [...cliArgs, '--list-extensions'], options).split(/\r?\n/);
if (!installed.includes('rarifiederr.approved')) {
  console.error(`rarifiederr.approved is not installed. Installed: ${installed.join(', ')}`);
  process.exit(1);
}
console.log('rarifiederr.approved installed from the VSIX.');
