# C3 AI-use log

## What the AI assistant did

Drafted and generated the two plugins, the skills, the PR-reviewer agent, the MCP configuration, the wiring tests and the runbook, and ran
`claude plugin validate` and the repository test suite. The learner has not yet run the draft-PR creation, the remote review, or either
plugin installation. Nothing below claims they happened.

## Status

| Requirement | State |
|---|---|
| `create-pr` skill that opens a draft PR deliberately | Written; not yet run |
| PR-review agent that reads the C2 checklist by path and uses the pending-review transaction | Written; not yet run |
| Draft PR with a submitted review and an inline comment | **Not done** (needs the learner's GitHub token) |
| Copilot plugin (root `plugin.json`) | Written; VS Code install and update **not done** |
| Claude plugin (`.claude-plugin/plugin.json`) | Written and validated; sideload and `/reload-plugins` **not done** |
| Inventory, README, version | Done |

## Reflection (learner to complete after running)

- What changed when the review agent moved from a local working tree to the remote PR diff?
- Which C2 checklist item was hardest to express as a useful inline PR finding, and why?
- What belonged in the plugin, and what did you keep in the consuming repository? (Draft: the PR workflow, hook and MCP registration are
  plugin; the checklist, specs, rules and reports stay in the repository, so each project keeps its own standard.)
- Which component was portable, and which needed client-specific handling? (Draft: the two skills are identical text; manifest location,
  hook file, agent file name and MCP variable syntax differ.)
- Which hook or MCP command did you inspect before installing, and what risk would it have introduced? (Draft: the hook script and the MCP
  URL; a malicious plugin could send your token to another server or run commands on every write.)
- If a teammate installs this tomorrow, what shows they get the intended workflow? (Draft: the inventory, the wiring tests that fail on
  drift, and the recorded install and reload results once you add them.)
