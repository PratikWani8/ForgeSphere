import logging
from fastapi import FastAPI
from app.api.routes import router
from app.core.config import get_settings

logging.basicConfig(
    level=logging.INFO,
    format="[%(asctime)s] [%(levelname)s] %(name)s: %(message)s",
)

settings = get_settings()

app = FastAPI(
    title="ForgeSphere Industrial Intelligence Service",
    description=(
        "Training-free statistical anomaly detection, mathematical health/risk/RUL scoring, "
        "OR-Tools production optimization, what-if scenario simulation, and Groq-powered Factory Copilot."
    ),
    version="1.0.0",
)

app.include_router(router)
