#!/usr/bin/env bash
# Runs every pipeline check and prints a PASS/FAIL/SKIP summary.
# Exit 0 = all passed, 1 = a check failed, 2 = nothing failed but something was skipped.
# Overrides: PYTHON (interpreter with memory_pipeline requirements), MVN (Maven binary).
set -u
cd "$(dirname "$0")/.."

PYTHON="${PYTHON:-python3}"
MVN="${MVN:-mvn}"
LOGS="$(mktemp -d)"
RESULTS=()
FAILED=0
SKIPPED=0

run() {
  local name="$1"; shift
  local log="$LOGS/${name// /-}.log"
  if "$@" >"$log" 2>&1; then
    RESULTS+=("PASS  $name")
  else
    RESULTS+=("FAIL  $name (log: $log)")
    FAILED=1
    echo "---- $name failed; last lines:"; tail -20 "$log"
  fi
}

skip() {
  RESULTS+=("SKIP  $1 — $2")
  SKIPPED=1
}

echo "Running pipeline checks (logs in $LOGS)..."

run "pipeline wiring" node --test scripts/pipeline-wiring.test.mjs
run "secrets hook" node --test .github/hooks/secrets-scan.test.mjs

if "$PYTHON" -c "import tiktoken" >/dev/null 2>&1; then
  run "memory pipeline" env PYTHONPATH=. "$PYTHON" -m unittest memory_pipeline.test_pipeline
else
  skip "memory pipeline" "install: $PYTHON -m pip install -r memory_pipeline/requirements.txt (or set PYTHON)"
fi

if [ -d frontend/node_modules ]; then
  run "frontend reservation screen" node --test frontend/test/feature-2-screen.test.cjs
else
  skip "frontend reservation screen" "run: npm --prefix frontend ci"
fi

if [ -d dispatcher-mcp/node_modules ]; then
  run "dispatcher MCP build" npm --prefix dispatcher-mcp run build
  run "dispatcher MCP contract" node --test dispatcher-mcp/test/feature-4.test.mjs
else
  skip "dispatcher MCP" "run: npm --prefix dispatcher-mcp ci"
fi

if command -v "$MVN" >/dev/null 2>&1; then
  run "backend regression" "$MVN" -q -f backend/pom.xml test
else
  skip "backend regression" "Maven not found; install Maven 3.9+ with Java 17 (or set MVN)"
fi

echo
echo "Pipeline verification summary"
printf '  %s\n' "${RESULTS[@]}"
if [ "$FAILED" -ne 0 ]; then echo "RESULT: FAILED"; exit 1; fi
if [ "$SKIPPED" -ne 0 ]; then echo "RESULT: INCOMPLETE (skipped checks are not passes)"; exit 2; fi
echo "RESULT: ALL CHECKS PASSED"
