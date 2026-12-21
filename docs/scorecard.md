# OpenSSF Scorecard

[OpenSSF Scorecard](https://scorecard.dev/) grades this repository's own supply-chain habits. It does not grade a folder scanned with `governsutra scan`. The CLI stays offline. It does not call Scorecard.

The [workflow](../.github/workflows/scorecard.yml) runs on every push to `main`, on branch-protection changes, and weekly. The analysis job publishes to the Scorecard API. That job may use only the actions Scorecard allows. The floor check runs in a second job. SARIF goes to code scanning. The README badge reads the live public result.

## Floor

Scorecard result on 2026-12-21T19:41:30Z for commit `8b24035e44e85864edf6f2cfe22e93c82aaf4693`. Scorecard v5.7.0. Overall **7.8**. The previous recorded scan was 7.8 on `47a8c76422cbdb85e0b44cad6922c9f55f473e72`. The overall floor stayed 7.8. It was not lowered. No named check rose on the fresh scan, so no check floor rose.

A public result on `09bcc87d2588b42adfaea6466b1dc153ffcebd6a` at 2026-12-20T19:19:21Z was overall **7.7**. Branch-Protection rose from -1 to 4, Signed-Releases rose from 8 to 10, and CII-Best-Practices rose from 0 to 2. Those check floors rose. The overall floor stayed 7.8 while CI failed. After the passing badge, the public result on `47a8c76` returned to 7.8 and CII-Best-Practices rose to 5.

`docs/scorecard-floor.json` is that result. After each Scorecard run on `main`, `node scripts/scorecard-floor.mjs results.json` fails when the overall score or any named check is below the floor. An equal score passes. A higher score passes and prints a notice to raise the floor. Never lower a number to make CI green. A score of 8 or higher is not required.

A score of `-1` means the probe did not score the check. The floor keeps `-1`. A later real score is a rise, not a reason to edit the file downward.

The required test job locks every number in the floor file, so a commit that lowers the file fails before merge.

## Checks on the floor commit

| Check | Floor | Why |
|---|---|---|
| Binary-Artifacts, CI-Tests, Dangerous-Workflow, Dependency-Update-Tool, Fuzzing, License, Packaging, Pinned-Dependencies, SAST, Security-Policy, Token-Permissions, Vulnerabilities | 10 | Passing on this scan |
| Signed-Releases | 10 | The last four GitHub releases have a Cosign `.sigstore.json` asset and a `.intoto.jsonl` provenance file |
| CII-Best-Practices | 5 | Project 18437 has the passing badge. Gold is not claimed |
| Code-Review | 0 | The probe counted 0/9 approved changesets |
| Contributors | 0 | Scorecard sees no separate organizations |
| Maintained | 0 | The repository is under 90 days old |
| Branch-Protection | 4 | A repository ruleset protects `main`. Approvers are not required, so a sole maintainer is not locked out |

Gold is not claimed. This page records the floor. It is not a certification.
