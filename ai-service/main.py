"""ScentAI AI service. Run: uvicorn main:app --reload --port 8000"""

from fastapi import FastAPI, File, Form, Request, Response, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException

from config import get_settings
from schemas import (
    DescriptionResponse,
    ErrorResponse,
    HealthResponse,
    ModelInfoModel,
    PricingBatchRequest,
    PricingBatchResponse,
    PricingFacts,
    PricingOneResponse,
    ProductSpecs,
    SentimentRequest,
    SentimentResponse,
)
from pricing.engine import retrain_model, suggest_many
from services.description_generator import generate_description
from services.llm_client import LLMClient, LLMError, get_llm_client
from services.sentiment_analyzer import analyze_reviews

MAX_IMAGE_BYTES = 5 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}

app = FastAPI(title="ScentAI AI Service", version="0.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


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
