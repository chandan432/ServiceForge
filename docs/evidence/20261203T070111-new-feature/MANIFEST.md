# Curated evidence for run 20261203T070111-new-feature

- **Run id:** 20261203T070111-new-feature
- **Run status:** escalated
- **Files:** 15

Curated from an ignored local run folder; the original is not reproduced here. Transcripts, event streams,
prompts, usage files, logs, worktrees and run state are deliberately not copied.

| File | Bytes | SHA-256 |
|---|---|---|
| `args.json` | 182 | `bbdbe6dd8f04962f7acfe59fe0c5939a2fc381f728d9be51c9852e0f066131cf` |
| `dependency-audit/audit-summary.md` | 332 | `81a201b0170cab9140663cef6cec0d5fb9b63058d73c79068f3bf9283eeeb0c5` |
| `escalation.md` | 385 | `7db225eab079a1be9b82f8fb61a53037906ebba9cbe41b317915b304bb5366d4` |
| `mcp-acceptance/mcp-acceptance.json` | 1221 | `25fa2acfd392da524381c25a20de826d1d2612bf9f213eab1bb8bac776a52aa1` |
| `memory-read-ba/memory.json` | 597 | `05b3a74cba972a62d086edf8afd9667a4cb999611bce5478b3f084d0a06bc980` |
| `memory-read-build/memory.json` | 612 | `d8dbe614420c0de93b1567b704c43d88d6c280b44f778713d0032c5b6a710e09` |
| `memory-write/receipt.json` | 277 | `7ee6bf43c9650e108261862976f77c34bcedd30f2518f1e0f751cd633ea09c8b` |
| `qa/qa-summary.json` | 2482 | `6bbda34a011f5be58a3caa62062acdfd714f8dbf728c715244bf4e1dd3514660` |
| `qa/qa-summary.md` | 1763 | `32695998d5f791679136197407dbf09c34d4d4291bf7de30435f6d75f5997317` |
| `report.json` | 16666 | `927a273cf38ed38a0b98f254f810f9f650e5f2ab36b1c2dfb8ca4c2d01170ee9` |
| `report.md` | 3249 | `da59f64b5f4a8a8860271213a19ea76d090ac0b3be1e4bb30b733f522f50d278` |
| `review/application.diff` | 22510 | `e3533efb5eb4121ea718018173b9a35c287f7cb076760e011dc72c243ffa25fc` |
| `review/hook-attestation-posthoc.md` | 1643 | `1824b0538590e3e122b8170dc792e46ad09c53542d8e510b8141364eba02a26b` |
| `review/hook-evidence.md` | 1353 | `bf686ca28c5567e148fa128117ddbcb3212ed83f092303ce51816a030db53392` |
| `review/review.md` | 7991 | `52f11f692708e704334ea505c902e3c3ea62fb18d6fa8fbcaad7901fe58dc282` |

## Sanitization applied

- absolute paths containing `/.pipeline-runs/<run>/` become the run-relative path
- the repository root becomes `<repo>`
- the home directory becomes `~`
- every file passed the repository secrets scan and JSON files re-parse after sanitization
