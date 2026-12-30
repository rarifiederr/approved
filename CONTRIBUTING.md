# Contributing to Approved

## In a dev container (recommended)

You need Docker and the
[Dev Containers](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers)
extension; nothing else has to be installed.

1. Clone the repo and open it in VS Code.
2. Run **Dev Containers: Reopen in Container**. The container installs the dependencies with
   `npm ci`.
3. Run `npm run build && npm test` in the terminal, or press **F5** (Run Extension) to open the
   `sample-workspace` folder with the extension loaded.

## In GitHub Codespaces

[Open the repo in Codespaces](https://codespaces.new/rarifiederr/approved). The same dev container
runs there with no changes.

## On your own machine

Install Node.js 24 or later, then:

```sh
npm ci
npm run build
npm test
```

On Linux without a display, the integration tests run under `xvfb-run` when it is installed.

## Scripts

| Script                     | What it does                                                    |
| -------------------------- | --------------------------------------------------------------- |
| `npm run build`            | Type-checks, compiles the tests and bundles `dist/extension.js` |
| `npm run watch`            | Rebuilds the bundle on every change (used by F5)                |
| `npm run lint`             | ESLint                                                          |
| `npm run format`           | Prettier                                                        |
| `npm test`                 | Builds, then runs the unit and integration tests                |
| `npm run test:unit`        | Unit tests with coverage (100% required for `src/naming`)       |
| `npm run test:integration` | Integration tests inside VS Code, against `sample-workspace`    |
| `npm run test:screenshots` | Screenshots of the commands into `screenshots/` (Linux, Xvfb)   |
| `npm run package`          | Packages a `.vsix`                                              |

## Layout

| Folder              | What goes there                                         |
| ------------------- | ------------------------------------------------------- |
| `src/naming/`       | Pure file-pair logic, with no `vscode` import           |
| `src/commands/`     | Compare, Approve and Reject commands                    |
| `src/views/`        | The Approvals view and the status bar item              |
| `src/imageCompare/` | The webview that compares screenshots                   |
| `media/`            | Styles for the image compare webview                    |
| `test/unit/`        | Mocha unit tests for pure modules                       |
| `test/integration/` | Tests that run inside VS Code with `@vscode/test-cli`   |
| `test/screenshots/` | Takes the screenshots used in pull requests             |
| `sample-workspace/` | Approval Tests style files for F5 and integration tests |

## Manual checks before a release

Some setups can't run in CI: Windows with a real trash, WSL, Docker Desktop bind mounts and
Codespaces. [docs/manual-test-checklist.md](docs/manual-test-checklist.md) lists what to try in each.

## Releasing

1. Move the `Unreleased` notes in `CHANGELOG.md` under a new `## [x.y.z] - date` heading, and set
   the same version in `package.json` (`npm version x.y.z --no-git-tag-version`).
2. Merge that to `master`.
3. Tag the merge commit and push the tag: `git tag vx.y.z && git push origin vx.y.z`.

The **Release** workflow then runs the CI checks, packages the VSIX, publishes it to the VS Code
Marketplace and Open VSX, and creates a GitHub release with the VSIX and the changelog notes.
Versions below 1.0.0 go out as pre-releases. It needs these repository secrets:

| Secret     | What it is                                                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------------------ |
| `VSCE_PAT` | An Azure DevOps personal access token with the **Marketplace: Manage** scope for the `rarifiederr` publisher |
| `OVSX_PAT` | An Open VSX access token for the `rarifiederr` namespace                                                     |

A failed run can be re-run: each publish step skips a version that is already up.

To try the workflow without publishing, run **Release** by hand from the Actions tab. It runs the
checks and packages the `package.json` version, and stops there.

## Icon

`images/icon.png` is drawn by `scripts/make-icon.py` (Python 3 and Pillow):

```sh
python3 scripts/make-icon.py images/icon.png@256
```
