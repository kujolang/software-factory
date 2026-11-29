# Software Factory performance hardening, round three

## Repository and baseline

Branch `main` in `kujolang/software-factory`. Baseline `8489ab2dc05df6f20ca7f5bd616c85dcb4601f9d`. Implementation `760fd5e2e018eabd5c50d17880e3dd0d36efe22e`.

Local software production uses pinned Kujo tooling, Dispatch and Workcell. Portable evidence remains independently verifiable with Node.

The preceding main revision passed the full repository verification. Its focused checks were repeated before the third pass. This host had approximately 2 GiB of free disk available, so the full post-change matrix was assigned to GitHub CI.

## Finding and change

| ID | Priority | Finding | Implemented |
| --- | --- | --- | --- |
| PERF-3 | P1 | Evidence export and import still allocated a whole-file buffer while staging each file. | Copy exact bytes through one reusable 256 KiB buffer, writing all bytes through an exclusive destination descriptor. |

## Measurement

The same macOS x86-64 host ran both revisions with Node 26.12.1 and Python 3.10.5.

Five fresh Node processes per revision exported an 80 MiB synthetic failed run with four binary artifacts and a small run record. The bundle ID matched each time. Median peak process RSS fell from 127.9 MiB to 48.1 MiB. Median 2,122.1 ms (range 1,982.1–2,431.7 ms) before and 2,215.1 ms (range 2,075.6–3,093.1 ms) after.

## Compatibility and security

The independently verified staged copy, source rechecks, unchanged bundle identities, private file modes and archive admission checks continue to apply. Evidence transfer is read-only with respect to the source and carries no execution authority.

Existing dependency pins, environment variables, configuration and sibling contracts remain compatible.

## Audit scope

| Checklist phases | Evidence |
| --- | --- |
| 0, 10, 11 | Repository instructions, prior audits, runtime source, public contracts, package pins and CI. |
| 2, 3, 4, 16 | Repeated work and allocations in the affected execution path. Retained distinct authority and integrity checks. |
| 5, 6, 15 | Reviewed archive publication, exact candidate hashing, bounded observer and MCP outputs, role inputs, replay and existing failure evidence. This change applies to portable archive staging. |
| 7, 8, 9 | Checked the affected failure paths, byte identity, resource ceilings and relevant locking or state assumptions. |
| 1, 12, 13, 14, 17, 18 | Prior exact baseline and rerun coverage, targeted regression tests and equivalent measured workloads. |

## Verification

The inventory regression now imports the multichunk binary and empty file, checks exact bytes, and verifies bundle identity. Local verification used the full evidence test file and documentation checker. The full repository suite runs in GitHub CI on Linux and macOS.

Commands include `node --test --test-concurrency=2 tests/evidence.test.mjs`, `node scripts/check-docs.mjs`, and `git diff --check`. CI runs `npm run verify`.
