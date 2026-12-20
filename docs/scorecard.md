# OpenSSF Scorecard

[OpenSSF Scorecard](https://scorecard.dev/) grades this repository's own supply-chain habits. It does not grade a folder scanned with `governsutra scan`. The CLI stays offline. It does not call Scorecard.

The [workflow](../.github/workflows/scorecard.yml) runs on every push to `main`, on branch-protection changes, and weekly. It uploads SARIF to code scanning. The README badge reads the live public result.

## Floor

Public result on 2026-12-20T16:57:23Z for commit `964ca8019a8dc15b6139c969b93027c105cbb2f1`. Scorecard v5.7.0. Overall **6.5**.

`docs/scorecard-floor.json` is that result. After each Scorecard run on `main`, `node scripts/scorecard-floor.mjs results.json` fails when the overall score or any named check is below the floor. An equal score passes. A higher score passes and prints a notice to raise the floor. Never lower a number to make CI green. A score of 8 or higher is not required.

A score of `-1` means the probe did not score the check. The floor keeps `-1`. A later real score is a rise, not a reason to edit the file downward.

The required test job locks every number in the floor file, so a commit that lowers the file fails before merge.

## Checks on the floor commit

| Check | Floor | Why |
|---|---|---|
| Binary-Artifacts, CI-Tests, Dangerous-Workflow, Dependency-Update-Tool, License, Packaging, SAST, Security-Policy, Token-Permissions, Vulnerabilities | 10 | Passing on this scan |
| Pinned-Dependencies | 7 | Actions are pinned to a commit. Two workflow `npm install` commands were not pinned by hash |
| Signed-Releases | 0 | GitHub release artifacts were unsigned |
| CII-Best-Practices | 0 | No bestpractices.dev badge. Gold is not claimed |
| Code-Review | 0 | The probe counted 0/10 approved changesets |
| Contributors | 0 | Scorecard sees no separate organizations |
| Fuzzing | 0 | Floor stays at the public scan. `.clusterfuzzlite/Dockerfile` is present so a later scan can count ClusterFuzzLite. CI runs the Jazzer.js target from the lockfile |
| Maintained | 0 | The repository is under 90 days old |
| Branch-Protection | -1 | The workflow token cannot read classic branch protection. This is not a score of 10 |

Gold is not claimed. This page records the floor. It is not a certification.
