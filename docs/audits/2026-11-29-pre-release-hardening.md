# Software Factory pre-release hardening

## Repository and baseline

Branch `main` in `kujolang/software-factory`. Baseline `de754c1d59ac9f43ed8cbbdfb1d4566622fb3e44`. Implementation `f7271ad4e3839b94155d57e454f682e3906c39af`.

Local software construction uses Kujo Dispatch and Workcell. Portable terminal evidence can be exported, imported and independently verified.

The previous exact main revision passed its repository and CI checks. The new regression reproduced the issue on that revision before implementation.

## Finding and fix

| ID | Priority | Area | Finding | Action | Status |
| --- | --- | --- | --- | --- | --- |
| REL-1 | P0 | Correctness and integrity | On POSIX, an empty directory created after the final existence check could be replaced by the staging-directory rename. | Reserve the destination via exclusive mkdir, move the verified archive entries and expose the manifest last. Clean up owned output on a handled transfer failure. | Fixed |

The regression injects the competing empty directory at the publication boundary for export and import. Its inode and contents survive. A separate injected manifest-publication failure shows that a partially moved archive fails verification and rolls back.

## Compatibility and security

The archive format, manifest hashes and independent source and stage checks remain compatible. A claimed path can become visible before completion. The manifest is the readiness boundary, and an abrupt process failure may leave an incomplete path that verification rejects.

Existing dependency versions, configuration and environment variables remain compatible.

## Audit scope

| Checklist phases | Evidence |
| --- | --- |
| 0, 10, 11 | Repository instructions, previous performance audits, actual entry points, public contracts, dependency pins and existing CI. |
| 2, 3, 4, 16 | Reviewed the affected path for duplicate work, retained buffers and intentional validation. Timing and memory were outside this correctness change. |
| 5, 6, 15 | Reviewed terminal state requirements, byte streaming, digest inventories, archive staging, standalone verification, Workcell execution authority, bounded subprocess and MCP handling, preserved failure records and replay boundaries. |
| 7, 8, 9 | Reviewed the affected trust boundary, failure propagation and state or byte identity guarantees. |
| 1, 12, 13, 14, 17, 18 | Reproduced on baseline, implemented a narrow fix, checked normal and rejected paths, and reran applicable verification. |

## Cross-repository and release qualification

Existing sibling interfaces and pinned dependency contracts remain compatible. No new cross-repository dependency was introduced.

The evidence in this report covers deterministic and local qualification. Provider-backed mission qualification is a separate release activity.

## Verification

`node --test --test-concurrency=1 tests/evidence.test.mjs` passed 30 tests. `node scripts/check-docs.mjs` and `git diff --check` passed. The complete `npm run verify` matrix is provided by the pushed Linux and macOS CI run because local disk capacity is limited.
