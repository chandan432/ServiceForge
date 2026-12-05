---
name: create-pr
description: Open a DRAFT pull request through the GitHub MCP server, only when the user explicitly asks to create a PR. Confirms repository, source branch, base branch and draft status first, summarises the change, tests and review verdict, then returns the real PR URL and number. Never merges, never pushes, never runs on its own.
disable-model-invocation: true
---

# create-pr

This skill has a remote side effect (it creates a pull request). Run it only when the user invokes it.

## Steps

1. **Confirm the target.** Determine `owner/repo` from `git remote get-url origin`, the source branch from
   `git branch --show-current`, and the base branch (ask the user if it was not given; for a stacked series the
   base is the previous branch, not `main`). Check that the source branch exists on the remote
   (`git ls-remote --heads origin <branch>`). If it does not, stop and tell the user to push it themselves.
2. **Summarise the change.** From `git log <base>..<head>` and `git diff --stat <base>...<head>` write: what changed,
   the related story or spec, test status (cite the latest local or CI result; do not invent one), and the review
   outcome from `docs/reviews/` (state No-Ship verdicts plainly).
3. **Ask for confirmation.** Show `owner/repo`, head, base, `draft: true` and the proposed title and body. Wait for an
   explicit "yes". Do not continue without it. Exception: if the invocation contains `confirm=yes`, a script has already
   shown these exact details and the user typed "yes" to it; print the details, skip the wait, and continue.
4. **Create the draft PR** with the GitHub MCP tool `create_pull_request`, passing `draft: true`.
5. **Return** the real PR URL and number from the tool result. If the call fails, report the exact error; do not retry
   with different arguments or another tool.

## Boundaries

- Never merge, close, approve, push, create branches or edit files.
- Never create a non-draft PR. Never create a PR without step 3's confirmation.
- Never include credentials, tokens or customer data in the title or body.
