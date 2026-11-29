"""Record and task shapes for the B1 memory contract."""

from dataclasses import asdict, dataclass, field
from typing import Optional


@dataclass(frozen=True)
class Namespace:
    repo: str
    branch: str
    env: str

    def display(self) -> str:
        return f"{self.repo}:{self.branch}:{self.env}"

    def as_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, value: dict) -> "Namespace":
        return cls(value["repo"], value["branch"], value["env"])


@dataclass
class MemoryRecord:
    id: str
    namespace: Namespace
    text: str
    topic: str
    feature: str
    source_task: str
    source_path: str
    source_revision: str
    source_branch: str
    timestamp: str
    updated_at: str
    type_tag: str
    memory_type: str
    status: str
    content_hash: str
    schema_version: int = 1
    depends_on: list = field(default_factory=list)
    source_turn: Optional[str] = None
    approval_ref: Optional[str] = None
    evidence_ref: Optional[str] = None
    supersedes: Optional[str] = None
    embedding: Optional[list] = None
    embedding_model: Optional[str] = None
    embedding_revision: Optional[str] = None

    def to_dict(self) -> dict:
        data = asdict(self)
        data["namespace"] = self.namespace.as_dict()
        return data

    @classmethod
    def from_dict(cls, value: dict) -> "MemoryRecord":
        value = dict(value)
        value["namespace"] = Namespace.from_dict(value["namespace"])
        return cls(**value)


@dataclass(frozen=True)
class TaskContext:
    feature: str
    role: str
    intent: str
    namespace: Namespace
    query_text: str
    required_topics: tuple
    dependency_ids: tuple = ()
    allowed_sources: tuple = ()
