from collections import defaultdict
import numpy as np
from app.schemas.intelligence import (
    EnergyAnalysisRequest,
    EnergyAnalysisResponse,
    EnergyForecastPoint,
    MachineEnergySummary,
)


def _holt_linear_forecast(series: list[float], steps: int, alpha: float = 0.35, beta: float = 0.15) -> list[EnergyForecastPoint]:
    if not series:
        return []
    level = float(series[0])
    trend = float(series[1] - series[0]) if len(series) > 1 else 0.0
    for val in series[1:]:
        prev_level = level
        level = alpha * float(val) + (1.0 - alpha) * (level + trend)
        trend = beta * (level - prev_level) + (1.0 - beta) * trend

    # Dampen extreme trend to prevent runaway extrapolation
    damped_trend = max(-level * 0.05, min(level * 0.05, trend))
    moving_avg = float(np.mean(series[-min(8, len(series)):]))

    points: list[EnergyForecastPoint] = []
    for s in range(1, steps + 1):
        proj = max(0.0, level + s * damped_trend)
        points.append(
            EnergyForecastPoint(
                step=s,
                projectedEnergyKwh=round(proj, 3),
                baselineMovingAvgKwh=round(moving_avg, 3),
            )
        )
    return points


def analyze_energy(payload: EnergyAnalysisRequest) -> EnergyAnalysisResponse:
    records = payload.records
    if not records:
        return EnergyAnalysisResponse(
            totalEnergyKwh=0.0,
            totalIdleEnergyKwh=0.0,
            totalGoodUnits=0.0,
            factoryEnergyPerUnitKwh=None,
            estimatedEnergyCost=0.0,
            peakDemandKw=0.0,
            machineBreakdown=[],
            opportunities=["Insufficient energy records to identify efficiency opportunities."],
            forecast=[],
            forecastAssumptions=["No historical intervals available."],
            forecastLimitations="Mathematical forecasting requires historical EnergyRecord intervals.",
        )

    grouped: dict[str, list] = defaultdict(list)
    total_by_timestamp: dict[str, float] = defaultdict(float)
    for idx, r in enumerate(records):
        grouped[r.machineId].append(r)
        ts_key = r.timestamp or str(idx // max(1, len(grouped)))
        total_by_timestamp[ts_key] += r.energyConsumed

    breakdown: list[MachineEnergySummary] = []
    opportunities: list[str] = []

    total_energy = 0.0
    total_idle = 0.0
    total_good = 0.0
    peak_demand = 0.0

    for machine_id, items in grouped.items():
        m_energy = sum(i.energyConsumed for i in items)
        m_idle = sum(i.idleEnergy for i in items)
        m_good = sum(i.goodCount for i in items)
        powers = [i.powerKw for i in items]
        avg_kw = float(np.mean(powers))
        std_kw = float(np.std(powers)) if len(powers) > 1 else 0.0
        max_kw = float(np.max(powers))
        spike = len(powers) >= 4 and max_kw > avg_kw + max(2.0 * std_kw, avg_kw * 0.25)

        idle_share = (m_idle / m_energy * 100.0) if m_energy > 0 else 0.0
        epu = (m_energy / m_good) if m_good > 0 else None
        inefficient = idle_share >= 28.0 or spike

        total_energy += m_energy
        total_idle += m_idle
        total_good += m_good
        peak_demand = max(peak_demand, max_kw)

        breakdown.append(
            MachineEnergySummary(
                machineId=machine_id,
                totalEnergyKwh=round(m_energy, 3),
                idleEnergyKwh=round(m_idle, 3),
                idleSharePct=round(idle_share, 1),
                goodUnits=round(m_good, 1),
                energyPerUnitKwh=round(epu, 4) if epu is not None else None,
                averagePowerKw=round(avg_kw, 2),
                peakPowerKw=round(max_kw, 2),
                spikeDetected=spike,
                inefficiencyFlag=inefficient,
            )
        )

        if idle_share >= 28.0:
            opportunities.append(
                f"Reduce idle operation on {machine_id}: {idle_share:.1f}% of consumed energy ({m_idle:.2f} kWh) occurred without production output."
            )
        if spike:
            opportunities.append(
                f"Investigate power spike on {machine_id}: peak {max_kw:.2f} kW exceeded mean {avg_kw:.2f} kW by >2σ."
            )

    breakdown.sort(key=lambda m: m.totalEnergyKwh, reverse=True)
    factory_epu = round(total_energy / total_good, 4) if total_good > 0 else None
    cost = round(total_energy * payload.electricityRatePerKwh, 2)

    if breakdown and not opportunities:
        top = breakdown[0]
        opportunities.append(
            f"{top.machineId} accounts for the highest share ({top.totalEnergyKwh:.2f} kWh); monitor peak load scheduling."
        )

    # Aggregate interval series for mathematical forecasting
    interval_series = list(total_by_timestamp.values())
    if len(interval_series) < 3:
        interval_series = [sum(i.energyConsumed for i in records) / max(1, len(records))] * 3

    forecast = _holt_linear_forecast(interval_series, payload.forecastHorizonSteps)

    return EnergyAnalysisResponse(
        totalEnergyKwh=round(total_energy, 3),
        totalIdleEnergyKwh=round(total_idle, 3),
        totalGoodUnits=round(total_good, 1),
        factoryEnergyPerUnitKwh=factory_epu,
        estimatedEnergyCost=cost,
        peakDemandKw=round(peak_demand, 2),
        machineBreakdown=breakdown,
        opportunities=opportunities,
        forecast=forecast,
        forecastAssumptions=[
            "Forecast computed using Holt's double exponential smoothing (alpha=0.35, beta=0.15) and rolling moving average.",
            f"Electricity tariff applied: ${payload.electricityRatePerKwh:.3f}/kWh.",
            "Assumes planned shift cadence and active machine lineup remain constant across forecast horizon.",
        ],
        forecastLimitations=(
            "Mathematical trend projection only (non-ML). Sudden machine failures, order cancellations, "
            "or utility demand-response events are not reflected automatically."
        ),
    )
