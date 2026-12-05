#!/usr/bin/env bash
# C3 one-command run: preflight, ONE typed confirmation, deliberate draft PR (create-pr skill), remote review
# (review-pr skill), then read the result back from GitHub. Never merges, pushes or edits files.
#
#   scripts/c3-run.sh --dry-run                 # print the plan and the prompts; no network, no token, no model
#   scripts/c3-run.sh                           # current branch into homework/session-c2
#   scripts/c3-run.sh --review-only 12          # skip creation, review PR number 12
#
# The token comes from the macOS Keychain item "github-mcp-pat" (or GITHUB_PERSONAL_ACCESS_TOKEN if already set).
# It is passed only to the child processes that need it and is never printed, logged or written to a file.
set -euo pipefail
cd "$(dirname "$0")/.."

HEAD_BRANCH="$(git branch --show-current)"
BASE_BRANCH="homework/session-c2"
BODY_FILE=".pipeline-runs/preserved/PR-C3-description.md"
TITLE=""
MODE="all"
PR_NUMBER=""
DRY=0
COST_CREATE="1"
COST_REVIEW="3"
CLAUDE_BIN="${CLAUDE_BIN:-claude}"
command -v "$CLAUDE_BIN" >/dev/null 2>&1 || CLAUDE_BIN="$HOME/.local/bin/claude"
LOG_DIR=".pipeline-runs/c3"
MCP_CONFIG="plugins/review-tools-claude/.mcp.json"

die() { echo "ERROR: $*" >&2; exit 1; }
usage() { sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 0; }

while [ $# -gt 0 ]; do
  case "$1" in
    --head) HEAD_BRANCH="${2:?}"; shift 2 ;;
    --base) BASE_BRANCH="${2:?}"; shift 2 ;;
    --title) TITLE="${2:?}"; shift 2 ;;
    --body-file) BODY_FILE="${2:?}"; shift 2 ;;
    --review-only) MODE="review"; PR_NUMBER="${2:?}"; shift 2 ;;
    --create-only) MODE="create"; shift ;;
    --dry-run) DRY=1; shift ;;
    -h|--help) usage ;;
    *) die "unknown option $1 (see --help)" ;;
  esac
done

REMOTE_URL="$(git remote get-url origin)"
SLUG="$(printf '%s' "$REMOTE_URL" | sed -E 's#^(https://github.com/|git@github.com:)##; s#\.git$##')"
OWNER="${SLUG%%/*}"
[ -n "$HEAD_BRANCH" ] || die "no current branch; pass --head"
[ -f "plugins/review-tools-claude/skills/create-pr/SKILL.md" ] || die "run from the ServiceForge repository"

skill_body() { awk '/^---$/{c++; next} c>=2' "plugins/review-tools-claude/skills/$1/SKILL.md"; }

if [ -z "$TITLE" ]; then
  TITLE="$(git log --reverse --format=%s "origin/$BASE_BRANCH..$HEAD_BRANCH" 2>/dev/null | head -1 || true)"
  TITLE="${TITLE:-$HEAD_BRANCH into $BASE_BRANCH}"
fi
COMMITS="$(git log --format='%h %s' "origin/$BASE_BRANCH..$HEAD_BRANCH" 2>/dev/null | head -20 || true)"
DIFFSTAT="$(git diff --shortstat "origin/$BASE_BRANCH...$HEAD_BRANCH" 2>/dev/null || true)"
BODY="(no body file found: write a short factual summary and state that tests and CI are described in the repository)"
[ -f "$BODY_FILE" ] && BODY="$(cat "$BODY_FILE")"

create_prompt() {
  cat <<EOF
$(skill_body create-pr)

---
Inputs (gathered by the script; do not run git commands):
- Repository: $SLUG
- Head branch: $HEAD_BRANCH
- Base branch: $BASE_BRANCH
- draft: true
- Title: $TITLE
- Commits in the PR:
$COMMITS
- Diff summary: $DIFFSTAT
- confirm=yes (the user typed "yes" at the script's prompt after seeing these details)

Use exactly the text between BODY START and BODY END as the PR body; do not add credentials or change facts.
BODY START
$BODY
BODY END
Report the PR URL and number.
EOF
}

review_prompt() {
  cat <<EOF
$(skill_body review-pr)

---
Inputs: repository $SLUG, pull request number $1. Load the checklist from
.github/instructions/review-checklist.instructions.md in the working directory first. Use event COMMENT only.
EOF
}

api() { # read-only GitHub API call; the token goes through curl's stdin config so it never appears in a process list
  printf 'header = "Authorization: Bearer %s"\n' "$TOKEN" | curl -sS -K - -H "Accept: application/vnd.github+json" "https://api.github.com/repos/$SLUG$1"
}
json() { python3 -c "import json,sys; d=json.load(sys.stdin); $1"; }

run_claude() { # $1 cost cap  $2 prompt  $3 built-in tools ("" for none)  $4.. allowed tools
  local cap="$1" prompt="$2" tools="$3"; shift 3
  local tool_args=(--tools)
  if [ -n "$tools" ]; then tool_args+=($tools); else tool_args+=(""); fi   # "" disables all built-in tools
  GITHUB_PERSONAL_ACCESS_TOKEN="$TOKEN" "$CLAUDE_BIN" -p "$prompt" \
    --no-session-persistence --permission-mode dontAsk --permission-prompts none \
    --strict-mcp-config --mcp-config "$MCP_CONFIG" --max-budget-usd "$cap" \
    "${tool_args[@]}" --allowedTools "$@" \
    --disallowedTools Bash Edit Write WebFetch WebSearch mcp__github__merge_pull_request
}

echo "== C3 run plan =="
echo "Repository : $SLUG"
echo "Head -> Base: $HEAD_BRANCH -> $BASE_BRANCH   (draft: true)"
echo "Title      : $TITLE"
echo "Body       : $BODY_FILE"
echo "Steps      : $( [ "$MODE" = review ] && echo "review PR #$PR_NUMBER" || { [ "$MODE" = create ] && echo "create draft PR" || echo "create draft PR, then review it"; } )"
echo "Model cost caps: create \$$COST_CREATE, review \$$COST_REVIEW (headless Claude, your quota)"
echo "Never done  : merge, push, edit files, approve or request changes"

if [ "$DRY" -eq 1 ]; then
  echo; echo "== DRY RUN: no token read, no network, no model call =="
  echo "--- create prompt (first 25 lines) ---"; create_prompt | head -25
  echo "--- review prompt (first 12 lines) ---"; review_prompt "<N>" | head -12
  exit 0
fi

# ---- token (never printed) ----
TOKEN="${GITHUB_PERSONAL_ACCESS_TOKEN:-}"
[ -n "$TOKEN" ] || TOKEN="$(security find-generic-password -a "$USER" -s github-mcp-pat -w 2>/dev/null || true)"
[ -n "$TOKEN" ] || die "no token. Store it: security add-generic-password -a \"\$USER\" -s github-mcp-pat -w"
command -v "$CLAUDE_BIN" >/dev/null 2>&1 || [ -x "$CLAUDE_BIN" ] || die "claude not found (set CLAUDE_BIN)"

# ---- preflight (read-only) ----
code="$(printf 'header = "Authorization: Bearer %s"\n' "$TOKEN" | curl -sS -o /dev/null -w '%{http_code}' -K - "https://api.github.com/repos/$SLUG")"
[ "$code" = "200" ] || die "token check returned HTTP $code (expect 200)"
echo "Preflight  : token ok (HTTP 200)"

if [ "$MODE" != "review" ]; then
  local_sha="$(git rev-parse "$HEAD_BRANCH")"
  remote_sha="$(git ls-remote --heads origin "$HEAD_BRANCH" | awk '{print $1}')"
  [ -n "$remote_sha" ] || die "branch $HEAD_BRANCH is not on the remote; push it yourself first"
  [ "$local_sha" = "$remote_sha" ] || die "local $HEAD_BRANCH differs from the remote; push your commits first"
  git ls-remote --exit-code --heads origin "$BASE_BRANCH" >/dev/null || die "base branch $BASE_BRANCH is not on the remote"
  existing="$(api "/pulls?state=open&head=$OWNER:$HEAD_BRANCH&base=$BASE_BRANCH" | json 'print(d[0]["number"] if d else "")')"
  [ -z "$existing" ] || die "an open PR already exists for this branch pair: https://github.com/$SLUG/pull/$existing (use --review-only $existing)"
  echo "Preflight  : branch pushed and in sync, no open PR for this pair"
fi

echo
printf 'Type "yes" to continue (this creates remote GitHub state): '
read -r answer
[ "$answer" = "yes" ] || { echo "Aborted; nothing was changed."; exit 1; }

mkdir -p "$LOG_DIR"; STAMP="$(date +%Y%m%dT%H%M%S)"

if [ "$MODE" != "review" ]; then
  echo "== Step 1: create draft PR =="
  run_claude "$COST_CREATE" "$(create_prompt)" "" mcp__github__create_pull_request | tee "$LOG_DIR/$STAMP-create.txt"
  PR_NUMBER="$(api "/pulls?state=open&head=$OWNER:$HEAD_BRANCH&base=$BASE_BRANCH" | json 'print(d[0]["number"] if d else "")')"
  [ -n "$PR_NUMBER" ] || die "no open PR found after the create step; see $LOG_DIR/$STAMP-create.txt"
  api "/pulls/$PR_NUMBER" | json 'print("PR #%s  draft=%s  %s" % (d["number"], d["draft"], d["html_url"])); sys.exit(0 if d["draft"] else 3)' \
    || die "the PR is NOT a draft. Close it on GitHub and report this."
fi

if [ "$MODE" != "create" ]; then
  echo "== Step 2: remote review of PR #$PR_NUMBER =="
  run_claude "$COST_REVIEW" "$(review_prompt "$PR_NUMBER")" "Read Grep Glob" \
    Read Grep Glob mcp__github__pull_request_read mcp__github__pull_request_review_write \
    mcp__github__add_comment_to_pending_review | tee "$LOG_DIR/$STAMP-review.txt"
fi

echo; echo "== Verification read back from GitHub =="
{
  api "/pulls/$PR_NUMBER" | json 'print("PR #%s  draft=%s  state=%s\n%s" % (d["number"], d["draft"], d["state"], d["html_url"]))'
  echo "Submitted reviews:"
  api "/pulls/$PR_NUMBER/reviews" | json 'print("\n".join("  %s by %s: %s" % (r["state"], r["user"]["login"], r["body"].strip().splitlines()[-1][:110] if r["body"].strip() else "(no summary)") for r in d) or "  NONE")'
  echo "Inline comments:"
  api "/pulls/$PR_NUMBER/comments" | json 'print("\n".join("  %s:%s  %s" % (c["path"], c.get("line") or c.get("original_line"), c["body"].strip().splitlines()[0][:90]) for c in d) or "  NONE")'
} | tee "$LOG_DIR/$STAMP-evidence.md"
echo; echo "Saved: $LOG_DIR/$STAMP-evidence.md (git-ignored). Paste the PR URL into both plugin READMEs and pipeline/c3/c3-ai-use-log.md."
echo "A human merges, never this script."
