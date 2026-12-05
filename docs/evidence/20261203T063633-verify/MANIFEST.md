# Curated evidence for run 20261203T063633-verify

- **Run id:** 20261203T063633-verify
- **Run status:** escalated
- **Files:** 13

Curated from an ignored local run folder; the original is not reproduced here. Transcripts, event streams,
prompts, usage files, logs, worktrees and run state are deliberately not copied.

| File | Bytes | SHA-256 |
|---|---|---|
| `args.json` | 68 | `c366364aab34451b934970d306f4e7b63d411319c50a0787885ce53a0370a49d` |
| `dependency-audit/audit-summary.md` | 332 | `81a201b0170cab9140663cef6cec0d5fb9b63058d73c79068f3bf9283eeeb0c5` |
| `escalation.md` | 365 | `8a39d1ffdb062370c3f53e6876bc3f5014422bcecb6677ff23241241bf57c565` |
| `mcp-acceptance/mcp-acceptance.json` | 1221 | `25fa2acfd392da524381c25a20de826d1d2612bf9f213eab1bb8bac776a52aa1` |
| `memory-read-build/memory.json` | 944 | `01764c1d900861945045db1f4d54da034b109666846b72113ff9f66de15d572b` |
| `memory-write/receipt.json` | 260 | `84df006e5ea1857e3ad9781cc69b2f703ff99fae8a16c96451547dcda83316c0` |
| `qa/qa-summary.json` | 4482 | `51ba09075ac58558e91e326f78173d6e78a39f6f6977f206ae199a161ac89f02` |
| `qa/qa-summary.md` | 3114 | `2c50c40b802c33fe54aa021c3248b889d33ff2880aab3d669bb99387a3f73277` |
| `report.json` | 5715 | `9dac4dae2a6c32fbe2bddbf7773eea73410a1f90f3db5ae13c4f6bade0c4fd6e` |
| `report.md` | 1719 | `802a2285d191f9875d052846f1a3383a31f51fc1a6f4514f2a8d086467db174e` |
| `review/application.diff` | 40838 | `5a5df425b41d5ef5e922441ebb1548d3882c09d17109fcafe03e7868ac52d8e4` |
| `review/hook-evidence.md` | 187 | `381c8d38edd098f893d0c4905d695a35cf98411f691020985b81acda6ad1fbe5` |
| `review/review.md` | 8486 | `a6e2f5b498ed9410d2c732562257caed6b7925accdd4115acd2cbe9ddbdcf5d4` |

## Sanitization applied

- absolute paths containing `/.pipeline-runs/<run>/` become the run-relative path
- the repository root becomes `<repo>`
- the home directory becomes `~`
- every file passed the repository secrets scan and JSON files re-parse after sanitization
