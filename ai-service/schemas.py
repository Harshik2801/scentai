"""Shared Pydantic models. Every endpoint returns a typed model or ErrorResponse."""

from typing import Literal

from pydantic import BaseModel


class ErrorResponse(BaseModel):
    """Body of every non-2xx response, so the Next.js client parses one shape."""

    error: str


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    openai_connected: bool
    detail: str | None = None
