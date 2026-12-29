# Changelog

## Unreleased

### 0.3.0: Review workflow

- **Approvals** view in the Explorer: every pending received file, grouped by folder, with a badge
  for the count, a "new" marker for tests with no approved file yet, and Compare, Approve and Reject
  buttons on each file.
- Status bar count (`3 received`) and one notification per test run when new received files appear
  (`approved.onNewReceived` can open the compare instead, or stay quiet).
- **Approve All** and **Reject All**, for the whole workspace or one folder, with a confirmation
  that lists the files.
- **Review Received Files** steps through the pending pairs: Approve, Reject or Skip (`Alt+S`) moves
  on to the next one, and a summary shows at the end. **Next** and **Previous** move freely.
- Uses Approval Tests' `.approval_tests_temp/.failed_comparison.log` for exact pairs, and offers to
  add that folder to `.gitignore`.
- Settings: `approved.exclude`, `approved.approveAction`, `approved.confirmBulk`,
  `approved.confirmSingle`, `approved.fileTokens`, `approved.imageExtensions` and
  `approved.onNewReceived`.

### 0.2.0: Compare and approve

- **Compare with Approved** on a received file, from the Explorer, the editor tab or the Command
  Palette, and **Compare with Received** on an approved file. A new test with no approved file is
  compared against an empty document.
- Image compare view for screenshots, with side by side, difference, swipe and onion skin modes,
  zoom, a tolerance slider, size checks and live reload.
- **Approve** moves the received file over the approved file; **Reject** moves it to the trash.
  Both work on several selected files.
- Approve and Reject buttons in the compare views, and `Alt+A` / `Alt+R` while one is active.

### 0.1.0: Foundation

- Project scaffold: TypeScript, esbuild, ESLint, Prettier, unit and integration tests.
- File-pair module that finds the approved file for a received file and back.
- Dev container and sample workspace for developing the extension.
- CI on Linux, macOS and Windows that packages a VSIX.
