# OpenSSF Scorecard

[OpenSSF Scorecard](https://scorecard.dev/) grades this repository's own supply-chain habits. It does not grade a folder scanned with `governsutra scan`. The CLI stays offline. It does not call Scorecard.

The [workflow](../.github/workflows/scorecard.yml) runs on every push to `main`, on branch-protection changes, and weekly. The analysis job publishes to the Scorecard API. That job may use only the actions Scorecard allows. The floor check runs in a second job. SARIF goes to code scanning. The README badge reads the live public result.

## Floor

Scorecard result on 2026-12-20T18:20:37Z for commit `a0e40371ff460f69b9f9a8c28392c29ec471fe1c`. Scorecard v5.7.0. Overall **7.8**. The previous floor was 6.5 on `964ca8019a8dc15b6139c969b93027c105cbb2f1`. The floor rose. It was not lowered.

`docs/scorecard-floor.json` is that result. After each Scorecard run on `main`, `node scripts/scorecard-floor.mjs results.json` fails when the overall score or any named check is below the floor. An equal score passes. A higher score passes and prints a notice to raise the floor. Never lower a number to make CI green. A score of 8 or higher is not required.

A score of `-1` means the probe did not score the check. The floor keeps `-1`. A later real score is a rise, not a reason to edit the file downward.

The required test job locks every number in the floor file, so a commit that lowers the file fails before merge.

## Checks on the floor commit

| Check | Floor | Why |
|---|---|---|
| Binary-Artifacts, CI-Tests, Dangerous-Workflow, Dependency-Update-Tool, Fuzzing, License, Packaging, Pinned-Dependencies, SAST, Security-Policy, Token-Permissions, Vulnerabilities | 10 | Passing on this scan |
| Signed-Releases | 8 | The last four GitHub releases have a Cosign `.sigstore.json` asset. Provenance files are being attached. The floor stays 8 until a later public result is 10 |
| CII-Best-Practices | 0 | No bestpractices.dev badge. Gold is not claimed |
| Code-Review | 0 | The probe counted 0/11 approved changesets |
| Contributors | 0 | Scorecard sees no separate organizations |
| Maintained | 0 | The repository is under 90 days old |
| Branch-Protection | -1 | The workflow token cannot read classic branch protection. This is not a score of 10 |

Gold is not claimed. This page records the floor. It is not a certification.
