"""Checks that do not require the embedding model."""

import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

from memory_pipeline.embeddings import HashEmbedder
from memory_pipeline.demo import candidates
from memory_pipeline.filter import forbidden_reason, validate
from memory_pipeline.read_node import retrieve
from memory_pipeline.schema import MemoryRecord, Namespace, TaskContext
from memory_pipeline.store import JsonMemoryStore, StoreCorruptError
from memory_pipeline.tokens import count_tokens
from memory_pipeline.write_node import WriteHook


class FilterAndStoreTests(unittest.TestCase):
    def test_stdout_never_gets_a_store_payload(self):
        self.assertEqual(forbidden_reason({"text": "BUILD SUCCESS\nraw stdout", "topic": "raw.stdout", "discard": True}), "discarded_payload")

    def test_corrupt_store_is_not_treated_as_empty(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "memory_store.json"
            path.write_text("{", encoding="utf-8")
            with self.assertRaises(StoreCorruptError):
                JsonMemoryStore(path).load()

    def test_other_namespace_cannot_satisfy_required_topic(self):
        namespace = Namespace("chandan432/ServiceForge", "homework/session-b2", "local")
        other = Namespace("other/repo", "main", "prod")
        record = MemoryRecord(
            id="foreign",
            namespace=other,
            text="Feature 1 uses a 45-minute travel buffer.",
            topic="scheduling.travel-buffer",
            feature="feature-1",
            source_task="feature-1",
            source_path="pipeline/decisions/feature-1-decisions.md",
            source_revision="e83b23f",
            source_branch=other.branch,
            timestamp="2026-11-20T09:00:00Z",
            updated_at="2026-11-20T09:00:00Z",
            type_tag="decision",
            memory_type="semantic",
            status="active",
            content_hash="x",
            embedding=HashEmbedder().embed(["buffer"])[0],
            embedding_model="test-hash",
            embedding_revision="test-hash@1",
        )
        task = TaskContext(
            feature="feature-2",
            role="design",
            intent="check isolation",
            namespace=namespace,
            query_text="travel buffer",
            required_topics=("scheduling.travel-buffer",),
        )
        result = retrieve(task, [record], HashEmbedder())
        self.assertTrue(result["stopped"])
        self.assertEqual(result["selected_ids"], [])

    def test_proposed_content_cannot_be_marked_active(self):
        candidate = dict(candidates()[2], status="active")
        self.assertEqual(validate(candidate), "proposed_content_marked_active")

    def test_retrieval_rejects_mismatched_embedding_revision(self):
        namespace = Namespace("repo", "branch", "local")
        record = self._record(namespace)
        record.embedding_revision = "different-revision"
        result = retrieve(self._task(namespace), [record], HashEmbedder())
        self.assertTrue(result["stopped"])
        self.assertIn("revision mismatch", result["reason"])

    def test_oversized_mandatory_memory_stops_without_injection(self):
        namespace = Namespace("repo", "branch", "local")
        record = self._record(namespace)
        record.text = "important constraint " * 500
        result = retrieve(self._task(namespace, ("topic",)), [record], HashEmbedder())
        self.assertTrue(result["stopped"])
        self.assertEqual(result["block"], "")

    def test_optional_memory_respects_serialized_ceiling(self):
        namespace = Namespace("repo", "branch", "local")
        records = [self._record(namespace, f"topic-{index}") for index in range(25)]
        result = retrieve(self._task(namespace), records, HashEmbedder())
        self.assertFalse(result["stopped"])
        self.assertEqual(result["token_count"], count_tokens(result["block"]))
        self.assertLessEqual(result["token_count"], 500)

    def test_failed_write_reports_after_two_retries(self):
        class FailingStore:
            attempts = 0

            def load(self):
                self.attempts += 1
                raise OSError("failure")

        store = FailingStore()
        hook = WriteHook(store, HashEmbedder(), Namespace("repo", "branch", "local"))
        try:
            receipt = hook.wait(hook.submit(candidates()[0]))
        finally:
            hook.close()
        self.assertEqual(store.attempts, 3)
        self.assertEqual(receipt["status"], "failed")
        self.assertEqual(receipt["detail"], "OSError")

    @staticmethod
    def _record(namespace, topic="topic"):
        embedder = HashEmbedder()
        return MemoryRecord(
            id=topic, namespace=namespace, text="booking buffer", topic=topic,
            feature="feature-1", source_task="feature-1", source_path="source.md",
            source_revision="revision", source_branch=namespace.branch,
            timestamp="2026-11-20T09:00:00Z", updated_at="2026-11-20T09:00:00Z",
            type_tag="fact", memory_type="semantic", status="active",
            content_hash=topic, embedding=embedder.embed(["booking buffer"])[0],
            embedding_model=embedder.model_id, embedding_revision=embedder.revision,
        )

    @staticmethod
    def _task(namespace, required_topics=()):
        return TaskContext(
            feature="feature-2", role="design", intent="test",
            namespace=namespace, query_text="booking buffer", required_topics=required_topics,
        )


class PipelineStepTests(unittest.TestCase):
    """Stage CLI contract: fail-closed exit codes, provenance and branch allowlist."""

    namespace = "repo:homework/b2:local"

    def _remember(self, store, *extra):
        argv = [
            "remember", "--store", str(store), "--namespace", self.namespace,
            "--topic", "scheduling.travel-buffer",
            "--text", "Feature 1 uses a 45-minute travel buffer.",
            "--source-path", "pipeline/decisions/feature-1-decisions.md",
            "--source-task", "feature-1", "--type-tag", "decision",
            "--memory-type", "semantic", "--status", "active",
            "--source-branch", "homework/b2", "--source-revision", "abc1234", *extra,
        ]
        return self._run(argv)

    def _run(self, argv):
        from memory_pipeline.pipeline_step import main
        output = io.StringIO()
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(io.StringIO()):
            code = main(argv, embedder_factory=HashEmbedder)
        return code, output.getvalue()

    def _retrieve(self, store, *extra):
        return self._run([
            "retrieve", "--store", str(store), "--namespace", self.namespace,
            "--role", "developer", "--query", "travel buffer", "--json", *extra,
        ])

    def test_round_trip_records_provenance_and_injects_under_ceiling(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Path(directory) / "store.json"
            code, output = self._remember(store)
            self.assertEqual(code, 0)
            receipt = json.loads(output)
            self.assertEqual(receipt["status"], "stored")
            self.assertEqual(receipt["source_revision"], "abc1234")
            code, output = self._retrieve(store)
            result = json.loads(output)
            self.assertEqual(code, 0)
            self.assertIn("45-minute travel buffer", result["block"])
            self.assertLessEqual(result["token_count"], 500)
            self.assertEqual(self._remember(store)[0], 0)

    def test_stops_without_injection_for_missing_source_or_mandatory_memory(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Path(directory) / "store.json"
            code, output = self._run([
                "remember", "--store", str(store), "--namespace", self.namespace,
                "--topic", "t", "--text", "x", "--source-path", "missing.md",
                "--source-task", "s", "--type-tag", "fact", "--memory-type", "semantic",
                "--status", "active", "--source-branch", "b", "--source-revision", "r",
            ])
            self.assertEqual(code, 2)
            self.assertFalse(store.exists())
            code, output = self._retrieve(store)
            self.assertEqual(code, 2)
            self.assertEqual(json.loads(output)["block"], "")

    def test_cross_branch_memory_requires_explicit_allowlist(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Path(directory) / "store.json"
            self._remember(store)
            self._run([
                "remember", "--store", str(store), "--namespace", self.namespace,
                "--topic", "review.gate",
                "--text", "Independent review runs after QA; any Fail blocks the PR.",
                "--source-path", "pipeline/orchestration.md", "--source-task", "c2",
                "--type-tag", "decision", "--memory-type", "semantic", "--status", "active",
                "--source-branch", "homework/c2", "--source-revision", "def5678",
            ])
            hidden = json.loads(self._retrieve(store, "--require", "review.gate")[1])
            self.assertTrue(hidden["stopped"])
            shown = json.loads(self._retrieve(
                store, "--require", "review.gate", "--allow-source", "homework/c2@def5678")[1])
            self.assertFalse(shown["stopped"])
            self.assertIn("Independent review", shown["block"])

    def test_unavailable_embedder_stops_stage(self):
        from memory_pipeline.embeddings import EmbedderUnavailable
        from memory_pipeline.pipeline_step import main

        def unavailable():
            raise EmbedderUnavailable("not installed")

        with contextlib.redirect_stdout(io.StringIO()):
            code = main(["retrieve", "--role", "developer", "--query", "q"], embedder_factory=unavailable)
        self.assertEqual(code, 3)

    def test_embedding_identity_ignores_model_card_metadata(self):
        from unittest import mock
        from memory_pipeline.embeddings import LocalMiniLM

        class Model:
            model_card_data = type("Card", (), {"base_model": "sentence-transformers/all-MiniLM-L6-v2"})()

            def __init__(self, name):
                pass

        fake = type(sys)("sentence_transformers")
        fake.__version__ = "3.0.1"
        fake.SentenceTransformer = Model
        with mock.patch.dict(sys.modules, {"sentence_transformers": fake}):
            embedder = LocalMiniLM()
        self.assertEqual(embedder.revision, "sentence-transformers/all-MiniLM-L6-v2@3.0.1")


if __name__ == "__main__":
    unittest.main()
