from datetime import datetime, timezone
import json
import logging
from typing import Any
from groq import AsyncGroq, APIConnectionError, APIStatusError, RateLimitError
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential

from app.core.config import get_settings
from app.schemas.intelligence import CopilotChatRequest, CopilotChatResponse
from app.tools.registry import (
    COPILOT_TOOL_SCHEMAS,
    execute_backend_tool,
    safe_parse_tool_args,
)

logger = logging.getLogger("forgesphere.groq")

LANGUAGE_INSTRUCTIONS = {
    "en": "Respond in clear, concise industrial operations English.",
    "hi": "Respond in clear Hindi using Devanagari script while keeping machine IDs (e.g., CNC-001) and technical units accurate.",
    "mr": "Respond in clear Marathi using Devanagari script while keeping machine IDs (e.g., CNC-001) and technical units accurate.",
}


def _build_system_prompt(language: str, user_role: str) -> str:
    lang_hint = LANGUAGE_INSTRUCTIONS.get(language, LANGUAGE_INSTRUCTIONS["en"])
    return f"""You are ForgeSphere Factory Copilot, an industrial intelligence assistant for an automotive components manufacturing facility.
User Role: {user_role}.
Language Directive: {lang_hint}

STRICT RELIABILITY & SAFETY RULES:
1. You MUST retrieve real operational data using the provided backend tools before stating any machine status, telemetry reading, health score, failure-risk score, RUL estimate, anomaly, production metric, or energy figure.
2. NEVER invent telemetry values, historical records, or failure probabilities.
3. Explicitly note that telemetry is simulated industrial telemetry when describing live readings.
4. Distinguish clearly between:
   - Observed facts/measurements (from tools)
   - Rule-based calculations / mathematical estimates (e.g. Health Score, Rule-Based Failure-Risk Score, Linear RUL, Holt Energy Forecast) — NEVER present a rule-based risk score of e.g. 72 as a "72% probability of failure".
   - Operational recommendations and assumptions/limitations.
5. If a tool indicates insufficient data (for example, RUL dataSufficiency='insufficient'), state that clearly instead of guessing a number.
6. You have NO physical control over equipment and CANNOT automatically approve recommendations or modify safety thresholds.
7. Structure operational answers concisely using these sections when applicable:
   - **Direct Answer**
   - **Relevant Machine / Stage**
   - **Supporting Measurements**
   - **Explanation**
   - **Recommended Next Action**
   - **Data Timestamp & Assumptions/Limitations**
"""


class GroqCopilotService:
    def __init__(self) -> None:
        self.settings = get_settings()
        self._client: AsyncGroq | None = None
        self._client_config: tuple[str, float] | None = None

    def _create_client(self) -> AsyncGroq:
        settings = get_settings()
        cfg = (settings.groq_api_key, settings.groq_timeout_seconds)
        if self._client is None or self._client_config != cfg:
            self._client = AsyncGroq(
                api_key=settings.groq_api_key,
                timeout=settings.groq_timeout_seconds,
                max_retries=0,  # handled cleanly via tenacity policy below
            )
            self._client_config = cfg
        return self._client

    async def aclose(self) -> None:
        if self._client is not None:
            close_fn = getattr(self._client, "close", None)
            if callable(close_fn):
                res = close_fn()
                if hasattr(res, "__await__"):
                    await res
            self._client = None
            self._client_config = None

    async def chat(self, payload: CopilotChatRequest) -> CopilotChatResponse:
        now_iso = datetime.now(timezone.utc).isoformat()
        settings = get_settings()

        if not settings.groq_api_key or settings.groq_api_key == "your_groq_api_key":
            return CopilotChatResponse(
                reply=(
                    "Groq API key is not configured on the Intelligence Service (`GROQ_API_KEY`). "
                    "Set a valid `GROQ_API_KEY` and `GROQ_MODEL` in `ai-service/.env` and restart the "
                    "intelligence service to enable natural-language Factory Copilot responses. "
                    "All statistical anomaly detection, health scoring, OR-Tools scheduling, and what-if "
                    "calculations continue operating independently."
                ),
                toolCallsExecuted=[],
                modelUsed=settings.groq_model,
                tokenUsage={"promptTokens": 0, "completionTokens": 0, "totalTokens": 0},
                dataTimestamp=now_iso,
                groqConfigured=False,
            )

        client = self._create_client()
        messages: list[dict[str, Any]] = [
            {"role": "system", "content": _build_system_prompt(payload.language, payload.userRole)}
        ]
        # Keep recent bounded conversation history
        for msg in payload.history[-10:]:
            messages.append({"role": msg.role, "content": msg.content})
        messages.append({"role": "user", "content": payload.message})

        tool_calls_executed: list[dict[str, Any]] = []
        total_prompt_tokens = 0
        total_completion_tokens = 0

        @retry(
            retry=retry_if_exception_type((RateLimitError, APIConnectionError)),
            stop=stop_after_attempt(max(1, settings.groq_max_retries + 1)),
            wait=wait_exponential(multiplier=1, min=1, max=8),
            reraise=True,
        )
        async def _call_groq(msgs: list[dict[str, Any]], use_tools: bool = True) -> Any:
            kwargs: dict[str, Any] = {
                "model": settings.groq_model,
                "messages": msgs,
                "temperature": 0.2,
                "max_tokens": 1400,
            }
            if use_tools:
                kwargs["tools"] = COPILOT_TOOL_SCHEMAS
                kwargs["tool_choice"] = "auto"
            return await client.chat.completions.create(**kwargs)

        try:
            # Up to 4 tool-calling rounds
            final_text = ""
            for _ in range(4):
                completion = await _call_groq(messages, use_tools=True)
                usage = getattr(completion, "usage", None)
                if usage:
                    total_prompt_tokens += int(getattr(usage, "prompt_tokens", 0) or 0)
                    total_completion_tokens += int(getattr(usage, "completion_tokens", 0) or 0)

                choice = completion.choices[0].message
                tool_calls = getattr(choice, "tool_calls", None)

                if not tool_calls:
                    final_text = (choice.content or "").strip()
                    break

                # Append assistant tool call request
                messages.append(
                    {
                        "role": "assistant",
                        "content": choice.content or "",
                        "tool_calls": [
                            {
                                "id": tc.id,
                                "type": "function",
                                "function": {
                                    "name": tc.function.name,
                                    "arguments": tc.function.arguments,
                                },
                            }
                            for tc in tool_calls
                        ],
                    }
                )

                for tc in tool_calls:
                    fn_name = tc.function.name
                    fn_args = safe_parse_tool_args(tc.function.arguments)
                    try:
                        tool_result = await execute_backend_tool(
                            tool_name=fn_name,
                            arguments=fn_args,
                            callback_base_url=payload.toolCallbackBaseUrl,
                            factory_id=payload.factoryId,
                            user_id=payload.userId,
                        )
                        tool_calls_executed.append(
                            {
                                "name": fn_name,
                                "arguments": fn_args,
                                "status": "ok",
                            }
                        )
                    except Exception as exc:
                        logger.warning("Copilot tool %s failed: %s", fn_name, exc)
                        tool_result = {"error": f"Failed to execute tool {fn_name}: {str(exc)}"}
                        tool_calls_executed.append(
                            {
                                "name": fn_name,
                                "arguments": fn_args,
                                "status": "error",
                            }
                        )

                    messages.append(
                        {
                            "role": "tool",
                            "tool_call_id": tc.id,
                            "name": fn_name,
                            "content": json.dumps(tool_result, default=str)[:8000],
                        }
                    )

            if not final_text:
                completion = await _call_groq(messages, use_tools=False)
                usage = getattr(completion, "usage", None)
                if usage:
                    total_prompt_tokens += int(getattr(usage, "prompt_tokens", 0) or 0)
                    total_completion_tokens += int(getattr(usage, "completion_tokens", 0) or 0)
                final_text = (completion.choices[0].message.content or "").strip()

            logger.info(
                "Groq Copilot response model=%s tools=%d prompt_tokens=%d completion_tokens=%d",
                settings.groq_model,
                len(tool_calls_executed),
                total_prompt_tokens,
                total_completion_tokens,
            )

            return CopilotChatResponse(
                reply=final_text or "No response generated from Copilot.",
                toolCallsExecuted=tool_calls_executed,
                modelUsed=settings.groq_model,
                tokenUsage={
                    "promptTokens": total_prompt_tokens,
                    "completionTokens": total_completion_tokens,
                    "totalTokens": total_prompt_tokens + total_completion_tokens,
                },
                dataTimestamp=now_iso,
                groqConfigured=True,
            )

        except RateLimitError as exc:
            logger.error("Groq rate limit exceeded: %s", exc)
            return CopilotChatResponse(
                reply="Groq API rate limit reached temporarily. Please retry in a few moments.",
                toolCallsExecuted=tool_calls_executed,
                modelUsed=settings.groq_model,
                tokenUsage={"promptTokens": total_prompt_tokens, "completionTokens": total_completion_tokens, "totalTokens": total_prompt_tokens + total_completion_tokens},
                dataTimestamp=now_iso,
                groqConfigured=True,
            )
        except APIStatusError as exc:
            logger.error("Groq API error status=%s: %s", exc.status_code, exc.message)
            return CopilotChatResponse(
                reply=f"Groq API returned status {exc.status_code}. Check `GROQ_API_KEY` and `GROQ_MODEL` configuration.",
                toolCallsExecuted=tool_calls_executed,
                modelUsed=settings.groq_model,
                tokenUsage={"promptTokens": total_prompt_tokens, "completionTokens": total_completion_tokens, "totalTokens": total_prompt_tokens + total_completion_tokens},
                dataTimestamp=now_iso,
                groqConfigured=False if exc.status_code == 401 else True,
            )
        except Exception as exc:
            logger.error("Unexpected Copilot error: %s", exc)
            return CopilotChatResponse(
                reply=f"Unable to reach Groq Copilot service right now: {str(exc)}",
                toolCallsExecuted=tool_calls_executed,
                modelUsed=settings.groq_model,
                tokenUsage={"promptTokens": total_prompt_tokens, "completionTokens": total_completion_tokens, "totalTokens": total_prompt_tokens + total_completion_tokens},
                dataTimestamp=now_iso,
                groqConfigured=True,
            )
