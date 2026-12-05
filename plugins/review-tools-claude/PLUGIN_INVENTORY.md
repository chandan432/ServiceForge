# Plugin inventory: review-tools-claude

## Included (reusable workflow assets only)

| File | Why it belongs |
|---|---|
| `.claude-plugin/plugin.json` | plugin manifest (name, description, version, author) |
| `.mcp.json` | GitHub MCP server registration with a token placeholder |
| `README.md` | install, test and update instructions |
| `agents/pr-reviewer.md` | read-only PR reviewer agent |
| `hooks/hooks.json` | pre-write secrets hook registration |
| `scripts/secrets-scan.mjs` | hook implementation (patterns identical to the repo hook) |
| `skills/create-pr/SKILL.md` | deliberate draft-PR creation skill |
| `skills/review-pr/SKILL.md` | remote PR review skill (pending-review transaction) |
| `PLUGIN_INVENTORY.md` | this list |

## Deliberately excluded

- Application source and tests (`backend/`, `frontend/`, `dispatcher-mcp/`)
- Review reports, plans, screenshots and any story-specific evidence (`docs/reviews/`, `docs/evidence/`)
- The review checklist itself (it stays in each consuming repository)
- `.env` files, tokens, credentials, private keys; the MCP token is an environment placeholder only
- Any path outside this plugin directory
