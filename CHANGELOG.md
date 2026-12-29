# Changelog

## Unreleased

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
