"""Runs against `packages/shared/src/tier-fixtures.json` — the same file
`packages/shared/src/pricing.spec.ts` loads. Both suites run in CI (§8.1 job `shared` for the
TypeScript side; this one has no container dependency, so it runs anywhere Python 3.11+ does).

    python3 -m unittest litellm-proxy/test_tiers.py -v
"""

from __future__ import annotations

import json
import unittest
from pathlib import Path

from tiers import DEFAULT_TIERS, Tier, parse_tiers, tier_for

FIXTURE_PATH = (
	Path(__file__).resolve().parent.parent / "packages" / "shared" / "src" / "tier-fixtures.json"
)


def load_fixture() -> dict:
	with FIXTURE_PATH.open(encoding="utf-8") as handle:
		return json.load(handle)


class DefaultTiersMatchFixture(unittest.TestCase):
	"""The fixture's sale tiers carry different amounts than `DEFAULT_TIERS` (which is the
	provider's *cost* grid — the hook never sells), but the two grids share the same boundaries
	by construction (§8.1bis: a sale tier may never cross a provider boundary). This checks the
	boundaries, not the amounts.
	"""

	def test_boundaries_match(self) -> None:
		fixture = load_fixture()
		fixture_bounds = [tier["upTo"] for tier in fixture["tiers"]]
		default_bounds = [tier.up_to for tier in DEFAULT_TIERS]
		self.assertEqual(fixture_bounds, default_bounds)


class TierForBoundaryCases(unittest.TestCase):
	def test_fixture_cases_against_default_tiers(self) -> None:
		fixture = load_fixture()
		for case in fixture["cases"]:
			with self.subTest(tokens=case["tokens"]):
				found = tier_for(case["tokens"], DEFAULT_TIERS)
				self.assertIsNotNone(found, case.get("why"))
				index, _tier = found
				self.assertEqual(index, case["tier"], case.get("why"))

	def test_fixture_cases_against_parsed_sale_tiers(self) -> None:
		# The hook reads `billing_pricing.cost_tiers` through the same `parse_tiers` a row of
		# `sale_tiers` would go through — this exercises that path, not just the hardcoded grid.
		fixture = load_fixture()
		parsed = parse_tiers(fixture["tiers"])
		self.assertIsNotNone(parsed)
		for case in fixture["cases"]:
			with self.subTest(tokens=case["tokens"]):
				found = tier_for(case["tokens"], parsed)
				self.assertIsNotNone(found)
				index, _tier = found
				self.assertEqual(index, case["tier"])

	def test_negative_and_non_integer_refused(self) -> None:
		for bad in (-1, 1.5, True):
			with self.subTest(tokens=bad):
				self.assertIsNone(tier_for(bad, DEFAULT_TIERS))

	def test_empty_grid_refused(self) -> None:
		self.assertIsNone(tier_for(0, []))


class ParseTiersRefusesMalformedGrids(unittest.TestCase):
	def test_bounds_not_ascending(self) -> None:
		raw = [{"upTo": 100, "cauris": "1"}, {"upTo": 50, "cauris": "2"}, {"upTo": None, "cauris": "3"}]
		self.assertIsNone(parse_tiers(raw))

	def test_open_tier_not_last(self) -> None:
		raw = [{"upTo": None, "cauris": "1"}, {"upTo": 100, "cauris": "2"}]
		self.assertIsNone(parse_tiers(raw))

	def test_no_open_tier(self) -> None:
		raw = [{"upTo": 100, "cauris": "1"}]
		# A closed grid is not itself malformed — `tier_for` past its ceiling is what returns
		# `None`, not `parse_tiers`.
		self.assertEqual(parse_tiers(raw), [Tier(up_to=100, cauris="1")])
		self.assertIsNone(tier_for(101, parse_tiers(raw)))

	def test_empty_list_refused(self) -> None:
		self.assertIsNone(parse_tiers([]))

	def test_duplicate_bound_refused(self) -> None:
		raw = [{"upTo": 100, "cauris": "1"}, {"upTo": 100, "cauris": "2"}, {"upTo": None, "cauris": "3"}]
		self.assertIsNone(parse_tiers(raw))


if __name__ == "__main__":
	unittest.main()
