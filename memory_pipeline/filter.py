"""Retain/discard filter. Forbidden text is rejected before it is queued."""

import hashlib
import re

ALLOWED_TYPES = {"decision", "fact", "context", "lesson"}
ALLOWED_MEMORY = {"semantic", "procedural", "episodic"}
ALLOWED_STATUS = {"active", "proposed", "superseded", "rejected"}
REQUIRED = (
    "text",
    "topic",
    "feature",
    "source_task",
    "source_path",
    "source_revision",
    "source_branch",
    "timestamp",
    "type_tag",
    "memory_type",
    "status",
)

SECRET_RE = re.compile(
    r"(?i)(api[_-]?key|password|secret|token\s*=|ssn|customer\s+name|job note)"
)
STDOUT_RE = re.compile(
    r"(?i)(raw stdout|tests run:|build success|console output|^\s*\$ )"
)
UNVERIFIED_PASS_RE = re.compile(r"(?i)(all tests passed|test suite passed|mvn test.*pass)")
LIVE_STATE_RE = re.compile(r"(?i)(quantityOnHand|reservation id R-|live stock)")


def forbidden_reason(candidate: dict) -> str:
    text = str(candidate.get("text", ""))
    topic = str(candidate.get("topic", ""))
    if candidate.get("discard") or topic.startswith("raw.") or topic.startswith("live."):
        return "discarded_payload"
    if STDOUT_RE.search(text):
        return "raw_stdout"
    if SECRET_RE.search(text) or SECRET_RE.search(topic):
        return "sensitive_content"
    if LIVE_STATE_RE.search(text):
        return "live_business_state"
    if UNVERIFIED_PASS_RE.search(text) and not candidate.get("evidence_ref"):
        return "unverified_success_claim"
    return ""


def _status_for(text: str, inherited: str) -> str:
    if re.search(r"(?i)\bproposed\b", text):
        return "proposed"
    return inherited


def split_candidate(candidate: dict) -> list:
    parts = [part.strip() for part in re.split(r"\s+\|\|\s+", candidate["text"]) if part.strip()]
    topics = candidate.get("split_topics") or [candidate["topic"]] * len(parts)
    if len(parts) == 1:
        return [candidate]
    children = []
    for index, part in enumerate(parts):
        child = dict(candidate)
        child["text"] = part
        child["topic"] = topics[index]
        child["status"] = _status_for(part, candidate["status"])
        if re.search(r"(?i)historical defect", part):
            child["memory_type"] = "episodic"
            child["type_tag"] = "lesson"
        children.append(child)
    return children


def content_hash(namespace_display: str, topic: str, text: str, source_path: str) -> str:
    normalized = re.sub(r"\s+", " ", text.strip().lower())
    payload = f"{namespace_display}|{topic}|{normalized}|{source_path}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def validate(candidate: dict) -> str:
    reason = forbidden_reason(candidate)
    if reason:
        return reason
    missing = [field for field in REQUIRED if not candidate.get(field)]
    if missing:
        return "missing_provenance:" + ",".join(missing)
    if candidate["type_tag"] not in ALLOWED_TYPES:
        return "invalid_type_tag"
    if candidate["memory_type"] not in ALLOWED_MEMORY:
        return "invalid_memory_type"
    if candidate["status"] not in ALLOWED_STATUS:
        return "invalid_status"
    if candidate["status"] == "active" and re.search(r"(?i)\bproposed\b", candidate["text"]):
        return "proposed_content_marked_active"
    parts = [part for part in re.split(r"\s+\|\|\s+", candidate["text"]) if part.strip()]
    if candidate.get("split_topics") and len(candidate["split_topics"]) != len(parts):
        return "split_topic_count_mismatch"
    return ""
