# Manual test checklist

CI runs the tests on Linux, macOS and Windows and inside the repo's dev container, but some setups
can't run there: a real trash, WSL, a Docker Desktop bind mount and Codespaces. Run this list in each
setup before a release and record the results in the release pull request.

## Setup

Install the VSIX from the pull request's **Package VSIX** artifact (**Extensions: Install from
VSIX...**), or press **F5** in the repo's dev container. Open `sample-workspace/` as the folder, or a
copy of it, since Approve and Reject change the files.

For a remote setup, install the VSIX after VS Code is attached, so it lands on the remote side. The
Extensions view should list Approved under the remote's name, not under **Local**.

## Setups

- [ ] Windows (local folder)
- [ ] WSL (folder on the Linux file system)
- [ ] Dev container on Docker Desktop, folder bind-mounted from the host (macOS or Windows)
- [ ] GitHub Codespaces
- [ ] Remote SSH (optional)

## Checks in each setup

1. [ ] The **Approvals** view lists the sample's received files, grouped by folder, and the status
       bar shows the count.
2. [ ] **Compare with Approved** on `text/Calculator.adds.received.txt` opens a diff, approved on the
       left.
3. [ ] **Compare with Approved** on `screenshots/Dashboard.loads.received.png` opens the image
       compare. Try all four modes; the images load in a second or two.
4. [ ] **✓ Approve** in the diff replaces the approved file, and the received file is gone.
5. [ ] **✗ Reject** in the image compare removes the received file: to the trash where there is one,
       or after a "delete permanently" question where there isn't.
6. [ ] Create two received files from a terminal in that setup (in a container, from the container's
       terminal). They show up in the Approvals view within a few seconds, or right after
       **Refresh**, and one notification offers a review.
7. [ ] **Approve All** on a folder approves every file in it after a confirmation.
8. [ ] In a container, after Approve, note the approved file's owner on the host (`ls -l`). It takes
       the received file's owner, so it should be your user when the tests run as your user.
9. [ ] On Windows, rename `Calculator.adds.approved.txt` to `calculator.adds.approved.txt`, approve
       `Calculator.adds.received.txt`, and check the approved file is now `Calculator.adds.approved.txt`.
10. [ ] In a multi-root workspace (add a second folder), each folder shows its own group in the
        Approvals view.
