"""Run the B2 round trip and write sanitized evidence. No live customer data."""

import argparse
import json
from pathlib import Path

from memory_pipeline.embeddings import LocalMiniLM
from memory_pipeline.feature2 import assemble_feature2_input
from memory_pipeline.schema import Namespace, TaskContext
from memory_pipeline.store import JsonMemoryStore
from memory_pipeline.write_node import WriteHook

SOURCE_REVISION = "e83b23f"
NAMESPACE = Namespace("chandan432/ServiceForge", "homework/session-b2", "local")


def _fact(**overrides) -> dict:
    base = {
        "feature": "feature-2",
        "source_branch": NAMESPACE.branch,
        "source_revision": SOURCE_REVISION,
        "source_turn": None,
        "timestamp": "2026-11-28T12:00:00Z",
        "updated_at": "2026-11-28T12:00:00Z",
        "depends_on": ["feature-1"],
    }
    base.update(overrides)
    return base


def candidates() -> list:
    return [
        _fact(
            text=(
                "Feature 1 uses a 45-minute travel buffer; Parts Reservation must "
                "preserve scheduling and must not use travel time as stock quantity."
            ),
            topic="scheduling.travel-buffer",
            feature="feature-1",
            source_task="feature-1",
            source_path="pipeline/decisions/feature-1-decisions.md",
            type_tag="decision",
            memory_type="semantic",
            status="active",
            timestamp="2026-11-20T09:00:00Z",
            updated_at="2026-11-20T09:00:00Z",
        ),
        _fact(
            text=(
                "Historical defect: exact start-time comparison accepted overlapping "
                "bookings. Session A2 corrected interval checks and single-instance atomic save."
            ),
            topic="scheduling.overlap-lesson",
            feature="feature-1",
            source_task="session-a2",
            source_path="pipeline/decisions/feature-1-decisions.md",
            type_tag="lesson",
            memory_type="episodic",
            status="active",
            evidence_ref="pipeline/session-a2-ai-use-log.md",
            timestamp="2026-11-27T10:00:00Z",
            updated_at="2026-11-27T10:00:00Z",
        ),
        _fact(
            text="A3 proposes a 15-minute hold expiry. This is proposed, not an approved requirement.",
            topic="reservation.expiry",
            source_task="session-a3",
            source_path="pipeline/feature-2-planning/architecture-adr.md",
            type_tag="decision",
            memory_type="semantic",
            status="proposed",
            timestamp="2026-11-28T12:00:00Z",
            updated_at="2026-11-28T12:00:00Z",
        ),
        _fact(
            text="Load the build-code skill before changing ServiceForge backend or frontend code.",
            topic="workflow.build-skill",
            source_task="repository-instructions",
            source_path=".claude/skills/build-code-skill/SKILL.md",
            type_tag="context",
            memory_type="procedural",
            status="active",
            depends_on=[],
        ),
        {
            "text": "BUILD SUCCESS\nTests run: 10, Failures: 0\nraw stdout from Maven",
            "topic": "raw.stdout",
            "discard": True,
        },
        _fact(
            text="All tests passed, so Feature 2 is ready to ship.",
            topic="unsupported.success",
            source_task="session-b2",
            source_path="memory_pipeline/demo.py",
            type_tag="fact",
            memory_type="semantic",
            status="active",
        ),
    ]


def run(store_path: Path) -> dict:
    store = JsonMemoryStore(store_path)
    embedder = LocalMiniLM()
    hook = WriteHook(store, embedder, NAMESPACE)
    receipts = []
    try:
        for candidate in candidates():
            event_id = hook.submit(candidate)
            receipts.append(hook.wait(event_id))
    finally:
        hook.close()
    for candidate, receipt in zip(candidates(), receipts):
        expected = {"discarded"} if candidate["topic"] in {"raw.stdout", "unsupported.success"} else {"stored", "duplicate"}
        if receipt["status"] not in expected:
            raise RuntimeError(f"unexpected write result for {candidate['topic']}: {receipt['status']} ({receipt['detail']})")
    reloaded = JsonMemoryStore(store_path).load()
    design_task = TaskContext(
        feature="feature-2",
        role="design",
        intent="Plan parts reservation without changing Feature 1 scheduling.",
        namespace=NAMESPACE,
        query_text="earlier calendar defect where crossed appointment times were accepted even though they did not begin together",
        required_topics=("scheduling.travel-buffer",),
    )
    execution = assemble_feature2_input(design_task, reloaded, embedder)
    build_task = TaskContext(
        feature="feature-2",
        role="build",
        intent="Implement only approved parts-reservation rules.",
        namespace=NAMESPACE,
        query_text=design_task.query_text,
        required_topics=("scheduling.travel-buffer",),
    )
    build_execution = assemble_feature2_input(build_task, reloaded, embedder)
    other = Namespace("other/repo", "main", "prod")
    isolated = TaskContext(
        feature="feature-2",
        role="design",
        intent="Isolation check",
        namespace=other,
        query_text=design_task.query_text,
        required_topics=("scheduling.travel-buffer",),
    )
    isolation = assemble_feature2_input(isolated, reloaded, embedder)
    follow_up = assemble_feature2_input(design_task, reloaded, embedder)
    if execution["stopped"] or build_execution["stopped"] or follow_up["stopped"]:
        raise RuntimeError("Feature 2 retrieval stopped unexpectedly")
    if not isolation["stopped"]:
        raise RuntimeError("namespace isolation check failed")
    return {
        "embedding_model": embedder.model_id,
        "embedding_revision": embedder.revision,
        "receipts": receipts,
        "stored_topics": [record.topic for record in reloaded],
        "stored_statuses": {record.topic: record.status for record in reloaded},
        "design_execution": execution,
        "build_selected_ids": build_execution["memory"]["selected_ids"],
        "build_contains_proposed": "reservation.expiry" in build_execution["execution_input"],
        "isolation_stopped": isolation["stopped"],
        "isolation_reason": isolation["reason"],
        "follow_up_memory_blocks": follow_up["execution_input"].count("Memory evidence"),
        "token_count": execution["memory"]["token_count"],
        "trace": execution["trace"],
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--store", default="memory_pipeline/memory_store.json")
    parser.add_argument("--evidence", default="memory_pipeline/run-evidence.json")
    args = parser.parse_args()
    evidence = run(Path(args.store))
    Path(args.evidence).write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "token_count": evidence["token_count"],
        "stored_topics": evidence["stored_topics"],
        "trace": evidence["trace"],
        "build_contains_proposed": evidence["build_contains_proposed"],
        "isolation_stopped": evidence["isolation_stopped"],
        "isolation_reason": evidence["isolation_reason"],
    }, indent=2))


if __name__ == "__main__":
    main()
