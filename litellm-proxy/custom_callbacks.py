"""The two hooks §8.1 promises: a balance check before routing, and a usage report after.

Everything here was checked against the pinned image's own source
(``ghcr.io/berriai/litellm:v1.102.0``, extracted and read, not assumed) for the handful of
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

§8.1bis Q2/Q4/Q5, measured against the funded real provider (Étape 5bis, second pass — see
``_parse_original_response``/``_map_status``): ``tool_usage`` (incl. ``web_search.num_requests``)
survives on a non-streaming Responses-shaped body only, which is what both ``/v1/responses``
*and* ``/v1/messages`` get back under this proxy's ``openai/<slug>`` routing — never on
``/v1/chat/completions`` (Chat Completions-shaped, no such field; the provider also flatly
refuses a ``web_search`` tool there, 400). ``incomplete`` is real and per-surface-shape
(``status == "incomplete"``, ``finish_reason == "length"``, ``stop_reason == "max_tokens"``),
never visible through ``status_fields.llm_api_status`` (always ``"success"``ing on this image,
confirmed against a forced truncation on all three surfaces). Both are unrecoverable on a
*streaming* call — ``original_response`` measured live as an un-awaited coroutine
(``/v1/chat/completions``) or ``None`` (``/v1/responses``, even mid-tool-call); this does not
break billing (``standard_logging_object.total_tokens`` is still correct on a stream, and
that is what pricing keys on) but it does mean a truncated streamed
``/v1/chat/completions`` response is indistinguishable from a plain success at this layer —
a known, not-yet-closed gap, not a guess passed off as settled. This file forwards the
rawest usage material it can reach (``original_response``, the normalized totals, and the
standard logging payload's own fields) and lets the ingestion service — which owns the
pricing grid and can be redeployed without rebuilding this image — decide what to trust.
Keeping that decision out of Python is also why this file has no dependency on
``packages/shared``: two implementations of the pricing *function* are kept in sync by
``tiers.py`` + ``test_tiers.py``; a policy decision about which usage field to believe is
not duplicated at all.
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
# nginx allowlist (deployments/nginx.conf) that never reaches this container's other routes
# in production (§12).
# `text_completion` is excluded on purpose: no guide in §7.1 uses it, and allowing it would
# bill through a path this platform never measured.
#
# ⚠️ Two live LiteLLM routes bypass this set entirely, because they never invoke
# `async_pre_call_hook` at all: `POST /v1/responses/input_tokens` and
# `POST /v1/messages/count_tokens` call `proxy_server.token_counter(call_endpoint=True)`
# directly, which for an `openai/<slug>` deployment issues a real upstream POST to
# PROVIDER_API_BASE with PROVIDER_API_KEY — no balance check, no usage event, no trace.
# Nothing here can gate them. `deployments/nginx.conf` keeps them closed and is the only
# thing that can; it must keep doing so.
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
# Separate from the balance budget above, and deliberately far larger. `asyncpg.create_pool`
# connects eagerly with `min_size=1`, measured at 51-82ms against a warm idle local Postgres —
# a fifth to a third of the whole 250ms budget before a single query runs. On a VPS where
# postgres-app has just finished WAL recovery and three services connect at once, that budget
# is gone, and a database that is merely slow to start reads as a hard failure. This matters
# because `docker compose restart` does not honour `depends_on: service_healthy` at all and a
# reboot ignores it too, so retrying here is the only thing covering those two cases.
_POOL_CONNECT_TIMEOUT_SECONDS = 5.0
_POOL_CONNECT_RETRY_DELAYS_SECONDS = (0.25, 0.5, 1.0, 2.0)
# One alert per kind per window. `_alert` posts to ingestion, which forwards each one to
# Telegram synchronously with no dedupe — without this, a postgres-app outage sends one
# message per inference request.
_ALERT_THROTTLE_SECONDS = 60.0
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
	# This directory fills with unredacted prompts and responses for every request, which is
	# the one thing §8.7 promises never happens. A warning printed at import is a line to
	# scroll past during the exact incident that would tempt someone to set this, so it is a
	# hard stop instead: a measurement session (§2.5) opts in explicitly with MEASURE_SESSION=1
	# on the command line, and no production environment can acquire that by accident.
	if _env("MEASURE_SESSION") != "1":
		raise RuntimeError(
			"MEASURE_DUMP_DIR is set without MEASURE_SESSION=1. This writes every request's "
			"raw provider payload — prompts and completions — to disk, and must never happen "
			"in an image serving real traffic. Set MEASURE_SESSION=1 deliberately, against "
			"docker-compose.dev.yml, or unset MEASURE_DUMP_DIR."
		)
	print(  # noqa: T201 — intentional; this must show up even if logging is misconfigured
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
		# kind -> (last sent at, suppressed since). See _ALERT_THROTTLE_SECONDS.
		self._alert_state: dict[str, tuple[float, int]] = {}

	# ---------------------------------------------------------------- infrastructure -----

	async def _get_pool(self) -> asyncpg.Pool:
		"""Acquire (once) the pool against the app database, retrying a cold dependency.

		`self._pool` is only assigned on success, so a failed attempt leaves it `None` and the
		next request tries again rather than poisoning the process. The retry loop is what
		covers the two cases `depends_on` cannot: `docker compose restart` does not re-evaluate
		`condition: service_healthy`, and a VPS reboot starts every `unless-stopped` container
		in parallel, ignoring dependency order entirely.
		"""
		if self._pool is not None:
			return self._pool
		async with self._pool_lock:
			if self._pool is not None:
				return self._pool
			dsn = _env("APP_DATABASE_URL")
			if not dsn:
				raise RuntimeError("APP_DATABASE_URL is not set")

			last_error: Exception | None = None
			for attempt, delay in enumerate((*_POOL_CONNECT_RETRY_DELAYS_SECONDS, None)):
				try:
					self._pool = await asyncio.wait_for(
						asyncpg.create_pool(
							dsn,
							min_size=1,
							max_size=4,
							command_timeout=_BALANCE_CHECK_TIMEOUT_SECONDS,
						),
						timeout=_POOL_CONNECT_TIMEOUT_SECONDS,
					)
					if attempt:
						await self._alert(
							"balance_db_reconnected", f"connected after {attempt} retries"
						)
					return self._pool
				except Exception as exc:  # noqa: BLE001 — retried below, re-raised if terminal
					last_error = exc
					if delay is None:
						break
					await asyncio.sleep(delay)

			raise last_error if last_error else RuntimeError("could not create app db pool")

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

		# One per kind per window, carrying a count of what it stands for. The receiving end
		# (apps/ingestion/src/routes/litellm-alerts.ts) forwards every alert to Telegram
		# synchronously and does not dedupe, so an outage that fails one alert per inference
		# request would be a flood rather than a signal — and the flood is worst exactly when
		# someone needs to read the first message.
		now = time.monotonic()
		last_sent, suppressed = self._alert_state.get(kind, (0.0, 0))
		if now - last_sent < _ALERT_THROTTLE_SECONDS:
			self._alert_state[kind] = (last_sent, suppressed + 1)
			return
		self._alert_state[kind] = (now, 0)
		if suppressed:
			detail = f"{detail} (+{suppressed} suppressed in the last {int(_ALERT_THROTTLE_SECONDS)}s)"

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
			# The pool is acquired OUTSIDE the budget below — it has its own, far larger one.
			# Creating it connects eagerly, which costs 20-30x a warm query even against an
			# idle database, so leaving it inside made "postgres-app is still starting" look
			# identical to "the balance query is too slow" and 503'd a healthy deployment.
			pool = await self._get_pool()
			return await asyncio.wait_for(
				self._check_balance(pool, user_api_key_dict, data),
				timeout=_BALANCE_CHECK_TIMEOUT_SECONDS,
			)
		except HTTPException:
			raise
		except (TimeoutError, asyncio.TimeoutError):
			self._dispatch(self._alert("balance_check_timeout", f"key_alias={user_api_key_dict.key_alias}"))
			raise HTTPException(status_code=503, detail="Billing temporarily unavailable") from None
		except Exception as exc:  # noqa: BLE001 — any DB failure must fail closed, not open
			self._dispatch(self._alert("balance_check_error", type(exc).__name__))
			raise HTTPException(status_code=503, detail="Billing temporarily unavailable") from None

	async def _check_balance(self, pool: asyncpg.Pool, user_api_key_dict: Any, data: dict) -> dict:
		key_alias = getattr(user_api_key_dict, "key_alias", None)
		if not key_alias:
			raise HTTPException(status_code=403, detail="No account associated with this key")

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

	# ------------------------------------------------------------------ response headers --

	async def async_post_call_response_headers_hook(
		self,
		data: dict,
		user_api_key_dict: Any,
		response: Any,
		request_headers: dict | None = None,
		litellm_call_info: dict | None = None,
	) -> dict:
		"""Blank the response headers that would hand a customer the provider's identity.

		LiteLLM stamps `x-litellm-model-api-base` — the deployment's `api_base`, i.e.
		PROVIDER_API_BASE — onto every successful completion, and re-emits every one of the
		upstream's own response headers prefixed `llm_provider-`. Both reach the caller.
		§8.1ter keeps that value out of the repo, out of config.yaml and out of every log
		line; publishing it in a response header undoes all of that.

		`deployments/nginx.conf` strips these names outright, which is the real fix — this
		hook can only overwrite a value, never remove the header (the proxy merges the result
		with `.update()`). It is here for the half nginx cannot cover: the `llm_provider-*`
		family is unbounded, so a vendor-specific name nobody enumerated would sail through,
		and reading `_hidden_params` catches whatever the vendor actually sent. It also still
		holds if a request ever reaches :4000 without passing through nginx at all.
		"""
		hidden = getattr(response, "_hidden_params", None)
		if not isinstance(hidden, dict) and isinstance(response, dict):
			hidden = response.get("_hidden_params")

		blanked: dict[str, str] = {"x-litellm-model-api-base": ""}
		if isinstance(hidden, dict):
			for key in hidden.get("additional_headers") or {}:
				if str(key).startswith("llm_provider-"):
					blanked[str(key)] = ""

		return blanked

	# -------------------------------------------------------------------- usage callbacks -

	async def async_log_success_event(self, kwargs: dict, response_obj: Any, start_time, end_time) -> None:
		self._dispatch(self._report_usage(kwargs, status="success"))

	async def async_log_failure_event(self, kwargs: dict, response_obj: Any, start_time, end_time) -> None:
		self._dispatch(self._report_usage(kwargs, status="failure"))

	async def _report_usage(self, kwargs: dict, *, status: str) -> None:
		slp: dict = kwargs.get("standard_logging_object") or {}
		request_id = slp.get("litellm_call_id") or kwargs.get("litellm_call_id")
		metadata: dict = slp.get("metadata") or {}

		parsed_response = _parse_original_response(kwargs)
		usage, tool_usage_known = _extract_raw_usage(kwargs, parsed_response)

		payload = {
			"request_id": request_id,
			# The upstream's own id (`resp_…`/`chatcmpl_…`/`msg_…`) — the same value the
			# reconciliation cron finds in `LiteLLM_SpendLogs.request_id` (§3.6, §8.4:
			# measured to hold the response id, never `litellm_call_id`). Kept for tracing
			# only; `request_id` above is what dedupe and billing key on.
			"response_id": parsed_response.get("id") if isinstance(parsed_response, dict) else None,
			"model": slp.get("model_group") or kwargs.get("model"),
			"user_id": metadata.get("user_api_key_user_id"),
			"key_alias": metadata.get("user_api_key_alias"),
			"status": _map_status(status, slp, parsed_response),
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


def _parse_original_response(kwargs: dict) -> dict | None:
	"""``kwargs["original_response"]`` on a *non-streaming* call: the raw upstream body,
	parsed. Measured (Étape 5bis, second pass): its shape tracks which upstream API LiteLLM
	actually called, not which client-facing surface received the request — under the
	`openai/<slug>` routing this proxy uses, both `/v1/responses` and `/v1/messages` reach the
	upstream's Responses API and get the *same* Responses-shaped body back here (a `status`
	key), while `/v1/chat/completions` gets a Chat Completions-shaped body (a `choices` key).
	A model served natively (`anthropic/<slug>`, not in the catalogue today) would show up
	here as Anthropic-shaped (a `stop_reason` key, no `status`/`choices`).

	On a *streaming* call this is unusable: measured live as an un-awaited coroutine on
	`/v1/chat/completions` and as `None` on `/v1/responses` (even one invoking a tool) — never
	a string or a dict. Both cases fall through to `None` here, same as an unparseable string.
	"""
	original = kwargs.get("original_response")
	if isinstance(original, str):
		try:
			return json.loads(original)
		except (json.JSONDecodeError, TypeError):
			return None
	if isinstance(original, dict):
		return original
	return None


def _extract_raw_usage(kwargs: dict, parsed_response: dict | None) -> tuple[dict | None, bool]:
	"""The rawest usage material reachable from this callback, and whether it is believed to
	carry `tool_usage`. Never logged, alerted on, or written outside `_maybe_dump` — see the
	module docstring's warning about `original_response`.
	"""
	if isinstance(parsed_response, dict):
		usage = parsed_response.get("usage")
		if isinstance(usage, dict):
			# Measured: on a Responses-shaped body, `tool_usage` (incl. `web_search.num_requests`,
			# §8.1bis Q5) sits at the top level, a sibling of `usage`, never inside it — the
			# `usage.get(..., parsed_response.get(...))` fallback is what actually finds it.
			tool_usage = usage.get("tool_usage", parsed_response.get("tool_usage"))
			return ({**usage, "tool_usage": tool_usage} if tool_usage is not None else usage), (
				tool_usage is not None
			)

	# Streaming: measured to have no working fallback in this image (`combined_usage_object`
	# is never populated — the field this used to fall back to was deleted here after
	# confirming that live, per the README's own instruction to delete an untested fallback
	# rather than ship a guess). `standard_logging_object.total_tokens` (used by `_report_usage`
	# via `normalized`) is the only reliably populated total-tokens signal on a stream, and it
	# is what billing actually keys on — this return only affects `tool_usage_known`, which
	# ends up `False` for every streaming request, tool-using or not.
	return None, False


def _map_status(callback_status: str, slp: dict, parsed_response: dict | None) -> str:
	if callback_status == "failure":
		error_class = (slp.get("error_information") or {}).get("error_class") or ""
		return "timeout" if "timeout" in error_class.lower() else "error"

	# §8.1bis Q4, measured (Étape 5bis, second pass): `status_fields.llm_api_status` is
	# *always* `"success"` for a call that reached the upstream at all — it never reflects a
	# provider-side truncation on any of the three surfaces, forcing/observing `incomplete` on
	# each one live. The real signal is on `original_response` itself, keyed by its shape (see
	# `_parse_original_response`):
	if isinstance(parsed_response, dict):
		if "status" in parsed_response:  # Responses-shaped (serves /v1/responses AND /v1/messages here)
			if parsed_response.get("status") == "incomplete":
				return "incomplete"
		elif "choices" in parsed_response:  # Chat Completions-shaped (/v1/chat/completions)
			choices = parsed_response.get("choices") or []
			if choices and choices[0].get("finish_reason") == "length":
				return "incomplete"
		elif parsed_response.get("stop_reason") == "max_tokens":  # native Anthropic-shaped
			return "incomplete"

	# Streaming: `original_response` is unusable (see `_parse_original_response`), so
	# `parsed_response` is `None` and this always falls through to `"success"`. Measured live on
	# `/v1/chat/completions` (max_tokens forced a real truncation): `original_response` was a
	# coroutine, `complete_streaming_response` was `None`, and even
	# `standard_logging_object["response"]["choices"][0]["finish_reason"]` read back `"stop"`
	# rather than the wire's actual `"length"` — the redaction pass that scrubs `response` for
	# `turn_off_message_logging` overwrites it along the way, so it is not a usable signal
	# either. This does not create a billing error — §8.1bis debits `incomplete` at the same
	# price as `success` — but it does mean a truncated *streamed* `/v1/chat/completions`
	# response currently shows as a plain success in usage history, silently losing the
	# distinct "cut short" trace §8.1bis otherwise promises. Tracked as a known gap, not fixed
	# here: closing it needs the ingestion service (or this hook) to inspect the SSE stream
	# itself, which is Phase 3 scope.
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
