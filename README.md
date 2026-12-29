# Approved

A VS Code extension that makes accepting and rejecting [Approval Tests](https://approvaltests.com/)
results fast. When a test fails, Approval Tests writes a `*.received.*` file next to the
`*.approved.*` file. Approved lets you right-click the received file to compare it with the approved
file (a text diff, or an image compare for screenshots), then approve or reject it.

> **Status:** early development. This first version sets up the project and the logic that pairs
> received and approved files. The commands come next; see the
> [roadmap](https://github.com/rarifiederr/approved/issues/1).

## How files are paired

Every Approval Tests port writes the received and approved files in the same folder, with names that
differ only by the `.received.` / `.approved.` token:

```text
ClassName.methodName.received.png   ↔   ClassName.methodName.approved.png
test_file.test_name.received.txt    ↔   test_file.test_name.approved.txt
Report.render.received.html.txt     ↔   Report.render.approved.html.txt
```

Approved looks only at the file name, uses the last token in it, and keeps everything after the
token as the extension.

## Contributing

### In a dev container (recommended)

You need Docker and the
[Dev Containers](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers)
extension; nothing else has to be installed.

1. Clone the repo and open it in VS Code.
2. Run **Dev Containers: Reopen in Container**. The container installs the dependencies with
   `npm ci`.
3. Run `npm run build && npm test` in the terminal, or press **F5** (Run Extension) to open the
   `sample-workspace` folder with the extension loaded.

### In GitHub Codespaces

[Open the repo in Codespaces](https://codespaces.new/rarifiederr/approved). The same dev container
runs there with no changes.

### On your own machine

Install Node.js 24 or later, then:

```sh
npm ci
npm run build
npm test
```

On Linux without a display, the integration tests run under `xvfb-run` when it is installed.

### Scripts

| Script                     | What it does                                                    |
| -------------------------- | --------------------------------------------------------------- |
| `npm run build`            | Type-checks, compiles the tests and bundles `dist/extension.js` |
| `npm run watch`            | Rebuilds the bundle on every change (used by F5)                |
| `npm run lint`             | ESLint                                                          |
| `npm run format`           | Prettier                                                        |
| `npm test`                 | Builds, then runs the unit and integration tests                |
| `npm run test:unit`        | Unit tests with coverage (100% required for `src/naming`)       |
| `npm run test:integration` | Integration tests inside VS Code, against `sample-workspace`    |
| `npm run package`          | Packages a `.vsix`                                              |

### Layout

| Folder              | What goes there                                         |
| ------------------- | ------------------------------------------------------- |
| `src/naming/`       | Pure file-pair logic, with no `vscode` import           |
| `src/commands/`     | Compare, Approve and Reject commands                    |
| `src/views/`        | The Approvals view and the status bar item              |
| `src/imageCompare/` | The webview that compares screenshots                   |
| `test/unit/`        | Mocha unit tests for pure modules                       |
| `test/integration/` | Tests that run inside VS Code with `@vscode/test-cli`   |
| `sample-workspace/` | Approval Tests style files for F5 and integration tests |

## License

[GPL-3.0](LICENSE)
