"""Persistent run budget helpers. Cost rates are supplied by the operator."""
import os

OUTPUT_LIMIT = 1024


def defaults():
    return {"max_cycles": int(os.getenv("ECHO_MAX_CYCLES", "100")),
            "max_actions": int(os.getenv("ECHO_MAX_TOTAL_ACTIONS", "1000")),
            "max_actions_per_cycle": int(os.getenv("ECHO_MAX_ACTIONS_PER_CYCLE", "20")),
            "max_tokens": int(os.getenv("ECHO_MAX_TOTAL_TOKENS", "200000")),
            "max_cost_usd": float(os.getenv("ECHO_MAX_COST_USD", "0")),
            "input_usd_per_million": float(os.getenv("ECHO_INPUT_USD_PER_MILLION", "0")),
            "output_usd_per_million": float(os.getenv("ECHO_OUTPUT_USD_PER_MILLION", "0"))}


def empty_usage():
    return {"cycles": 0, "actions": 0, "input_tokens": 0, "output_tokens": 0, "cost_usd": 0.0, "stop_reason": ""}


def validate(limits, live):
    for key in ("max_cycles", "max_actions", "max_actions_per_cycle", "max_tokens"):
        if type(limits[key]) is not int or limits[key] < 1:
            raise ValueError(f"{key} must be a positive integer.")
    for key in ("max_cost_usd", "input_usd_per_million", "output_usd_per_million"):
        import math
        if not math.isfinite(limits[key]) or limits[key] < 0:
            raise ValueError(f"{key} must be a finite nonnegative number.")
    if live and limits["max_cost_usd"] and not (limits["input_usd_per_million"] and limits["output_usd_per_million"]):
        raise ValueError("Set both token prices to enable a live cost limit.")


def cost(limits, incoming, outgoing):
    return (incoming*limits["input_usd_per_million"] + outgoing*limits["output_usd_per_million"])/1_000_000


def reserve(limits, usage, incoming, outgoing, new_cycle):
    if new_cycle and usage["cycles"] >= limits["max_cycles"]:
        return "Maximum cycles reached."
    if usage["actions"] >= limits["max_actions"]:
        return "Maximum actions reached."
    if usage["input_tokens"] + usage["output_tokens"] + incoming + outgoing > limits["max_tokens"]:
        return "Token budget reached."
    if limits["max_cost_usd"] and usage["cost_usd"] + cost(limits, incoming, outgoing) > limits["max_cost_usd"]:
        return "Cost budget reached."
    return None


def charge(limits, usage, incoming, outgoing):
    usage["input_tokens"] += incoming
    usage["output_tokens"] += outgoing
    usage["cost_usd"] += cost(limits, incoming, outgoing)
