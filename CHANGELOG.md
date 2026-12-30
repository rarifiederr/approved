# Changelog

All notable changes to Approved are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.0] - 2026-12-30

The first release on the VS Code Marketplace and Open VSX.

### Added

- **Compare with Approved** on a received file, from the Explorer, the editor tab, the Approvals
  view or the Command Palette, and **Compare with Received** on an approved file. A new test with no
  approved file is compared against an empty document.
- Image compare view for screenshots, with side by side, difference, swipe and onion skin modes,
  zoom, a tolerance slider, size checks and live reload.
- **Approve** moves the received file over the approved file (or copies it, with
  `approved.approveAction`); **Reject** moves it to the trash, and offers a permanent delete where
  there is no trash, as in some containers. Both work on several selected files.
- Approve and Reject buttons in the compare views, and `Alt+A` / `Alt+R` while one is active.
- **Approvals** view in the Explorer: every pending received file, grouped by folder, with a count
  badge, a "new" marker for tests with no approved file yet, and Compare, Approve and Reject buttons.
- Status bar count and one notification per test run when new received files appear.
- **Approve All** and **Reject All**, for the whole workspace or one folder, with a confirmation that
  lists the files.
- **Review Received Files** steps through the pending pairs: Approve, Reject or Skip (`Alt+S`) moves
  on, and a summary shows at the end. **Next** and **Previous** move freely.
- Uses Approval Tests' `.approval_tests_temp/.failed_comparison.log` for exact pairs, and offers to
  add that folder to `.gitignore`. When the log lists paths from another machine or container, says
  so and pairs files by name.
- Works in multi-root workspaces, over Remote SSH, WSL, Dev Containers and Codespaces (it runs where
  the files are), and in untrusted and virtual workspaces.
- On case-insensitive file systems, approving `Foo.received.txt` over `foo.approved.txt` gives the
  approved file the new name, so case-sensitive machines find it.
- Settings: `approved.exclude`, `approved.approveAction`, `approved.confirmBulk`,
  `approved.confirmSingle`, `approved.fileTokens`, `approved.imageExtensions` and
  `approved.onNewReceived`.

[Unreleased]: https://github.com/rarifiederr/approved/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/rarifiederr/approved/releases/tag/v1.0.0
