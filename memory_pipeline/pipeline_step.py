"""Pipeline-stage entry for the B2 store: JIT read before a role runs, write after approval.

Exit codes: 0 success, 2 fail-closed stop (nothing injected / nothing stored),
3 memory unavailable (embedding model missing or store corrupt).
"""

import argparse
import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

from memory_pipeline.embeddings import EmbedderUnavailable, LocalMiniLM
from memory_pipeline.read_node import retrieve
from memory_pipeline.schema import Namespace, TaskContext
from memory_pipeline.store import JsonMemoryStore, StoreCorruptError
from memory_pipeline.write_node import WriteHook

# The committed store was built in this exact namespace during B2.
DEFAULT_NAMESPACE = "chandan432/ServiceForge:homework/session-b2:local"
DEFAULT_STORE = "memory_pipeline/memory_store.json"
# Only the design-time BA role may see records still marked "proposed".
ROLE_SCOPES = {"ba": "design", "developer": "build", "tester": "build", "reviewer": "build"}
REQUIRED_TOPICS = {"feature-2": ("scheduling.travel-buffer",)}


def parse_namespace(value: str) -> Namespace:
    parts = value.split(":")
    if len(parts) != 3 or not all(parts):
        raise argparse.ArgumentTypeError("namespace must be repo:branch:env")
    return Namespace(*parts)


def parse_source(value: str) -> tuple:
    branch, separator, revision = value.rpartition("@")
    if not separator or not branch or not revision:
        raise argparse.ArgumentTypeError("allowed source must be branch@revision")
    return branch, revision


def _git(*args: str) -> str:
    return subprocess.run(["git", *args], check=True, capture_output=True, text=True).stdout.strip()


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def run_retrieve(args, embedder) -> int:
    records = JsonMemoryStore(Path(args.store)).load()
    required = tuple(args.require) if args.require else REQUIRED_TOPICS.get(args.feature, ())
    task = TaskContext(
        feature=args.feature,
        role=ROLE_SCOPES[args.role],
        intent=args.query,
        namespace=args.namespace,
        query_text=args.query,
        required_topics=required,
        allowed_sources=tuple(args.allow_source),
    )
    memory = retrieve(task, records, embedder)
    result = {
        "stage": args.role,
        "scope": task.role,
        "namespace": args.namespace.display(),
        "required_topics": list(required),
        "stopped": memory["stopped"],
        "reason": memory["reason"],
        "selected_ids": memory["selected_ids"],
        "token_count": memory["token_count"],
        "token_ceiling": 500,
        "block": memory["block"],
    }
    if args.json:
        print(json.dumps(result, indent=2))
    elif memory["stopped"]:
        print(f"STOP: {memory['reason']}. No memory injected; resolve before running the {args.role} stage.")
    else:
        print(memory["block"], end="")
        print(f"-- {memory['token_count']}/500 tokens, namespace {result['namespace']}", file=sys.stderr)
    return 2 if memory["stopped"] else 0


def _git_ok(*args: str) -> bool:
    return subprocess.run(["git", *args], capture_output=True).returncode == 0


def _provenance_problem(args, revision: str) -> str:
    """Why a write cites non-durable or unapproved provenance, or '' if it is acceptable."""
    blob = subprocess.run(["git", "show", f"{revision}:{args.source_path}"], capture_output=True)
    if blob.returncode != 0:
        return (f"source {args.source_path} is not committed at {revision}; "
                "memory must cite a committed source, not an untracked or ignored file.")
    if Path(args.source_path).read_bytes() != blob.stdout:
        return (f"source {args.source_path} differs from its committed content at {revision}; "
                "commit the change (or cite the revision that contains it) before storing memory.")
    if args.evidence_ref:
        if _git_ok("check-ignore", "-q", "--", args.evidence_ref):
            return (f"evidence {args.evidence_ref} is git-ignored and not durable; "
                    "curate it under docs/evidence/ and commit it first.")
        if not _git_ok("cat-file", "-e", f"HEAD:{args.evidence_ref}"):
            return f"evidence {args.evidence_ref} is not a committed file at HEAD; commit it before citing it."
    if args.status == "active" and not args.approval_ref:
        return "an active memory needs --approval-ref (who approved it, and where); store it as proposed otherwise."
    return ""


def run_remember(args, embedder) -> int:
    if not Path(args.source_path).is_file():
        print(f"STOP: source file {args.source_path} does not exist; memory must cite a committed source.")
        return 2
    revision = args.source_revision or _git("rev-parse", "--short", "HEAD")
    problem = _provenance_problem(args, revision)
    if problem:
        print(f"STOP: {problem}")
        return 2
    candidate = {
        "text": args.text,
        "topic": args.topic,
        "feature": args.feature,
        "source_task": args.source_task,
        "source_path": args.source_path,
        "source_revision": revision,
        "source_branch": args.source_branch or _git("rev-parse", "--abbrev-ref", "HEAD"),
        "source_turn": None,
        "timestamp": _now(),
        "type_tag": args.type_tag,
        "memory_type": args.memory_type,
        "status": args.status,
        "depends_on": args.depends_on,
        "approval_ref": args.approval_ref,
        "evidence_ref": args.evidence_ref,
    }
    hook = WriteHook(JsonMemoryStore(Path(args.store)), embedder, args.namespace)
    try:
        receipt = hook.wait(hook.submit(candidate))
    finally:
        hook.close()
    receipt.update({
        "namespace": args.namespace.display(),
        "source_branch": candidate["source_branch"],
        "source_revision": candidate["source_revision"],
    })
    print(json.dumps(receipt, indent=2))
    if receipt["status"] in {"stored", "duplicate"}:
        return 0
    return 1 if receipt["status"] == "failed" else 2


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m memory_pipeline.pipeline_step")
    commands = parser.add_subparsers(dest="command", required=True)

    def common(sub):
        sub.add_argument("--store", default=DEFAULT_STORE)
        sub.add_argument("--namespace", type=parse_namespace, default=parse_namespace(DEFAULT_NAMESPACE))
        sub.add_argument("--feature", default="feature-2")

    read = commands.add_parser("retrieve", help="JIT memory block for a pipeline stage (<=500 tokens)")
    common(read)
    read.add_argument("--role", required=True, choices=sorted(ROLE_SCOPES))
    read.add_argument("--query", required=True)
    read.add_argument("--require", action="append", default=[], help="mandatory topic; repeatable")
    read.add_argument("--allow-source", action="append", default=[], type=parse_source,
                      help="cross-branch recall allowlist entry branch@revision; repeatable")
    read.add_argument("--json", action="store_true")

    write = commands.add_parser("remember", help="store an approved, source-backed decision")
    common(write)
    write.add_argument("--topic", required=True)
    write.add_argument("--text", required=True)
    write.add_argument("--source-path", required=True)
    write.add_argument("--source-task", required=True)
    write.add_argument("--type-tag", required=True, choices=["decision", "fact", "context", "lesson"])
    write.add_argument("--memory-type", required=True, choices=["semantic", "procedural", "episodic"])
    write.add_argument("--status", required=True, choices=["active", "proposed"])
    write.add_argument("--approval-ref")
    write.add_argument("--evidence-ref")
    write.add_argument("--depends-on", action="append", default=[])
    write.add_argument("--source-branch", help="defaults to the current git branch")
    write.add_argument("--source-revision", help="defaults to the current git HEAD")
    return parser


def main(argv=None, embedder_factory=LocalMiniLM) -> int:
    args = build_parser().parse_args(argv)
    try:
        embedder = embedder_factory()
        if args.command == "retrieve":
            return run_retrieve(args, embedder)
        return run_remember(args, embedder)
    except (EmbedderUnavailable, StoreCorruptError) as exc:
        print(f"MEMORY UNAVAILABLE: {exc}. Stop the stage; do not continue without memory.")
        return 3


if __name__ == "__main__":
    sys.exit(main())
