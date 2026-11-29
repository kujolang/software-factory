# Software Factory performance hardening

## Scope and baseline

Repository `kujolang/software-factory`, branch `main`. Baseline `3babee07e7262cd8fc5603b849939c0d6d2eee51`. Verified code `ccbef7e801f4d4f570abce9d381b7f7001d532ce`.

Local software construction with pinned Kujo Runtime and Codex CLI, native Dispatch, Workcell, and an independently usable portable evidence verifier.

The aligned main checkout passed `npm run verify` (443 Node tests, eight Dispatch tests and Markdown checks). The benchmark uses the production portable verifier directly. Before and after measurements used the same macOS x86-64 host with Node 26.12.1 and Python 3.10.5.

## Finding and change

| ID | Priority | Area | Evidence | Action | Status |
| --- | --- | --- | --- | --- | --- |
| PERF-1 | P1 | Evidence inventory memory | `fileHashes()` allocated a full buffer even when the only consumer was SHA-256. | Export and verification hash inventory files through one reusable 256 KiB buffer. | Fixed |

The regression exports and verifies an empty file and a multichunk binary. A same-size mutation at the final byte still fails manifest verification. Existing tests cover legacy manifests, detached signatures, malformed records and inventory bounds.

## Performance

Seven independent Node processes per revision verified the same 192 MiB bundle with eight 24 MiB artifacts and one run record. Median peak process RSS from `process.resourceUsage().maxRSS` fell from 165.7 MiB to 45.5 MiB. The median moved from 961.8 ms (range 888.3–1,023.3 ms) to 852.5 ms (range 790.9–881.8 ms). The exact bundle ID was `sha256:bc469838d8064eff26d1e692e9719b8cc58086a3a6622121598445c303de5eaf` in every sample.

## Compatibility and security

The verifier still enforces regular-file and hardlink checks, exact lengths, stable descriptor metadata and SHA-256. Workcell, provider calls, MCP control grants and release authority are outside the resource change.

Existing dependency pins, configuration files and environment variables remain compatible.

## Coverage

| Checklist phases | Evidence |
| --- | --- |
| 1, 17, 18 | Aligned baseline, focused implementation and equivalent before and after workload. See verification below. |
| 0, 10, 11 | Read the architecture, adaptation, agent and security guides. Inspected the portable verifier, export entry point, package pins and Dispatch CI. |
| 2, 3, 4, 16 | Compared scan, full-file record parsing and hash-only inventory. Kept exact-byte reads for JSON, signature evidence and other consumers that require bytes. |
| 5, 6, 15 | Reviewed bounded provider snapshots, role activation, evidence receipts, MCP limits, replay and the Floor projection. The portable verifier still returns a compact JSON receipt. |
| 7, 8, 9 | Reviewed descriptor identity checks, inventory limits, detached signatures, source-copy resealing and recorded authority. |
| 12, 13, 14 | Extended the existing evidence suite and ran Dispatch and Markdown checks. The byte-identity test is the regression gate, with manual measurement for RSS and elapsed time. |

## Verification and limits

Passed `node --test tests/evidence.test.mjs` and `npm run verify`. `git diff --check` passed.

Provider-backed construction, rootless engine qualification and production workload profiling were outside this pass. Product Launch can continue to consume the same portable evidence verifier and schemas. Sibling repositories can continue using their existing interfaces.
