from hmac import compare_digest
from fastapi import Header, HTTPException, status
from app.core.config import get_settings


async def verify_internal_secret(
    x_ai_service_secret: str | None = Header(default=None, alias="X-AI-Service-Secret"),
) -> None:
    """Authenticate requests coming exclusively from the Express backend gateway."""
    settings = get_settings()
    if not x_ai_service_secret or not compare_digest(
        x_ai_service_secret, settings.ai_service_secret
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized: invalid or missing X-AI-Service-Secret",
        )
