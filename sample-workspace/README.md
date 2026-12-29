# Sample workspace

**Run Extension** (F5) opens this folder so you can try the extension on files shaped like the
ones Approval Tests writes. The integration tests use it too, so change it with care.

| Files | What they show |
| --- | --- |
| `text/Calculator.adds.*` | A failing text test: the received file differs from the approved one. |
| `text/Report.render.*` | A failing test with a non-`.txt` extension. |
| `text/Greeter.greets.approved.txt` | A passing test: approved file only. |
| `new-test/NewFeature.works.received.txt` | A new test with no approved file yet. |
| `screenshots/LoginPage.renders.*` | Screenshots where the button moved down one pixel. |
| `.approval_tests_temp/.failed_comparison.log` | The received → approved list some ports write. |

In a real project, received files are usually kept out of source control. They are committed
here on purpose.
