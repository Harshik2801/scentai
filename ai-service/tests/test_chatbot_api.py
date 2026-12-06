from fastapi.testclient import TestClient

from main import app
from rag.models import Action, Answer, Source
from services.llm_client import LLMError


class StubPipeline:
    def __init__(self, error=None):
        self.error = error
        self.calls = []

    async def answer(self, query, history, account=None):
        self.calls.append((query, history))
        self.account = account
        if self.error:
            raise self.error
        return Answer(
            "Try Oud Noir.",
            [Source("product:oud-noir", "product", "Oud Noir", "/products/oud-noir")],
            [Action("add_to_cart", product_slug="oud-noir", quantity=2)],
        )

    async def index_all(self):
        if self.error:
            raise self.error
        return {"products": 3, "faqs": 2, "policies": 2}


def use(monkeypatch, pipeline):
    monkeypatch.setattr("main.get_pipeline", lambda: pipeline)


def test_chatbot_returns_answer_and_sources(monkeypatch):
    stub = StubPipeline()
    use(monkeypatch, stub)
    body = {"message": "  Woody for men?  ", "history": [{"role": "user", "content": "hi"}]}
    res = TestClient(app).post("/ai/chatbot", json=body)
    assert res.status_code == 200
    assert res.json() == {
        "answer": "Try Oud Noir.",
        "sources": [{"id": "product:oud-noir", "type": "product", "title": "Oud Noir",
                     "url": "/products/oud-noir"}],
        "actions": [{"type": "add_to_cart", "productSlug": "oud-noir", "orderId": "", "quantity": 2}],
    }
    assert stub.calls == [("Woody for men?", [{"role": "user", "content": "hi"}])]


def test_chatbot_rejects_bad_input(monkeypatch):
    use(monkeypatch, StubPipeline())
    client = TestClient(app)
    assert client.post("/ai/chatbot", json={"message": ""}).status_code == 400
    assert client.post("/ai/chatbot", json={"message": "x" * 501}).status_code == 400
    bad_role = {"message": "hi", "history": [{"role": "system", "content": "x"}]}
    assert client.post("/ai/chatbot", json=bad_role).status_code == 400


def test_chatbot_failure_is_a_502_with_an_error_body(monkeypatch):
    use(monkeypatch, StubPipeline(LLMError("OpenAI request failed: X")))
    res = TestClient(app).post("/ai/chatbot", json={"message": "hi"})
    assert res.status_code == 502 and res.json() == {"error": "OpenAI request failed: X"}


def test_reindex_returns_counts_or_502(monkeypatch):
    use(monkeypatch, StubPipeline())
    res = TestClient(app).post("/ai/chatbot/reindex")
    assert res.json() == {"indexed": {"products": 3, "faqs": 2, "policies": 2}}
    use(monkeypatch, StubPipeline(LLMError("nope")))
    assert TestClient(app).post("/ai/chatbot/reindex").status_code == 502


def test_account_context_reaches_the_pipeline_and_is_validated(monkeypatch):
    stub = StubPipeline()
    use(monkeypatch, stub)
    order = {"id": "o1", "number": "#AB12CD34", "status": "PAID", "placedOn": "2026-12-01",
             "totalCents": 8900, "items": [{"name": "Oud Noir", "quantity": 1}],
             "cancellable": True}
    body = {"message": "where is my order?", "account": {"signedIn": True, "orders": [order]}}
    assert TestClient(app).post("/ai/chatbot", json=body).status_code == 200
    assert stub.account.signedIn and stub.account.orders[0].number == "#AB12CD34"
    bad = {"message": "hi", "account": {"signedIn": True, "orders": [{**order, "status": "WEIRD"}]}}
    assert TestClient(app).post("/ai/chatbot", json=bad).status_code == 400
