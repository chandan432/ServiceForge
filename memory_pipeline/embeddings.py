"""Local embedding adapter. Keyword search is not an acceptable substitute."""

import math

from memory_pipeline import EMBEDDING_MODEL


class EmbedderUnavailable(RuntimeError):
    pass


def cosine(left: list, right: list) -> float:
    if len(left) != len(right):
        raise ValueError("embedding dimensions do not match")
    dot = sum(a * b for a, b in zip(left, right))
    left_norm = math.sqrt(sum(a * a for a in left))
    right_norm = math.sqrt(sum(b * b for b in right))
    if left_norm == 0 or right_norm == 0:
        return 0.0
    return dot / (left_norm * right_norm)


def normalized_relevance(similarity: float) -> float:
    return (similarity + 1.0) / 2.0


class HashEmbedder:
    """Deterministic test double. It must not be cited as semantic search."""

    model_id = "test-hash"
    revision = "test-hash@1"

    def embed(self, texts: list) -> list:
        vectors = []
        for text in texts:
            vector = [0.0] * 16
            for token in text.lower().split():
                vector[sum(ord(char) for char in token) % 16] += 1.0
            norm = math.sqrt(sum(value * value for value in vector)) or 1.0
            vectors.append([value / norm for value in vector])
        return vectors


class LocalMiniLM:
    model_id = EMBEDDING_MODEL

    def __init__(self):
        try:
            from sentence_transformers import SentenceTransformer
            import sentence_transformers
        except ImportError as exc:
            raise EmbedderUnavailable(
                "sentence-transformers is not installed; semantic search cannot run"
            ) from exc
        self._library_version = sentence_transformers.__version__
        self._model = SentenceTransformer(EMBEDDING_MODEL)
        self.revision = f"{EMBEDDING_MODEL}@{self._library_version}"
        config = getattr(getattr(self._model, "model_card_data", None), "base_model", None)
        if config:
            self.revision = f"{self.revision};card={config}"

    def embed(self, texts: list) -> list:
        vectors = self._model.encode(texts, normalize_embeddings=True)
        return [vector.tolist() for vector in vectors]
