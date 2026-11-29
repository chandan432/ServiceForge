"""Canonical JSON store with atomic publish and a rebuildable derived index."""

import json
import os
from pathlib import Path

from memory_pipeline.schema import MemoryRecord


class StoreCorruptError(RuntimeError):
    pass


class JsonMemoryStore:
    def __init__(self, path: Path):
        self.path = Path(path)
        self.index_path = self.path.with_suffix(".index.json")

    def load(self) -> list:
        if not self.path.exists():
            return []
        raw = self.path.read_text(encoding="utf-8")
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise StoreCorruptError(f"corrupt memory store: {self.path}") from exc
        if not isinstance(payload, dict) or not isinstance(payload.get("records"), list):
            raise StoreCorruptError(f"invalid memory store shape: {self.path}")
        return [MemoryRecord.from_dict(item) for item in payload["records"]]

    def publish(self, records: list, summaries: list) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "schema_version": 1,
            "records": [record.to_dict() for record in records],
            "summaries": summaries,
        }
        self._replace(self.path, payload)
        index = {
            "derived_from": [record.content_hash for record in records],
            "ids": [record.id for record in records if record.embedding],
        }
        self._replace(self.index_path, index)

    def current_index_ids(self, records: list) -> list:
        if not self.index_path.exists():
            return []
        index = json.loads(self.index_path.read_text(encoding="utf-8"))
        current = {record.id for record in records}
        return [record_id for record_id in index.get("ids", []) if record_id in current]

    @staticmethod
    def _replace(path: Path, payload: dict) -> None:
        temporary = path.with_suffix(path.suffix + ".tmp")
        temporary.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        os.replace(temporary, path)
