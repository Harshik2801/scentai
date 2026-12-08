"""Shared Pydantic models. Every endpoint returns a typed model or ErrorResponse."""

from datetime import date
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


# ---- Dynamic pricing (Task 8) ----


class PricingFacts(BaseModel):
    """What the shop knows about one perfume right now. Prices are in cents."""

    productId: str = Field(min_length=1, max_length=64)
    name: str = Field(default="", max_length=120)
    costCents: int = Field(ge=0, le=10_000_000)
    priceCents: int = Field(ge=1, le=10_000_000)
    stock: int = Field(ge=0, le=1_000_000)
    # Real page views in the last 24 hours, and the usual views per day (None: not enough data).
    views24h: int = Field(default=0, ge=0)
    viewsBaselinePerDay: float | None = Field(default=None, ge=0)
    asOf: date | None = None  # pretend "today" (tests); default is the real date


class PriceFactor(BaseModel):
    factor: str
    deltaPct: float
    text: str


class PriceSuggestion(BaseModel):
    productId: str
    name: str = ""
    currentPriceCents: int
    suggestedPriceCents: int
    changePct: float
    confidence: float
    forecastUnitsPerDay: float
    baselineUnitsPerDay: float
    demandRatio: float
    elasticity: float
    competitorPriceCents: int
    factors: list[PriceFactor]
    boundsNote: str | None = None
    # Lowest allowed price (cost x 1.4): every sale keeps a profit.
    minPriceCents: int = 0
    # Estimated change in daily revenue and profit if the suggestion is applied (None = no change).
    expectedRevenueChangePct: float | None = None
    expectedProfitChangePct: float | None = None
    # Sales history and competitor prices are simulated: the shop has too few real orders.
    simulatedData: bool = True


class ModelInfoModel(BaseModel):
    trainedAt: str
    products: int
    trainRows: int
    testRows: int
    maeTest: float
    rmseTest: float
    baselineMae: float
    meanUnitsTest: float
    synthetic: bool = True


class PricingBatchRequest(BaseModel):
    products: list[PricingFacts] = Field(default_factory=list, max_length=200)


class PricingBatchResponse(BaseModel):
    suggestions: list[PriceSuggestion]
    model: ModelInfoModel


class PricingOneResponse(BaseModel):
    suggestion: PriceSuggestion
    model: ModelInfoModel


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)


class OrderItemContext(BaseModel):
    name: str = Field(max_length=200)
    quantity: int = Field(ge=1, le=1000)


class OrderContext(BaseModel):
    """One of the SIGNED-IN customer's own orders, read by the web app for this request."""

    id: str = Field(max_length=50)
    number: str = Field(max_length=20)
    status: Literal["PENDING", "PAID", "SHIPPED", "DELIVERED", "CANCELLED"]
    placedOn: str = Field(max_length=20)
    totalCents: int = Field(ge=0)
    items: list[OrderItemContext] = Field(max_length=50)
    # Computed by the web app from its own rules, so the model never decides this.
    cancellable: bool


class AccountContext(BaseModel):
    signedIn: bool = False
    # True when the web app could not load the orders (database trouble).
    ordersUnavailable: bool = False
    orders: list[OrderContext] = Field(default_factory=list, max_length=10)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=500)
    account: AccountContext = Field(default_factory=AccountContext)
    # Earlier turns of this conversation; the service uses only the last few.
    history: list[ChatTurn] = Field(default_factory=list, max_length=20)


class ChatSource(BaseModel):
    id: str
    type: Literal["product", "faq", "policy", "order"]
    title: str
    url: str


class ChatAction(BaseModel):
    type: Literal["add_to_cart", "order", "cancel_order"]
    productSlug: str = ""
    orderId: str = ""
    quantity: int = 1


class ChatResponse(BaseModel):
    answer: str
    sources: list[ChatSource]
    actions: list[ChatAction] = Field(default_factory=list)


class ReindexResponse(BaseModel):
    # Number of chunks now stored, per collection: {"products": 12, "faqs": 8, "policies": 9}.
    indexed: dict[str, int]
