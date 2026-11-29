# Software Factory performance hardening, round four

## Repository and baseline

Branch `main` in `kujolang/software-factory`. Baseline `71914d0b102b37068b1c67b71bbdfa38421aebf3`. Implementation `86da73470143ddaf500ca8519e76b84b2ebfefe4`.

The preceding main revision passed repository verification and GitHub CI. The focused baseline tests were repeated locally before editing. Measurements used the same macOS x86-64 host and Node 26.12.1 or Python 3.10.5. Python memory figures use tracemalloc.

## Finding and change

| ID | Priority | Finding | Implemented |
| --- | --- | --- | --- |
| PERF-4 | P1 | Portable evidence export hashed every staged artifact during inventory and hashed the same artifacts again for independent pre-publication verification. | Compute the first archive inventory while writing the fixed-size staging stream. Keep the fresh source comparison and independent stage verification after sealing. |

## Measurement

Five fresh Node processes per revision exported the same synthetic 80 MiB run. Every bundle identity matched. Median 1,392.0 ms (range 1,356.7–1,611.0 ms) before and 1,314.8 ms (range 1,265.3–1,423.4 ms) after. Export avoids one full staged-artifact reread.

## Compatibility and security

Archive formats, per-file bounds and local authority remain compatible. The regression corrupts a staged file after its copy digest was computed and confirms that independent verification rejects publication.

Existing configuration, environment settings, dependency pins and sibling interfaces remain compatible.

## Audit scope

| Checklist phases | Evidence |
| --- | --- |
| 0, 10, 11 | Repository guides and prior audits, runtime implementation, pinned dependencies and verification workflows. |
| 2, 3, 4, 16 | Traced repeat work, file access and memory through the measured path before changing it. |
| 5, 6, 15 | Review portable evidence transfer, Dispatch provenance, bounded record parsing, descriptor identity, archive admission and repeat source checks. This patch leaves candidate execution, approval, provider request context and import checks outside the changed path. |
| 7, 8, 9 | Inspected mutation handling, file bounds, byte identity and relevant publication or authority checks. |
| 1, 12, 13, 14, 17, 18 | Exact baseline, focused implementation, behavioral regression and equivalent before-and-after workloads. |

## Verification

Local `node --test --test-concurrency=2 tests/evidence.test.mjs` passed all 28 tests. `node scripts/check-docs.mjs` and `git diff --check` passed. The full `npm run verify` matrix runs in GitHub Actions on Linux and macOS because this host had about 1.6 GiB of free disk.
