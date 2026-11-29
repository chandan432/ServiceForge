"""Non-blocking post-turn write hook and single background writer."""

import queue
import threading
import uuid
from datetime import datetime, timezone

from memory_pipeline.filter import content_hash, forbidden_reason, split_candidate, validate
from memory_pipeline.schema import MemoryRecord, Namespace


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class WriteHook:
    def __init__(self, store, embedder, namespace: Namespace):
        self.store = store
        self.embedder = embedder
        self.namespace = namespace
        self._queue = queue.Queue(maxsize=100)
        self._receipts = {}
        self._lock = threading.Lock()
        self._stop = False
        self._worker = threading.Thread(target=self._run, name="memory-write", daemon=True)
        self._worker.start()

    def submit(self, candidate: dict) -> str:
        event_id = "evt-" + uuid.uuid4().hex[:12]
        reason = forbidden_reason(candidate)
        if reason:
            self._save_receipt(event_id, "discarded", reason)
            return event_id
        try:
            self._queue.put_nowait({"id": event_id, "candidate": candidate})
        except queue.Full:
            self._save_receipt(event_id, "overflow", "queue_full")
        return event_id

    def wait(self, event_id: str, timeout: float = 30) -> dict:
        deadline = datetime.now(timezone.utc).timestamp() + timeout
        while datetime.now(timezone.utc).timestamp() < deadline:
            with self._lock:
                if event_id in self._receipts:
                    return dict(self._receipts[event_id])
            self._worker.join(0.05)
        raise TimeoutError(f"no write receipt for {event_id}")

    def close(self) -> None:
        try:
            self._queue.put(None, timeout=30)
        except queue.Full as exc:
            raise TimeoutError("memory writer queue did not drain") from exc
        self._worker.join(timeout=30)
        if self._worker.is_alive():
            raise TimeoutError("memory writer did not stop")

    def _save_receipt(self, event_id: str, status: str, detail: str, record_id: str = "") -> None:
        with self._lock:
            self._receipts[event_id] = {
                "event_id": event_id,
                "status": status,
                "detail": detail,
                "record_id": record_id,
            }

    def _run(self) -> None:
        while True:
            item = self._queue.get()
            if item is None:
                return
            for attempt in range(3):
                try:
                    self._process(item)
                    break
                except Exception as exc:
                    if attempt < 2:
                        continue
                    self._save_receipt(item["id"], "failed", type(exc).__name__)

    def _process(self, item: dict) -> None:
        records = self.store.load()
        accepted = []
        reason = validate(item["candidate"])
        if reason:
            self._save_receipt(item["id"], "discarded", reason)
            return
        for candidate in split_candidate(item["candidate"]):
            reason = validate(candidate)
            if reason:
                self._save_receipt(item["id"], "discarded", reason)
                return
            record, outcome = self._accept(candidate, records)
            if outcome:
                self._save_receipt(item["id"], outcome[0], outcome[1])
                return
            accepted.append(record)
        if not accepted:
            self._save_receipt(item["id"], "duplicate", "already stored")
            return
        vectors = self.embedder.embed([record.text for record in accepted])
        for record, vector in zip(accepted, vectors):
            record.embedding = [round(value, 6) for value in vector]
            record.embedding_model = self.embedder.model_id
            record.embedding_revision = self.embedder.revision
        merged = self._merge(records, accepted)
        self.store.publish(merged, _summaries(merged))
        self._save_receipt(item["id"], "stored", "published", accepted[0].id)

    def _accept(self, candidate: dict, records: list) -> list:
        digest = content_hash(
            self.namespace.display(),
            candidate["topic"],
            candidate["text"],
            candidate["source_path"],
        )
        if any(record.content_hash == digest for record in records):
            return None, ("duplicate", digest)
        same_topic = [
            record for record in records
            if record.topic == candidate["topic"] and record.namespace == self.namespace
        ]
        conflict = [
            record for record in same_topic
            if record.source_path != candidate["source_path"] and record.status == "active"
            and candidate["status"] == "active"
        ]
        if conflict:
            return None, ("needs_review", candidate["topic"])
        prior = [
            record for record in same_topic
            if record.source_path == candidate["source_path"] and record.status == "active"
            and candidate["status"] == "active"
        ]
        record = MemoryRecord(
            id="mem-" + digest[:12],
            namespace=self.namespace,
            text=candidate["text"],
            topic=candidate["topic"],
            feature=candidate["feature"],
            depends_on=list(candidate.get("depends_on", [])),
            source_task=candidate["source_task"],
            source_turn=candidate.get("source_turn"),
            source_path=candidate["source_path"],
            source_revision=candidate["source_revision"],
            source_branch=candidate["source_branch"],
            timestamp=candidate["timestamp"],
            updated_at=candidate.get("updated_at", candidate["timestamp"]),
            type_tag=candidate["type_tag"],
            memory_type=candidate["memory_type"],
            status=candidate["status"],
            approval_ref=candidate.get("approval_ref"),
            evidence_ref=candidate.get("evidence_ref"),
            supersedes=prior[-1].id if prior else None,
            content_hash=digest,
        )
        if prior:
            prior[-1].status = "superseded"
        return record, None

    @staticmethod
    def _merge(records: list, accepted: list) -> list:
        return records + accepted


def _summaries(records: list) -> list:
    by_feature = {}
    for record in records:
        by_feature.setdefault(record.feature, []).append(record.id)
    return [
        {
            "level": 2,
            "feature": feature,
            "member_ids": member_ids,
            "derived": True,
        }
        for feature, member_ids in sorted(by_feature.items())
    ]
