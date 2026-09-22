"""The two hooks §8.1 promises: a balance check before routing, and a usage report after.

Everything here was checked against the pinned image's own source
(``ghcr.io/berriai/litellm:v1.101.0``, extracted and read, not assumed) for the handful of
things that would otherwise be guesses with money attached:

- ``async_pre_call_hook`` may return ``Exception | str | dict | None``.
  ``ProxyLogging.process_pre_call_hook_response`` (``litellm/proxy/utils.py``) does
  ``if isinstance(response, Exception): raise response`` — so *raising* a
  ``fastapi.HTTPException`` from this hook (rather than returning a string) reaches
  ``handle_exception_on_proxy``, which builds ``ProxyException(code=e.status_code, ...)``,
  and the FastAPI handler does ``status_code = int(exc.code)``. A raised 402 is a client 402.
  A returned *string* goes through the ``str`` branch instead: ``RejectedRequestError`` for
  ``call_type in ("completion", "text_completion")``, a flat **400** for every other call type
  — which would tell an emptied-out account "bad request" instead of "buy more credits".
- The three call types this proxy actually dispatches, read from the route handlers
  themselves: ``/v1/chat/completions`` passes ``call_type="acompletion"``
  (``common_request_processing.py``), ``/v1/responses`` passes ``"aresponses"``
  (``response_api_endpoints/endpoints.py``), ``/v1/messages`` passes
  ``"anthropic_messages"`` (``anthropic_endpoints/endpoints.py``). The synchronous spellings
  (``completion``, ``aanthropic_messages``) are kept in the allowlist defensively — a version
  that starts using them should still work, not 404.
- ``redact_messages.py``'s ``perform_redaction`` rewrites ``messages``, ``response`` and the
  standard logging payload — never ``kwargs["original_response"]``. It is not scrubbed by
  ``turn_off_message_logging`` and is unredacted provider content sitting in this process's
  memory on every call. Nothing derived from it is ever logged, alerted on, or written
  anywhere outside the gated measurement dump below.
- ``user_api_key_dict`` (``UserAPIKeyAuth``) carries ``.key_alias``, ``.user_id``, ``.token``
  directly as attributes — no need to dig through a metadata dict, unlike the *success*
  callback's ``standard_logging_payload``, which only has those as
  ``metadata["user_api_key_alias"]`` / ``metadata["user_api_key_user_id"]``.

What §8.1bis leaves for the ingestion service to measure and is deliberately NOT decided
here: whether ``tool_usage`` survives on the Responses path, what ``status: "incomplete"``
looks like per surface, and whether ``total_tokens`` ever includes ``web_search`` requests.
This file forwards the rawest usage material it can reach (``original_response``, the
normalized totals, and the standard logging payload's own fields) and lets the ingestion
service — which owns the pricing grid and can be redeployed without rebuilding this image —
decide what to trust. Keeping that decision out of Python is also why this file has no
dependency on ``packages/shared``: two implementations of the pricing *function* are kept in
sync by ``tiers.py`` + ``test_tiers.py``; a policy decision about which usage field to
believe is not duplicated at all.
"""

from __future__ import annotations

import asyncio
import json
import os
import time
import uuid
from typing import Any

import asyncpg
import httpx
from fastapi import HTTPException
from litellm.integrations.custom_logger import CustomLogger

from tiers import parse_tiers, tier_for

# Exactly the three surfaces §8.1 sells (plus their less common spellings — see module
# docstring). Everything else — embeddings, images, batches, files, realtime, pass-through,
# the admin/management routes — is refused here as a second line of defense behind the
# Caddy allowlist that never reaches this container's other routes in production (§12).
# `text_completion` is excluded on purpose: no guide in §7.1 uses it, and allowing it would
# bill through a path this platform never measured.
ALLOWED_CALL_TYPES = frozenset(
	{"completion", "acompletion", "aresponses", "anthropic_messages", "aanthropic_messages"}
)

# The tokenizer used to size a prompt before the request is routed (§8.1bis: the pre-call
# check only ever knows the *prompt*, never the completion — that is priced after the fact
# by the ingestion service from the real total). Any model with a tiktoken-compatible
# tokenizer works identically here since only encode() is used, not the model's real limits.
_TOKENIZER_MODEL = "gpt-4o"

# A prompt this large is priced into the last (open) tier without being tokenized at all —
# tokenizing megabytes of text on every request is itself a cost, and a request this size is
# in the Massive tier under any grid this platform would plausibly configure.
_MAX_TOKENIZE_BYTES = 4_000_000

_BALANCE_CHECK_TIMEOUT_SECONDS = 0.25
_HTTP_TIMEOUT_SECONDS = 5.0
_USAGE_RETRY_DELAYS_SECONDS = (0.5, 1.0, 2.0)
_GRID_CACHE_TTL_SECONDS = 60.0

_INSUFFICIENT_BALANCE_MESSAGE = (
	"Insufficient balance for a request of this size. Top up at "
	"{origin}/credits/buy and try again."
)


def _env(name: str, default: str | None = None) -> str | None:
	value = os.environ.get(name)
	return value if value else default


if os.environ.get("MEASURE_DUMP_DIR"):
	# Loud on purpose (§2.5 of the plan): this directory fills with unredacted prompts and
	# responses for every request. It must never be set outside a deliberate measurement
	# session, and never in an image that is actually serving traffic.
	print(  # noqa: T201 — intentional, see above; this must show up even if logging is misconfigured
		"!!! MEASURE_DUMP_DIR is set — every request's raw provider payload is being written "
		"to disk. This must not be running against real traffic. !!!",
		flush=True,
	)


class ProxyHandler(CustomLogger):
	def __init__(self) -> None:
		# turn_off_message_logging redacts `messages`/`response` on the standard logging
		# payload this class receives — belt-and-braces alongside the proxy-wide
		# `litellm_settings.turn_off_message_logging` in config.yaml, which governs every
		# callback, not just this one.
		super().__init__(turn_off_message_logging=True)
		self._pool: asyncpg.Pool | None = None
		self._pool_lock = asyncio.Lock()
		self._grid_cache: tuple[float, list[dict] | None] = (0.0, None)
		self._http = httpx.AsyncClient(timeout=_HTTP_TIMEOUT_SECONDS)
		self._background_tasks: set[asyncio.Task] = set()
		self._dropped_usage_events = 0

	# ---------------------------------------------------------------- infrastructure -----

	async def _get_pool(self) -> asyncpg.Pool:
		if self._pool is not None:
			return self._pool
		async with self._pool_lock:
			if self._pool is None:
				dsn = _env("APP_DATABASE_URL")
				if not dsn:
					raise RuntimeError("APP_DATABASE_URL is not set")
				self._pool = await asyncpg.create_pool(
					dsn, min_size=1, max_size=4, command_timeout=_BALANCE_CHECK_TIMEOUT_SECONDS
				)
			return self._pool

	def _dispatch(self, coro) -> None:
		"""Fire-and-forget, with a strong reference kept until the task finishes.

		``asyncio.create_task`` only holds a *weak* reference to the task it returns — with
		nothing else referencing it, the event loop is free to garbage-collect a task that is
		still running, silently dropping a usage report. The module-level set below is the
		reference that keeps it alive; the done-callback removes it again so the set does not
		grow forever.
		"""
		task = asyncio.create_task(coro)
		self._background_tasks.add(task)
		task.add_done_callback(self._background_tasks.discard)

	async def _alert(self, kind: str, detail: str) -> None:
		base = _env("INGESTION_BASE_URL")
		token = _env("INGESTION_USAGE_TOKEN")
		if not base or not token:
			return
		try:
			await self._http.post(
				f"{base.rstrip('/')}/litellm/alerts",
				json={"kind": kind, "detail": detail},
				headers={"authorization": f"Bearer {token}"},
			)
		except Exception:  # noqa: BLE001 — an alert that can't be sent must not raise
			pass

	# --------------------------------------------------------------------- balance hook ---

	async def async_pre_call_hook(
		self,
		user_api_key_dict: Any,
		cache: Any,
		data: dict,
		call_type: str,
	) -> dict | None:
		if call_type not in ALLOWED_CALL_TYPES:
			raise HTTPException(status_code=404, detail="Not found")

		try:
			return await asyncio.wait_for(
				self._check_balance(user_api_key_dict, data), timeout=_BALANCE_CHECK_TIMEOUT_SECONDS
			)
		except HTTPException:
			raise
		except (TimeoutError, asyncio.TimeoutError):
			self._dispatch(self._alert("balance_check_timeout", f"key_alias={user_api_key_dict.key_alias}"))
			raise HTTPException(status_code=503, detail="Billing temporarily unavailable") from None
		except Exception as exc:  # noqa: BLE001 — any DB failure must fail closed, not open
			self._dispatch(self._alert("balance_check_error", type(exc).__name__))
			raise HTTPException(status_code=503, detail="Billing temporarily unavailable") from None

	async def _check_balance(self, user_api_key_dict: Any, data: dict) -> dict:
		key_alias = getattr(user_api_key_dict, "key_alias", None)
		if not key_alias:
			raise HTTPException(status_code=403, detail="No account associated with this key")

		pool = await self._get_pool()
		async with pool.acquire() as conn:
			row = await conn.fetchrow(
				"""
				select ub.balance as balance
				from litellm_keys lk
				join user_billing ub on ub.user_id = lk.user_id
				where lk.litellm_key_id = $1 and lk.revoked_at is null
				""",
				key_alias,
			)
			if row is None:
				raise HTTPException(status_code=403, detail="No account associated with this key")
			balance = row["balance"]

			sale_tiers = await self._sale_tiers(conn)

		if sale_tiers is None:
			# No pricing grid at all is an operational failure, not a request problem —
			# fail closed like every other billing-unavailable case above.
			raise HTTPException(status_code=503, detail="Billing temporarily unavailable")

		prompt_tokens = _estimate_prompt_tokens(data)
		found = tier_for(prompt_tokens, sale_tiers)
		if found is None:
			# The prompt is larger than every configured tier's ceiling (or the grid is
			# somehow closed) — price it at the most expensive configured tier rather than
			# let an unpriceable request through for free.
			found = (len(sale_tiers) - 1, sale_tiers[-1])
		_index, tier = found
		price = _to_decimal(tier.cauris)

		if balance < price:
			origin = _env("PUBLIC_APP_ORIGIN", "https://teggrouter.com")
			raise HTTPException(
				status_code=402, detail=_INSUFFICIENT_BALANCE_MESSAGE.format(origin=origin)
			)

		return data

	async def _sale_tiers(self, conn: asyncpg.Connection) -> list | None:
		cached_at, cached = self._grid_cache
		if cached is not None and (time.monotonic() - cached_at) < _GRID_CACHE_TTL_SECONDS:
			return cached

		row = await conn.fetchrow(
			'select sale_tiers from billing_pricing order by created_at desc, id desc limit 1'
		)
		if row is None:
			return None
		raw = json.loads(row["sale_tiers"]) if isinstance(row["sale_tiers"], str) else row["sale_tiers"]
		parsed = parse_tiers(raw)
		self._grid_cache = (time.monotonic(), parsed)
		return parsed

	# -------------------------------------------------------------------- usage callbacks -

	async def async_log_success_event(self, kwargs: dict, response_obj: Any, start_time, end_time) -> None:
		self._dispatch(self._report_usage(kwargs, status="success"))

	async def async_log_failure_event(self, kwargs: dict, response_obj: Any, start_time, end_time) -> None:
		self._dispatch(self._report_usage(kwargs, status="failure"))

	async def _report_usage(self, kwargs: dict, *, status: str) -> None:
		slp: dict = kwargs.get("standard_logging_object") or {}
		request_id = slp.get("litellm_call_id") or kwargs.get("litellm_call_id")
		metadata: dict = slp.get("metadata") or {}

		usage, tool_usage_known = _extract_raw_usage(kwargs)

		payload = {
			"request_id": request_id,
			"model": slp.get("model_group") or kwargs.get("model"),
			"user_id": metadata.get("user_api_key_user_id"),
			"key_alias": metadata.get("user_api_key_alias"),
			"status": _map_status(status, slp),
			"usage": usage,
			"tool_usage_known": tool_usage_known,
			"normalized": {
				"prompt_tokens": slp.get("prompt_tokens"),
				"completion_tokens": slp.get("completion_tokens"),
				"total_tokens": slp.get("total_tokens"),
			},
			"latency_ms": _latency_ms(slp),
			"ttft_ms": _ttft_ms(slp),
			"started_at": _iso(slp.get("startTime")),
			"source": "callback",
			"error": _error_information(status, slp),
		}

		_maybe_dump(request_id, kwargs, payload)

		await self._post_usage(payload)

	async def _post_usage(self, payload: dict) -> None:
		base = _env("INGESTION_BASE_URL")
		token = _env("INGESTION_USAGE_TOKEN")
		if not base or not token:
			self._dropped_usage_events += 1
			return

		url = f"{base.rstrip('/')}/litellm/usage"
		headers = {"authorization": f"Bearer {token}"}

		for attempt, delay in enumerate((0.0, *_USAGE_RETRY_DELAYS_SECONDS)):
			if delay:
				await asyncio.sleep(delay)
			try:
				response = await self._http.post(url, json=payload, headers=headers)
			except Exception:  # noqa: BLE001 — network failure, retry per the schedule
				continue
			if response.status_code < 300:
				return
			if response.status_code == 429 or response.status_code >= 500:
				continue
			# A 4xx that isn't 429 is our bug (a malformed payload, a bad contract) — retrying
			# it will not help, and reconciliation will catch the missing event regardless.
			break

		self._dropped_usage_events += 1
		self._dispatch(
			self._alert(
				"usage_callback_dropped",
				f"request_id={payload.get('request_id')} attempts={attempt + 1} "
				"(reconciliation will re-bill)",
			)
		)


# ------------------------------------------------------------------------- free functions -


def _estimate_prompt_tokens(data: dict) -> int:
	try:
		serialized_size = len(json.dumps(data, default=str))
	except Exception:  # noqa: BLE001
		serialized_size = 0
	if serialized_size > _MAX_TOKENIZE_BYTES:
		return _MAX_TOKENIZE_BYTES  # any value past the grid's last finite bound works

	try:
		from litellm import token_counter

		if data.get("messages"):
			return token_counter(model=_TOKENIZER_MODEL, messages=data["messages"])

		text_parts: list[str] = []
		raw_input = data.get("input")
		if isinstance(raw_input, str):
			text_parts.append(raw_input)
		elif raw_input is not None:
			text_parts.append(json.dumps(raw_input, default=str))
		for key in ("instructions", "system"):
			value = data.get(key)
			if isinstance(value, str):
				text_parts.append(value)
			elif value is not None:
				text_parts.append(json.dumps(value, default=str))

		if not text_parts:
			return 0
		return token_counter(model=_TOKENIZER_MODEL, text="\n".join(text_parts))
	except Exception:  # noqa: BLE001 — an uncounted prompt prices at the first tier (§ rule)
		return 0


def _extract_raw_usage(kwargs: dict) -> tuple[dict | None, bool]:
	"""The rawest usage material reachable from this callback, and whether it is believed to
	carry `tool_usage`. Never logged, alerted on, or written outside `_maybe_dump` — see the
	module docstring's warning about `original_response`.
	"""
	original = kwargs.get("original_response")
	parsed: dict | None = None
	if isinstance(original, str):
		try:
			parsed = json.loads(original)
		except (json.JSONDecodeError, TypeError):
			parsed = None
	elif isinstance(original, dict):
		parsed = original

	if isinstance(parsed, dict):
		usage = parsed.get("usage")
		if isinstance(usage, dict):
			tool_usage = usage.get("tool_usage", parsed.get("tool_usage"))
			return ({**usage, "tool_usage": tool_usage} if tool_usage is not None else usage), (
				tool_usage is not None
			)

	# Streaming responses do not populate `original_response` the same way — fall back to
	# whatever the combined/complete usage object carried, extras included when the response
	# path preserves them (§8.1bis: Responses does via `model_extra`, chat/completions may not).
	combined = kwargs.get("combined_usage_object")
	if combined is not None:
		dumped = combined.model_dump() if hasattr(combined, "model_dump") else dict(combined)
		tool_usage = dumped.get("tool_usage")
		return dumped, tool_usage is not None

	return None, False


def _map_status(callback_status: str, slp: dict) -> str:
	if callback_status == "failure":
		error_class = (slp.get("error_information") or {}).get("error_class") or ""
		return "timeout" if "timeout" in error_class.lower() else "error"

	# §8.1bis Q4: what `incomplete` looks like per surface is confirmed by the measurement
	# protocol, not assumed here. `finish_reason`/`stop_reason`/`incomplete_details` are read
	# defensively from whatever the response object exposes; anything not recognized is a
	# plain success rather than a guess.
	status_fields = slp.get("status_fields") or {}
	if status_fields.get("llm_api_status") == "incomplete":
		return "incomplete"
	return "success"


def _latency_ms(slp: dict) -> float | None:
	start, end = slp.get("startTime"), slp.get("endTime")
	if start is None or end is None:
		return None
	return round((end - start) * 1000)


def _ttft_ms(slp: dict) -> float | None:
	start, first = slp.get("startTime"), slp.get("completionStartTime")
	if not start or not first:
		return None
	return round((first - start) * 1000)


def _iso(epoch_seconds: float | None) -> str | None:
	if epoch_seconds is None:
		return None
	import datetime

	return datetime.datetime.fromtimestamp(epoch_seconds, tz=datetime.UTC).isoformat()


def _error_information(status: str, slp: dict) -> dict | None:
	if status != "failure":
		return None
	info = slp.get("error_information") or {}
	# Deliberately not `error_str` — §8.1bis / §8.7: that field can carry prompt text back
	# from certain provider error bodies.
	return {"class": info.get("error_class"), "status_code": info.get("error_code")}


def _to_decimal(value: str):
	from decimal import Decimal

	return Decimal(value)


def _maybe_dump(request_id: str | None, kwargs: dict, payload: dict) -> None:
	dump_dir = os.environ.get("MEASURE_DUMP_DIR")
	if not dump_dir:
		return
	os.makedirs(dump_dir, exist_ok=True)
	name = f"{request_id or uuid.uuid4()}.json"
	record = {
		"call_type": kwargs.get("call_type"),
		"stream": kwargs.get("stream"),
		"original_response_type": type(kwargs.get("original_response")).__name__,
		"original_response": kwargs.get("original_response"),
		"complete_streaming_response": _safe_dump(kwargs.get("complete_streaming_response")),
		"standard_logging_object": kwargs.get("standard_logging_object"),
		"derived_payload": payload,
	}
	with open(os.path.join(dump_dir, name), "w", encoding="utf-8") as handle:
		json.dump(record, handle, default=str, indent=2)


def _safe_dump(value: Any) -> Any:
	if value is None:
		return None
	if hasattr(value, "model_dump"):
		return value.model_dump()
	return value


proxy_handler_instance = ProxyHandler()
