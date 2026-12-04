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


Sentiment = Literal["positive", "negative", "mixed"]


class ReviewInput(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    rating: int = Field(ge=1, le=5)
    title: str = Field(default="", max_length=200)
    body: str = Field(default="", max_length=2000)


class SentimentRequest(BaseModel):
    productName: str = Field(min_length=1, max_length=120)
    reviews: list[ReviewInput] = Field(default_factory=list, max_length=200)


class SentimentBreakdown(BaseModel):
    positive: int
    negative: int
    mixed: int


class ReviewIssue(BaseModel):
    issue: str
    count: int
    sentiment: Sentiment


class ReviewTheme(BaseModel):
    theme: str
    sentiment: Sentiment


class ReviewAnalysis(BaseModel):
    reviewId: str
    sentiment: Sentiment
    keyPoints: list[str] = Field(default_factory=list)
    # Topics this review mentions; the issue counts are computed from these.
    themes: list[ReviewTheme] = Field(default_factory=list)


class SentimentResponse(BaseModel):
    summary: str
    sentimentBreakdown: SentimentBreakdown
    issues: list[ReviewIssue]
    reviewAnalyses: list[ReviewAnalysis]
