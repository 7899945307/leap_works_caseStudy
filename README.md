# Analyte MDM demo app – AS_NN_TC_02

A static demo web app (HTML/CSS/JS, no backend) that simulates the NN Investigational Analyte create → approve/reject workflow. You can automate test case **AS_NN_TC_02** against it with Leapwork Play.

## Files
| File | Purpose |
|---|---|
| `index.html`, `styles.css`, `app.js` | The web app. Upload these three files as a static site. |
| `AS_NN_TC_02_Leapwork_Test_Case.docx` | The test case document to upload to Leapwork Play. |

## Hosting
Deploy the folder as a static site with `index.html` as the entry page. No build step or server is needed.

## Demo users
| Role | Username | Password |
|---|---|---|
| Analyte Master | analyte.master | Master@123 |
| Analyte Approver | analyte.approver | Approver@123 |
| Substance Data Maintainer | sdm.user | Sdm@123 |

Valid NN IDs (and the molecular weight each one fills in): NN1001 → 312.45, NN2002 → 478.62, NN3003 → 1024.80, NN9472 → 589.71.

## URL switches
- `?reset=1`: clears all demo data. Use it only at step 1.
- `?mode=defect`: breaks the workflow on purpose, so the test **fails**. On reject, the stage becomes Active, the task goes to My Closed Tasks, email 005 is not sent, and a task leaks to the Substance Data Maintainer.
- `?mode=normal`: the correct behaviour (the default), so the test **passes**.

Data is kept in the browser's localStorage. Run all 15 steps in the same browser session.
