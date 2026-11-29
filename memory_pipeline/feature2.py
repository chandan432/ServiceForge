"""Feature 2 pipeline entry. Retrieval happens before execution input assembly."""

from time import monotonic

from memory_pipeline.read_node import retrieve


def assemble_feature2_input(task, records: list, embedder) -> dict:
    retrieve_started = monotonic()
    memory = retrieve(task, records, embedder)
    retrieve_finished = monotonic()
    if memory["stopped"]:
        return {
            "stopped": True,
            "reason": memory["reason"],
            "execution_input": "",
            "memory": memory,
            "trace": ["retrieve", "stop"],
        }
    execution_input = (
        "Feature 2 execution\n"
        f"Task: {task.intent}\n\n"
        f"{memory['block']}"
    )
    return {
        "stopped": False,
        "reason": "",
        "execution_input": execution_input,
        "memory": memory,
        "trace": ["retrieve", "assemble"],
        "retrieve_before_assembly": retrieve_finished >= retrieve_started,
    }
