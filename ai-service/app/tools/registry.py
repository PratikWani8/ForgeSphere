import json
from typing import Any
from urllib.parse import urlparse
import httpx
from app.core.config import get_settings

ALLOWED_TOOL_NAMES = {
    "get_factory_overview",
    "get_machine_details",
    "get_machine_telemetry",
    "get_machine_health",
    "get_failure_risk",
    "get_rul_estimate",
    "get_active_anomalies",
    "get_production_metrics",
    "get_energy_metrics",
    "get_bottleneck_analysis",
    "get_maintenance_schedule",
    "get_recommendations",
    "run_what_if_scenario",
    "optimize_production_schedule",
    "generate_factory_report",
}

COPILOT_TOOL_SCHEMAS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "get_factory_overview",
            "description": "Retrieve current factory status, machine states summary, active anomalies count, simulation state, and OEE overview.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_machine_details",
            "description": "Get detailed machine configuration, status, operating ranges, thresholds, and maintenance history for a specific machine.",
            "parameters": {
                "type": "object",
                "properties": {
                    "machineId": {"type": "string", "description": "Machine ID such as CNC-001, PRESS-001, ROBOT-001, CONV-001, COMP-001, or PACK-001."}
                },
                "required": ["machineId"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_machine_telemetry",
            "description": "Retrieve latest and recent historical simulated telemetry readings for a machine.",
            "parameters": {
                "type": "object",
                "properties": {
                    "machineId": {"type": "string"},
                    "limit": {"type": "integer", "default": 10},
                },
                "required": ["machineId"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_machine_health",
            "description": "Retrieve current explainable health score, category, contributing factors, and formula breakdown for a machine (or all machines if omitted).",
            "parameters": {
                "type": "object",
                "properties": {
                    "machineId": {"type": "string"}
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_failure_risk",
            "description": "Retrieve rule-based failure-risk score (0-100), contributing factors, and recommended action for a machine or all machines.",
            "parameters": {
                "type": "object",
                "properties": {
                    "machineId": {"type": "string"}
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_rul_estimate",
            "description": "Retrieve mathematical Remaining Useful Life (RUL) estimate, data sufficiency, and assumptions for a machine.",
            "parameters": {
                "type": "object",
                "properties": {
                    "machineId": {"type": "string"}
                },
                "required": ["machineId"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_active_anomalies",
            "description": "Retrieve currently active or recent statistical anomalies across the factory or for a specific machine.",
            "parameters": {
                "type": "object",
                "properties": {
                    "machineId": {"type": "string"},
                    "status": {"type": "string", "enum": ["active", "acknowledged", "resolved", "all"], "default": "active"},
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_production_metrics",
            "description": "Retrieve factory production KPIs including planned vs actual output, OEE breakdown, throughput, rejected units, and order status.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_energy_metrics",
            "description": "Retrieve factory and machine-wise energy consumption, energy per good unit, idle energy waste, peak demand, and mathematical forecast.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_bottleneck_analysis",
            "description": "Identify current production bottlenecks, affected stages, cycle time ratios, and queue build-ups.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_maintenance_schedule",
            "description": "Retrieve pending, scheduled, in-progress, and recent maintenance work orders.",
            "parameters": {
                "type": "object",
                "properties": {
                    "machineId": {"type": "string"}
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_recommendations",
            "description": "Retrieve evidence-backed AI Decision Center recommendations and their statuses.",
            "parameters": {
                "type": "object",
                "properties": {
                    "machineId": {"type": "string"},
                    "status": {"type": "string"},
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "run_what_if_scenario",
            "description": "Run an isolated deterministic what-if simulation without modifying live factory state (e.g., if CNC-001 or PRESS-001 stops or degrades).",
            "parameters": {
                "type": "object",
                "properties": {
                    "scenarioType": {
                        "type": "string",
                        "enum": [
                            "cnc_failure",
                            "hydraulic_press_degradation",
                            "increased_demand",
                            "reduced_demand",
                            "scheduled_maintenance",
                            "energy_price_increase",
                            "conveyor_slowdown",
                            "robotic_assembly_delay",
                            "multiple_machine_failures",
                            "production_bottleneck",
                        ],
                    },
                    "affectedMachineId": {"type": "string"},
                    "durationHours": {"type": "number", "default": 8},
                    "severity": {"type": "number", "default": 0.8},
                },
                "required": ["scenarioType"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "optimize_production_schedule",
            "description": "Run Google OR-Tools CP-SAT optimization on active production orders and current machine capacities.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "generate_factory_report",
            "description": "Compile a live summary report from persisted telemetry, health, production, energy, and maintenance data.",
            "parameters": {
                "type": "object",
                "properties": {
                    "reportType": {
                        "type": "string",
                        "enum": [
                            "factory_performance",
                            "machine_health",
                            "predictive_maintenance",
                            "production",
                            "energy",
                            "anomaly",
                        ],
                        "default": "factory_performance",
                    }
                },
                "required": [],
            },
        },
    },
]


def _validate_callback_url(base_url: str) -> str:
    parsed = urlparse(base_url)
    if parsed.scheme not in ("http", "https") or parsed.hostname not in (
        "localhost",
        "127.0.0.1",
        "backend",
        "forgesphere-backend",
    ):
        raise ValueError(f"Disallowed tool callback host: {parsed.hostname}")
    return base_url.rstrip("/")


_pooled_client: httpx.AsyncClient | None = None


def get_http_client() -> httpx.AsyncClient:
    global _pooled_client
    if _pooled_client is None or _pooled_client.is_closed:
        _pooled_client = httpx.AsyncClient(
            timeout=15.0,
            limits=httpx.Limits(max_keepalive_connections=10, max_connections=30),
        )
    return _pooled_client


async def close_http_client() -> None:
    global _pooled_client
    if _pooled_client is not None and not _pooled_client.is_closed:
        await _pooled_client.aclose()
    _pooled_client = None


async def execute_backend_tool(
    tool_name: str,
    arguments: dict[str, Any],
    callback_base_url: str,
    factory_id: str,
    user_id: str,
) -> dict[str, Any]:
    if tool_name not in ALLOWED_TOOL_NAMES:
        return {"error": f"Tool '{tool_name}' is not permitted."}

    safe_base = _validate_callback_url(callback_base_url)
    settings = get_settings()
    url = f"{safe_base}/{tool_name}"

    client = get_http_client()
    response = await client.post(
        url,
        json={
            "factoryId": factory_id,
            "userId": user_id,
            "arguments": arguments,
        },
        headers={"X-AI-Service-Secret": settings.ai_service_secret},
    )
    response.raise_for_status()
    payload = response.json()
    return payload.get("data", payload)


def safe_parse_tool_args(raw_args: str | None) -> dict[str, Any]:
    if not raw_args:
        return {}
    try:
        parsed = json.loads(raw_args)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}
