"""Just-in-time retrieval, hybrid ranking, and hard token-ceiling packing."""

from datetime import datetime, timezone

from memory_pipeline.embeddings import cosine, normalized_relevance
from memory_pipeline.tokens import count_tokens

ZONE_LIMITS = {"semantic": 160, "procedural": 60, "episodic": 240}
ENVELOPE_LIMIT = 40
TOTAL_LIMIT = 500
RELEVANCE_FLOOR = 0.60


def _age_days(updated_at: str, now: datetime) -> float:
    updated = datetime.strptime(updated_at, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    return max(0.0, (now - updated).total_seconds() / 86400)


def _eligible(record, task) -> bool:
    if record.namespace != task.namespace:
        return False
    if record.status in {"superseded", "rejected"}:
        return False
    if record.status == "proposed" and task.role != "design":
        return False
    if record.source_branch != task.namespace.branch:
        allowed = {(branch, revision) for branch, revision in task.allowed_sources}
        if (record.source_branch, record.source_revision) not in allowed:
            return False
    return True


def _render(record) -> str:
    return (
        f"- [{record.memory_type}/{record.status}] {record.id} {record.topic}: "
        f"{record.text} (source: {record.source_path}@{record.source_revision})"
    )


def retrieve(task, records: list, embedder, now: datetime = None) -> dict:
    now = now or datetime.now(timezone.utc)
    eligible = [record for record in records if _eligible(record, task)]
    mandatory = [record for record in eligible if record.topic in task.required_topics]
    found_topics = {record.topic for record in mandatory}
    missing = [topic for topic in task.required_topics if topic not in found_topics]
    if missing:
        return _stop("mandatory source unavailable: " + ", ".join(missing))
    mandatory_ids = {record.id for record in mandatory}
    optional = [record for record in eligible if record.id not in mandatory_ids and record.embedding]
    if any(
        record.embedding_model != embedder.model_id
        or record.embedding_revision != embedder.revision
        for record in optional
    ):
        return _stop("embedding model or revision mismatch; rebuild the index")
    query_vector = embedder.embed([task.query_text])[0]
    scored = []
    for record in optional:
        relevance = normalized_relevance(cosine(query_vector, record.embedding))
        if relevance < RELEVANCE_FLOOR:
            continue
        age = _age_days(record.updated_at, now)
        score = 0.8 * relevance + 0.2 * (1 / (1 + age / 30))
        scored.append((score, relevance, record))
    scored.sort(key=lambda item: (-item[0], item[2].id))
    ranked = [record for _, _, record in scored[:10]]

    envelope = (
        f"Memory evidence for {task.feature}. Status labels are part of the evidence.\n"
    )
    if count_tokens(envelope) > ENVELOPE_LIMIT:
        return _stop("envelope exceeds 40 tokens")
    lines = [envelope.rstrip("\n")]
    used = {"semantic": 0, "procedural": 0, "episodic": 0}
    selected = []

    def try_add(record, required: bool) -> bool:
        line = _render(record)
        cost = count_tokens(line + "\n")
        zone = record.memory_type
        if used[zone] + cost > ZONE_LIMITS[zone] or count_tokens("\n".join(lines + [line])) > TOTAL_LIMIT:
            if required:
                return False
            return True
        lines.append(line)
        used[zone] += cost
        selected.append(record.id)
        return True

    for record in mandatory:
        if not try_add(record, required=True):
            return _stop(f"mandatory record does not fit: {record.topic}")
    for record in ranked:
        if not try_add(record, required=False):
            return _stop("optional packing failed closed")
    block = "\n".join(lines) + "\n"
    measured = count_tokens(block)
    if measured > TOTAL_LIMIT:
        return _stop(f"serialized block is {measured} tokens")
    return {
        "stopped": False,
        "reason": "",
        "block": block,
        "selected_ids": selected,
        "token_count": measured,
        "namespace": task.namespace.display(),
        "ranked_ids": [record.id for record in ranked],
        "scores": [
            {"id": record.id, "score": round(score, 4), "relevance": round(relevance, 4)}
            for score, relevance, record in scored[:10]
        ],
    }


def _stop(reason: str) -> dict:
    return {
        "stopped": True,
        "reason": reason,
        "block": "",
        "selected_ids": [],
        "token_count": 0,
        "namespace": "",
        "ranked_ids": [],
        "scores": [],
    }
