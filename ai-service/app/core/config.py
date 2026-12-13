from functools import lru_cache
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    port: int = Field(default=8000, alias="PORT")
    environment: str = Field(default="development", alias="ENVIRONMENT")
    ai_service_secret: str = Field(min_length=8, alias="AI_SERVICE_SECRET")

    groq_api_key: str = Field(default="", alias="GROQ_API_KEY")
    groq_model: str = Field(default="llama-3.3-70b-versatile", alias="GROQ_MODEL")
    groq_timeout_seconds: float = Field(default=30.0, alias="GROQ_TIMEOUT_SECONDS")
    groq_max_retries: int = Field(default=2, alias="GROQ_MAX_RETRIES")

    # Minimum historical records required before producing mathematical RUL estimates
    min_rul_samples: int = 6


@lru_cache
def get_settings() -> Settings:
    return Settings()
