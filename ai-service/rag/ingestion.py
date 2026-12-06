"""Fetch the data to index from the Next.js app (products, FAQs, policies)."""
from dataclasses import dataclass, field

import httpx


class IngestionError(Exception):
    """The web app could not be reached or returned something unusable."""


@dataclass
class SourceData:
    products: list[dict] = field(default_factory=list)
    faqs: list[dict] = field(default_factory=list)
    policies: list[dict] = field(default_factory=list)


async def _get_json(client: httpx.AsyncClient, url: str) -> dict:
    try:
        response = await client.get(url)
        response.raise_for_status()
        data = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise IngestionError(f"Could not load {url}: {type(exc).__name__}") from exc
    if not isinstance(data, dict):
        raise IngestionError(f"Unexpected response from {url}")
    return data


async def fetch_source_data(
    base_url: str, client: httpx.AsyncClient | None = None
) -> SourceData:
    """GET /api/products and /api/support-content from the Next.js app.

    Pass `client` in tests (with httpx.MockTransport) to avoid real network calls.
    """
    base = base_url.rstrip("/")
    owns_client = client is None
    client = client or httpx.AsyncClient(timeout=20.0)
    try:
        products = await _get_json(client, f"{base}/api/products")
        support = await _get_json(client, f"{base}/api/support-content")
    finally:
        if owns_client:
            await client.aclose()
    return SourceData(
        products=list(products.get("products") or []),
        faqs=list(support.get("faqs") or []),
        policies=list(support.get("policies") or []),
    )
