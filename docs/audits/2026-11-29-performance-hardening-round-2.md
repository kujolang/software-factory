# Software Factory performance hardening, round two

## Repository and baseline

Branch `main` in `kujolang/software-factory`. Baseline `501968606b802a442a5a5679991096002fdf981d`. Verified implementation `06b12556e617749577d5c9f5a1c1d9075e66cda5`.

Local software construction with Dispatch and Workcell. The standalone Node verifier audits portable evidence without running candidate code.

The previous main SHA passed 444 tests, eight native Dispatch tests, Markdown checks and the Linux and macOS CI jobs. An overlapping second-pass baseline hit the existing 30-second frozen-pack retry fixture timeout. The initial post-change run encountered host disk exhaustion. The retry used the same test files with four Node workers after benchmark scratch data was reclaimed.

## Finding and change

| ID | Priority | Finding | Implemented |
| --- | --- | --- | --- |
| PERF-2 | P1 | Recorded application and build bindings still loaded complete artifacts and encoded each file into a full base64 string. | Stream 192 KiB blocks on base64 boundaries. Check exact lengths and stable descriptor metadata. In portable bundles, revalidate raw manifest SHA-256 while computing the legacy candidate identity. |

## Measurement

The same macOS x86-64 host ran before and after workloads using Node 26.12.1 and Python 3.10.5.

Seven independent Node processes per revision verified identical recorded binding results for a synthetic 224 MiB candidate and build. Median peak process RSS fell from 279.2 MiB to 48.9 MiB. Host contention made elapsed samples variable, so memory is the measured claim.

## Compatibility and security

Bundle schemas, hashed byte serialization, CLI and release authority remain compatible. The verifier retains its file, symlink and hardlink checks.

Existing dependency pins, environment settings and sibling contracts remain compatible.

## Audit scope

| Checklist phases | Evidence |
| --- | --- |
| 0, 10, 11 | Repository instructions, architecture and primary code paths, prior audit, npm or native source pins, and the existing verification workflow. |
| 2, 3, 4, 16 | Inspected repeated work and resource cost in the affected path. Kept deterministic evidence and public handlers used by existing runs. |
| 5, 6, 15 | Read provider snapshots, bounded command capture, run/lifecycle artifacts and MCP scope. Scope here was portable candidate binding, separate from model latency, provider replay and Workcell isolation. |
| 7, 8, 9 | Inspected failure behavior, resource bounds and the authority and byte-binding checks described above. |
| 1, 12, 13, 14, 17, 18 | Baseline and equivalent fixtures, focused implementation, regression and repository verification. Measurements use offline fixtures. |

## Verification

The regression compares the legacy identity across chunk boundaries and a padded binary tail, then rejects a coherently resealed modification. Full evidence tests cover the standalone verifier and old exports.

Passed `node --test --test-name-pattern="large candidate bindings" tests/evidence.test.mjs`.

The local retry ran the three verification stages with reduced Node test concurrency.

```sh
node --test --test-concurrency=4 factory/tests.test.mjs factory/test-recheck.mjs tests/*.test.mjs
npm run test:dispatch
node scripts/check-docs.mjs
git diff --check
```
