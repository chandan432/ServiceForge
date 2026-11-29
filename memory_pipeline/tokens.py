"""Training token counter. This is cl100k_base, not a host-model billing count."""

import tiktoken

_ENCODER = tiktoken.get_encoding("cl100k_base")


def count_tokens(text: str) -> int:
    return len(_ENCODER.encode(text))
