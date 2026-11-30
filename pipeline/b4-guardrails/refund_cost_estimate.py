#!/usr/bin/env python3
"""Planning estimate only. ~4 characters/token is not a provider bill."""
CHARS_PER_TOKEN = 4
SYSTEM_CHARS, KB_CHARS, TICKET_CHARS = 900, 5_000, 300
STEPS, TICKETS_PER_DAY = 6, 8_000
OUTPUT_PER_STEP, SUMMARY_TOKENS = 150, 150
INPUT_USD_PER_MTOK, OUTPUT_USD_PER_MTOK = 3, 15

def tokens(chars):
    if chars % CHARS_PER_TOKEN:
        raise ValueError(f"{chars} is not divisible by {CHARS_PER_TOKEN}")
    return chars // CHARS_PER_TOKEN

def step_inputs():
    base = tokens(SYSTEM_CHARS + KB_CHARS + TICKET_CHARS)
    naive, optimized = [], []
    for step in range(1, STEPS + 1):
        naive.append(base + (step - 1) * OUTPUT_PER_STEP)
        # After step 2, history is a steady 150-token summary, so steps 2-6 stay flat.
        optimized.append(base if step == 1 else base + SUMMARY_TOKENS)
    return naive, optimized

def daily_usd(ticket_input_tokens):
    daily_in = ticket_input_tokens * TICKETS_PER_DAY
    daily_out = STEPS * OUTPUT_PER_STEP * TICKETS_PER_DAY
    return (daily_in / 1_000_000 * INPUT_USD_PER_MTOK
            + daily_out / 1_000_000 * OUTPUT_USD_PER_MTOK)

def main():
    naive, optimized = step_inputs()
    print("single-step base input tokens:", naive[0])
    print("naive per-step:", naive, "total", sum(naive))
    print("optimized per-step:", optimized, "total", sum(optimized))
    print("reduction input tokens/ticket:", sum(naive) - sum(optimized))
    print(f"naive daily cost: ${daily_usd(sum(naive)):.2f}")
    print(f"optimized daily cost: ${daily_usd(sum(optimized)):.2f}")

if __name__ == "__main__":
    main()
