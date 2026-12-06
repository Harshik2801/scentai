"""ScentAI AI service. Run: uvicorn main:app --reload --port 8000"""

import logging
import secrets

from fastapi import FastAPI, File, Form, Request, Response, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException

from config import get_settings
from schemas import (
    ChatAction,
    ChatRequest,
    ChatResponse,
    ChatSource,
    DescriptionResponse,
    ErrorResponse,
    HealthResponse,
    ModelInfoModel,
    PricingBatchRequest,
    PricingBatchResponse,
    PricingFacts,
    PricingOneResponse,
    ProductSpecs,
    ReindexResponse,
    SentimentRequest,
    SentimentResponse,
)
from pricing.engine import retrain_model, suggest_many
from rag.ingestion import IngestionError
from rag.pipeline import RagPipeline, get_pipeline
from services.description_generator import generate_description
from services.llm_client import LLMClient, LLMError, get_llm_client
from services.sentiment_analyzer import analyze_reviews

log = logging.getLogger("uvicorn.error")

MAX_IMAGE_BYTES = 5 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}

app = FastAPI(title="ScentAI AI Service", version="0.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


if not get_settings().service_api_key:
    log.warning(
        "AI_SERVICE_API_KEY is not set: every /ai/* route is open to any caller. "
        "Set it (and the same value in the web app) before exposing this service."
    )


@app.middleware("http")
async def require_api_key(request: Request, call_next):
    """Only the web app may call /ai/*: it sends the shared secret in X-API-Key.

    Skipped when no key is configured (local development) and for CORS preflight requests.
    The comparison takes the same time whatever the input, so the key cannot be guessed
    from response times.
    """
    key = get_settings().service_api_key
    if key and request.url.path.startswith("/ai/") and request.method != "OPTIONS":
        sent = request.headers.get("x-api-key", "")
        if not secrets.compare_digest(sent.encode(), key.encode()):
            return JSONResponse({"error": "Unauthorized."}, status_code=401)
    return await call_next(request)


# Every error leaves the service as {"error": "..."}, matching ErrorResponse.
@app.exception_handler(StarletteHTTPException)
async def http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
    return JSONResponse({"error": str(exc.detail)}, status_code=exc.status_code)


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
    first = exc.errors()[0] if exc.errors() else {}
    where = ".".join(str(p) for p in first.get("loc", ()) if p != "body")
    return JSONResponse(
        {"error": f"Invalid request: {where or 'body'}: {first.get('msg', 'invalid')}"},
        status_code=400,
    )


@app.get("/ai/health", response_model=HealthResponse)
async def health(response: Response) -> HealthResponse:
    """200 when OpenAI is reachable with the configured key, 503 otherwise."""
    try:
        client: LLMClient = get_llm_client()
        await client.check_connection()
    except LLMError as exc:
        response.status_code = 503
        return HealthResponse(status="degraded", openai_connected=False, detail=str(exc))
    return HealthResponse(status="ok", openai_connected=True)


@app.post(
    "/ai/descriptions",
    response_model=DescriptionResponse,
    responses={400: {"model": ErrorResponse}, 502: {"model": ErrorResponse}},
)
async def descriptions(
    image: UploadFile | None = File(default=None),
    specs: str = Form(...),
) -> DescriptionResponse | JSONResponse:
    """Multipart form: `image` (jpeg/png/webp, max 5 MB) and `specs` (JSON string)."""
    if image is None or not image.filename:
        return JSONResponse({"error": "An image is required."}, status_code=400)
    if image.content_type not in ALLOWED_IMAGE_TYPES:
        return JSONResponse({"error": "Image must be JPEG, PNG or WebP."}, status_code=400)
    data = await image.read(MAX_IMAGE_BYTES + 1)
    if not data:
        return JSONResponse({"error": "The image file is empty."}, status_code=400)
    if len(data) > MAX_IMAGE_BYTES:
        return JSONResponse({"error": "Image is larger than 5 MB."}, status_code=400)

    try:
        parsed = ProductSpecs.model_validate_json(specs)
    except ValidationError as exc:
        msg = exc.errors()[0]["msg"] if exc.errors() else "invalid"
        return JSONResponse({"error": f"Invalid specs: {msg}"}, status_code=400)

    try:
        return await generate_description(
            get_llm_client(), data, image.content_type, parsed
        )
    except LLMError as exc:
        return JSONResponse({"error": str(exc)}, status_code=502)


@app.post(
    "/ai/sentiment",
    response_model=SentimentResponse,
    responses={400: {"model": ErrorResponse}, 502: {"model": ErrorResponse}},
)
async def sentiment(request: SentimentRequest) -> SentimentResponse | JSONResponse:
    """Classify a product's reviews and summarise them. No reviews gives an empty state."""
    try:
        return await analyze_reviews(get_llm_client(), request)
    except LLMError as exc:
        return JSONResponse({"error": str(exc)}, status_code=502)


# ---- Dynamic pricing. These are plain `def` routes: training and forecasting use the CPU,
# so FastAPI runs them in a worker thread instead of blocking the event loop. ----


@app.post("/ai/pricing/suggest", response_model=PricingOneResponse)
def pricing_suggest(facts: PricingFacts) -> PricingOneResponse:
    suggestions, info = suggest_many([facts])
    return PricingOneResponse(suggestion=suggestions[0], model=ModelInfoModel(**info.__dict__))


@app.post("/ai/pricing/suggest-batch", response_model=PricingBatchResponse)
def pricing_suggest_batch(request: PricingBatchRequest) -> PricingBatchResponse:
    suggestions, info = suggest_many(request.products)
    return PricingBatchResponse(suggestions=suggestions, model=ModelInfoModel(**info.__dict__))


@app.post("/ai/pricing/retrain", response_model=ModelInfoModel)
def pricing_retrain(request: PricingBatchRequest) -> ModelInfoModel:
    """Generate fresh synthetic history for these products, train a new model and use it."""
    try:
        return ModelInfoModel(**retrain_model(request.products).__dict__)
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)

# ---- RAG chatbot ----
@app.post(
    "/ai/chatbot",
    response_model=ChatResponse,
    responses={400: {"model": ErrorResponse}, 502: {"model": ErrorResponse}},
)
async def chatbot(request: ChatRequest) -> ChatResponse | JSONResponse:
    """Answer a customer question from the shop's products, FAQs and policies, with sources."""
    history = [turn.model_dump() for turn in request.history]
    try:
        pipeline: RagPipeline = get_pipeline()
        result = await pipeline.answer(request.message.strip(), history, request.account)
    except (LLMError, IngestionError) as exc:
        return JSONResponse({"error": str(exc)}, status_code=502)
    return ChatResponse(
        answer=result.answer,
        sources=[ChatSource(id=s.id, type=s.type, title=s.title, url=s.url) for s in result.sources],
        actions=[
            ChatAction(
                type=a.type, productSlug=a.product_slug, orderId=a.order_id, quantity=a.quantity
            )
            for a in result.actions
        ],
    )


@app.post(
    "/ai/chatbot/reindex",
    response_model=ReindexResponse,
    responses={502: {"model": ErrorResponse}},
)
async def chatbot_reindex() -> ReindexResponse | JSONResponse:
    """Re-read products, FAQs and policies from the web app and rebuild the search index."""
    try:
        return ReindexResponse(indexed=await get_pipeline().index_all())
    except (LLMError, IngestionError) as exc:
        return JSONResponse({"error": str(exc)}, status_code=502)