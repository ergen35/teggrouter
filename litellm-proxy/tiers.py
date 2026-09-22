"""The provider's cost tiers, priced the same way `packages/shared/src/pricing.ts` prices
credits — a step function of total tokens, upper bound inclusive (§8.1bis). This file exists
because the balance hook runs inside the proxy, in Python, and cannot import the TypeScript
module that already does this. `test_tiers.py` loads the same fixture as
`packages/shared/src/pricing.spec.ts`: a boundary changed on one side without the other fails
here, in the same push, not in production.

Kept intentionally small and dependency-free — no litellm import, no asyncpg, nothing that
would make this file (or its test) need the container to run.
"""

from __future__ import annotations

from typing import NamedTuple


class Tier(NamedTuple):
	up_to: int | None  # inclusive; None = open-ended, only valid as the last tier
	cauris: str


# The grid in force at the time of writing (§8.1bis). `custom_callbacks.py` does not use this
# constant directly — it reads the live grid from Postgres — but it is what `test_tiers.py`
# checks by default, and what a hook falls back to if the database read ever raced ahead of a
# grid being present.
DEFAULT_TIERS: list[Tier] = [
	Tier(up_to=10_000, cauris="2.7"),
	Tier(up_to=100_000, cauris="13"),
	Tier(up_to=None, cauris="100"),
]


def parse_tiers(raw: list[dict]) -> list[Tier] | None:
	"""`billing_pricing.cost_tiers` (or `.sale_tiers`) as read from Postgres, validated the
	same way `tierFor` validates its grid before using it: bounds strictly ascending, at most
	one open tier and only as the last one. `None` on any violation — a malformed grid prices
	nothing rather than picking a tier that happened to match before the disorder was reached.
	"""
	if not raw:
		return None

	tiers: list[Tier] = []
	previous = -1
	for index, entry in enumerate(raw):
		up_to = entry.get("upTo")
		amount = entry.get("cauris") or entry.get("credits")
		if amount is None:
			return None

		if up_to is None:
			if index != len(raw) - 1:
				return None
			tiers.append(Tier(up_to=None, cauris=str(amount)))
			break

		if not isinstance(up_to, int) or isinstance(up_to, bool) or up_to <= previous:
			return None
		previous = up_to
		tiers.append(Tier(up_to=up_to, cauris=str(amount)))

	return tiers


def tier_for(tokens: int, tiers: list[Tier]) -> tuple[int, Tier] | None:
	"""The `(index, tier)` covering `tokens`, or `None` if `tokens` is negative, non-integer,
	or the grid is closed and nothing reaches this high. Assumes `tiers` already passed
	`parse_tiers` — this function does not re-validate ordering.
	"""
	if not isinstance(tokens, int) or isinstance(tokens, bool) or tokens < 0:
		return None
	if not tiers:
		return None

	for index, tier in enumerate(tiers):
		if tier.up_to is None or tokens <= tier.up_to:
			return index, tier

	return None
