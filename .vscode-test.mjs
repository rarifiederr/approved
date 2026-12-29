// Configuration for `vscode-test` (@vscode/test-cli): integration tests that run inside VS Code.
import { defineConfig } from '@vscode/test-cli';

const launchArgs = ['--disable-extensions'];
// Electron refuses to start as root without this, which matters in some containers.
if (process.getuid?.() === 0) {
  launchArgs.push('--no-sandbox');
}

export default defineConfig({
  label: 'integration',
  files: 'out/test/integration/**/*.test.js',
  version: process.env.VSCODE_TEST_VERSION ?? 'stable',
  workspaceFolder: './sample-workspace',
  launchArgs,
  mocha: {
    ui: 'bdd',
    timeout: 20000,
  },
});
