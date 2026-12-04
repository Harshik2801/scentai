"""Shared Pydantic models. Every endpoint returns a typed model or ErrorResponse."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class ErrorResponse(BaseModel):
    """Body of every non-2xx response, so the Next.js client parses one shape."""

    error: str


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    openai_connected: bool
    detail: str | None = None


class ProductSpecs(BaseModel):
    """Facts the admin typed in; sent with the product photo."""

    model_config = ConfigDict(populate_by_name=True)

    name: str = Field(default="", max_length=120)
    brand: str = Field(default="", max_length=120)
    category: str = Field(default="", max_length=80)
    gender: str = Field(default="", max_length=40)
    size_ml: int | None = Field(default=None, alias="sizeMl", ge=1, le=5000)
    notes: list[str] = Field(default_factory=list, max_length=20)


class DescriptionResponse(BaseModel):
    title: str
    description: str
    tags: list[str]
    # Product facts read from the photo; the admin's own input is kept when given.
    name: str = ""
    brand: str = ""
    notes: list[str] = Field(default_factory=list)
