# C1 AI-use log

- Used AI to inventory the current repository and reconcile the classroom
  handout with the committed Feature 2 spec.
- Used an AI tester role to add only uncovered integration and
  travel-buffer-independence tests. Human review of the diff and output remains
  necessary; no production implementation was delegated or changed.
- The added backend regression tests are in commit `44f2917`; that commit was
  reviewed and retained. The tester agent reran the backend, frontend, and MCP
  validation commands after its initial Java/Maven environment issue was
  resolved.
- Used AI to draft the test plan, QA-agent instructions, and CI wiring.
- Validation commands were run locally and their raw test output was captured
  in this folder. The C1 test plan explicitly identifies mocked MCP tests,
  skipped live integration, and classroom assumptions that do not apply here.
- After identifying the handout's missing multi-part rollback requirement,
  added the learner-approved backend-only atomic batch reservation API and
  focused service/REST regression tests. The final backend suite passed 40
  tests; the frontend and MCP contracts were not changed.
- No Jira server was queried. No real reservations or customer data were used.

## Learner review before submission

Review the listed test-to-criterion mappings and explain one integration test
and the notes-as-data check in your own words. Do not claim the host's MCP
approval gate has passed; that remains a separate B3 human verification.
