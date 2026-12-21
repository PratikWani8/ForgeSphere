# ForgeSphere Mathematical & Intelligence Calculations

All numerical computations are executed deterministically in the FastAPI Intelligence Service (`ai-service/app/intelligence/` and `ai-service/app/simulation/`). Groq is never used to invent numerical measurements.

## 1. Statistical Anomaly Detection (`anomaly_detection/detector.py`)
- **Simple Moving Average (SMA)**: Mean of the trailing 15 samples per parameter.
- **Sample Standard Deviation ($\sigma$)**: `np.std(values, ddof=1)` floored at 2.5% of baseline magnitude to prevent noise spikes on flat telemetry.
- **Z-Score**: $Z = \frac{x - \mu}{\sigma}$, flagged when $|Z| \ge 2.5$.
- **EWMA**: $S_t = \alpha x_t + (1 - \alpha) S_{t-1}$ with $\alpha = 0.3$.
- **Machine-Specific Thresholds**: Distinct warning and critical upper/lower limits per machine (`CNC-001`, `PRESS-001`, `ROBOT-001`, `CONV-001`, `COMP-001`, `PACK-001`).
- **Alert Grouping & Auto-Resolution**: Repeated anomalous ticks increment `occurrenceCount` on the active anomaly record instead of creating alert spam; normalizing parameters auto-resolve active anomalies.

## 2. Explainable Machine Health Score (`health_scoring/calculator.py`)
- Weighted deduction model (0–100):
  $$\text{Health} = \max\left(0, 100 - (D_{\text{temp}} + D_{\text{vib}} + D_{\text{load/process}} + D_{\text{anomalies}} + D_{\text{age/trend}})\right)$$
- Default weights: Temperature (0.25), Vibration (0.25), Load/Pressure/Accuracy (0.20), Anomaly Frequency (0.15), Operating Age & Trend (0.15).

## 3. Rule-Based Failure Risk Score (`failure_risk/scorer.py`)
- Rule-based index (0–100, `riskType = "rule_based_risk_score"`).
- **Important**: Not a calibrated statistical failure probability (a score of 80 is never labeled an 80% probability).

## 4. Mathematical Remaining Useful Life (`rul_estimation/estimator.py`)
- Fits `scipy.stats.linregress(operating_hours, health_score)`.
- Requires at least `MIN_RUL_SAMPLES = 6` samples and non-zero operating-hour span; otherwise returns `estimatedHours: null` and `dataSufficiency: "insufficient"`.
- Projects hours until maintenance intervention threshold (`health = 45.0`), adjusted by anomaly load factor.

## 5. Production OEE & Google OR-Tools Optimization
- $\text{Availability} = \frac{\text{Operating Time}}{\text{Planned Production Time}}$
- $\text{Performance} = \frac{\text{Ideal Cycle Time} \times \text{Total Count}}{\text{Operating Time}}$
- $\text{Quality} = \frac{\text{Good Count}}{\text{Total Count}}$
- $\text{OEE} = \text{Availability} \times \text{Performance} \times \text{Quality}$ (zero denominators guarded safely).
- **OR-Tools CP-SAT (`optimization/scheduler.py`)**: Disjunctive interval scheduling across active orders minimizing priority-weighted tardiness + makespan subject to bottleneck line cadence and maintenance windows.

## 6. Energy Intelligence & Forecasting (`energy_analysis/analyzer.py`)
- $\text{Energy Per Unit} = \frac{\text{Total Energy Consumed (kWh)}}{\text{Good Units Produced}}$ (returns `null` when zero good units).
- **Forecast**: Holt double exponential smoothing ($\alpha = 0.35$, $\beta = 0.15$) compared against trailing moving average baseline.
