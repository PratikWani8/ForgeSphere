import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from app.api.routes import copilot_service, router
from app.core.config import get_settings
from app.tools.registry import close_http_client

logging.basicConfig(
    level=logging.INFO,
    format="[%(asctime)s] [%(levelname)s] %(name)s: %(message)s",
)

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    await close_http_client()
    await copilot_service.aclose()


app = FastAPI(
    title="ForgeSphere Industrial Intelligence Service",
    description=(
        "Training-free statistical anomaly detection, mathematical health/risk/RUL scoring, "
        "OR-Tools production optimization, what-if scenario simulation, and Groq-powered Factory Copilot."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.include_router(router)
