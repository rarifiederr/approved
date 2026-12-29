// Configuration for `vscode-test` (@vscode/test-cli): integration tests that run inside VS Code.
import { defineConfig } from '@vscode/test-cli';

const launchArgs = ['--disable-extensions'];
// Electron refuses to start as root without this, which matters in some containers.
if (process.getuid?.() === 0) {
  launchArgs.push('--no-sandbox');
}

const shared = {
  version: process.env.VSCODE_TEST_VERSION ?? 'stable',
  workspaceFolder: './sample-workspace',
  launchArgs,
  mocha: {
    ui: 'bdd',
    timeout: 20000,
  },
};

export default defineConfig([
  {
    label: 'integration',
    files: 'out/test/integration/**/*.test.js',
    ...shared,
  },
  {
    // Pictures for pull requests: npm run test:screenshots (Linux, under Xvfb, needs xdotool).
    label: 'screenshots',
    files: 'out/test/screenshots/**/*.test.js',
    ...shared,
  },
]);
