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
    # Shared secret the web app sends in the X-API-Key header. Empty = no authentication
    # (local development only: set it before the service is reachable from anywhere else).
    service_api_key: str = ""
    # RAG chatbot (Task 9).
    embedding_model: str = "text-embedding-3-small"
    chroma_dir: str = ""
    # Below this cosine similarity a chunk does not count as relevant to the question.
    rag_min_similarity: float = 0.3


@lru_cache
def get_settings() -> Settings:
    origins = os.getenv("CORS_ORIGINS", "http://localhost:3000")
    return Settings(
        openai_api_key=os.getenv("OPENAI_API_KEY", "").strip(),
        nextjs_api_url=os.getenv("NEXTJS_API_URL", "http://localhost:3000"),
        cors_origins=[o.strip() for o in origins.split(",") if o.strip()],
        chat_model=os.getenv("OPENAI_CHAT_MODEL", "gpt-4o-mini"),
        vision_model=os.getenv("OPENAI_VISION_MODEL", "gpt-4o"),
        service_api_key=os.getenv("AI_SERVICE_API_KEY", "").strip(),
        embedding_model=os.getenv("OPENAI_EMBEDDING_MODEL", "text-embedding-3-small"),
        chroma_dir=os.getenv("CHROMA_DIR", str(Path(__file__).parent / "data" / "chroma")),
        rag_min_similarity=float(os.getenv("RAG_MIN_SIMILARITY", "0.3")),
    )
