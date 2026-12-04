"""ScentAI AI service. Run: uvicorn main:app --reload --port 8000"""

from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware

from config import get_settings
from schemas import HealthResponse
from services.llm_client import LLMClient, LLMError, get_llm_client

app = FastAPI(title="ScentAI AI Service", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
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
