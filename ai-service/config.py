"""Settings loaded from environment variables (and a local .env file)."""

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

# Load ai-service/.env regardless of the directory uvicorn is started from.
load_dotenv(Path(__file__).parent / ".env")


@dataclass(frozen=True)
class Settings:
    openai_api_key: str
    nextjs_api_url: str
    cors_origins: list[str]
    chat_model: str
    vision_model: str


@lru_cache
def get_settings() -> Settings:
    origins = os.getenv("CORS_ORIGINS", "http://localhost:3000")
    return Settings(
        openai_api_key=os.getenv("OPENAI_API_KEY", "").strip(),
        nextjs_api_url=os.getenv("NEXTJS_API_URL", "http://localhost:3000"),
        cors_origins=[o.strip() for o in origins.split(",") if o.strip()],
        chat_model=os.getenv("OPENAI_CHAT_MODEL", "gpt-4o-mini"),
        vision_model=os.getenv("OPENAI_VISION_MODEL", "gpt-4o"),
    )
