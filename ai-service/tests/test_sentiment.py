import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parent.parent))

from config import get_settings  # noqa: E402
from main import app  # noqa: E402
from schemas import ReviewInput  # noqa: E402
from services.llm_client import LLMClient, LLMError, get_llm_client  # noqa: E402
from services.sentiment_analyzer import parse_result, sentiment_from_rating  # noqa: E402
from tests.test_health import SETTINGS, fake_openai  # noqa: E402

REVIEWS = [
    {"id": "cm_one", "rating": 5, "title": "Love it", "body": "Gorgeous rose, lasts all day."},
    {"id": "cm_two", "rating": 1, "title": "Gone fast", "body": "Faded in an hour. Too pricey."},
    {"id": "cm_three", "rating": 3, "title": "Okay", "body": "Pretty, but weak and a bit dear."},
]
REAL_IDS = ["cm_one", "cm_two", "cm_three"]


def theme(label, sentiment):
    return {"theme": label, "sentiment": sentiment}


# The model sees short refs (r1, r2, r3) instead of the real ids and answers with those.
MODEL_REPLY = {
    "summary": "Customers love the rose scent but some find it fades quickly.",
    "reviewAnalyses": [
        {"reviewId": "r1", "sentiment": "positive", "keyPoints": ["lasts all day"],
         "themes": [theme("scent", "positive"), theme("longevity", "positive")]},
        {"reviewId": "r2", "sentiment": "negative", "keyPoints": ["fades fast", "pricey"],
         "themes": [theme("longevity", "negative"), theme("Price", "negative")]},
        {"reviewId": "r3", "sentiment": "neutral", "keyPoints": ["weak"],
         "themes": [theme("longevity", "negative"), theme("price", "negative"),
                    theme("scent", "positive")]},
    ],
}


def as_inputs():
    return [ReviewInput(**r) for r in REVIEWS]


def use_reply(monkeypatch, reply):
    fake = fake_openai(reply if isinstance(reply, str) else json.dumps(reply))
    monkeypatch.setattr("main.get_llm_client", lambda: LLMClient(SETTINGS, fake))
    return fake


def post(reviews=REVIEWS, name="Rose Eternelle"):
    return TestClient(app).post("/ai/sentiment", json={"productName": name, "reviews": reviews})


def with_analyses(analyses):
    return {**MODEL_REPLY, "reviewAnalyses": analyses}


def test_returns_summary_breakdown_issues_and_per_review_analysis(monkeypatch):
    fake = use_reply(monkeypatch, MODEL_REPLY)
    res = post()
    assert res.status_code == 200
    body = res.json()
    assert body["summary"].startswith("Customers love")
    assert body["sentimentBreakdown"] == {"positive": 1, "negative": 1, "mixed": 1}
    assert [a["reviewId"] for a in body["reviewAnalyses"]] == REAL_IDS  # refs mapped back
    assert body["reviewAnalyses"][2]["sentiment"] == "mixed"  # "neutral" is mapped to mixed
    assert body["reviewAnalyses"][1]["keyPoints"] == ["fades fast", "pricey"]
    kwargs = fake.chat.completions.create.call_args.kwargs
    assert kwargs["response_format"] == {"type": "json_object"}
    assert kwargs["model"] == "chat-model"  # the cheap text model, not the vision one
    prompt = kwargs["messages"][-1]["content"]
    assert "Faded in an hour" in prompt
    assert "id=r2 " in prompt and "cm_two" not in prompt  # long real ids stay out of the prompt


def test_answers_given_as_an_object_keyed_by_ref_are_accepted():
    keyed = {a["reviewId"]: {k: v for k, v in a.items() if k != "reviewId"}
             for a in MODEL_REPLY["reviewAnalyses"]}
    result = parse_result(json.dumps(with_analyses(keyed)), as_inputs())
    assert [a.reviewId for a in result.reviewAnalyses] == REAL_IDS
    assert result.reviewAnalyses[1].keyPoints == ["fades fast", "pricey"]  # not the fallback
    assert {i.issue for i in result.issues} == {"longevity", "price", "scent"}


def test_unmatched_answers_are_logged(caplog):
    with caplog.at_level("WARNING", logger="uvicorn.error"):
        parse_result(json.dumps(with_analyses([])), as_inputs())
    assert "no usable answer for 3 of 3" in caplog.text


def test_issue_counts_are_the_number_of_reviews_that_mention_each_theme():
    result = parse_result(json.dumps(MODEL_REPLY), as_inputs())
    issues = {i.issue: i for i in result.issues}
    assert issues["longevity"].count == 3          # all three reviews mention it
    assert issues["price"].count == 2              # "Price" is lowercased and merged
    assert issues["scent"].count == 2
    assert issues["longevity"].sentiment == "negative"  # 2 negative votes against 1 positive
    assert issues["scent"].sentiment == "positive"
    # Counts can add up to more than the number of reviews: one review mentions many themes.
    assert sum(i.count for i in result.issues) == 7 > len(REVIEWS)
    assert all(i.count <= len(REVIEWS) for i in result.issues)
    assert [i.issue for i in result.issues] == ["longevity", "price", "scent"]  # most first


def test_a_tie_between_praise_and_criticism_becomes_mixed():
    analyses = [
        {"reviewId": "r1", "sentiment": "positive", "themes": [theme("price", "positive")]},
        {"reviewId": "r2", "sentiment": "negative", "themes": [theme("price", "negative")]},
    ]
    result = parse_result(json.dumps(with_analyses(analyses)), as_inputs())
    assert [(i.issue, i.sentiment) for i in result.issues] == [("price", "mixed")]


def test_no_reviews_returns_an_empty_state_without_calling_the_model(monkeypatch):
    fake = use_reply(monkeypatch, MODEL_REPLY)
    res = post(reviews=[])
    assert res.status_code == 200
    body = res.json()
    assert body["sentimentBreakdown"] == {"positive": 0, "negative": 0, "mixed": 0}
    assert body["issues"] == [] and body["reviewAnalyses"] == []
    assert body["summary"]
    fake.chat.completions.create.assert_not_called()


def test_breakdown_is_counted_from_reviews_not_trusted_from_the_model():
    reply = {**MODEL_REPLY, "sentimentBreakdown": {"positive": 99, "negative": 0, "mixed": 0},
             "issues": [{"issue": "made up", "count": 50, "sentiment": "positive"}]}
    result = parse_result(json.dumps(reply), as_inputs())
    assert result.sentimentBreakdown.model_dump() == {"positive": 1, "negative": 1, "mixed": 1}
    assert "made up" not in [i.issue for i in result.issues]  # model-made totals are ignored


def test_skipped_reviews_fall_back_to_the_star_rating():
    result = parse_result(json.dumps(with_analyses(MODEL_REPLY["reviewAnalyses"][:1])), as_inputs())
    assert [a.sentiment for a in result.reviewAnalyses] == ["positive", "negative", "mixed"]
    assert result.reviewAnalyses[1].keyPoints == [] and result.reviewAnalyses[1].themes == []


def test_made_up_or_duplicate_refs_are_ignored():
    ghost = {"reviewId": "r9", "sentiment": "positive", "keyPoints": []}
    dup = {"reviewId": "r1", "sentiment": "negative", "keyPoints": []}
    reply = with_analyses(MODEL_REPLY["reviewAnalyses"] + [ghost, dup])
    result = parse_result(json.dumps(reply), as_inputs())
    assert [a.reviewId for a in result.reviewAnalyses] == REAL_IDS
    assert result.reviewAnalyses[0].sentiment == "positive"  # the first answer wins


def test_a_real_id_instead_of_a_ref_is_not_matched_and_the_rating_is_used():
    analyses = [{"reviewId": "cm_one", "sentiment": "negative", "keyPoints": ["x"]}]
    result = parse_result(json.dumps(with_analyses(analyses)), as_inputs())
    assert [a.sentiment for a in result.reviewAnalyses] == ["positive", "negative", "mixed"]
    assert all(a.keyPoints == [] for a in result.reviewAnalyses)


def test_bad_themes_are_dropped_and_each_review_is_capped():
    themes = [theme(f"theme {i}", "negative") for i in range(10)]
    themes += [
        theme("mixed", "mixed"),            # a sentiment word, not a theme
        theme("", "negative"),              # no label
        theme("odd", "angry"),              # unknown sentiment
        {"theme": 5, "sentiment": "negative"},
        "not an object",
    ]
    analyses = [{"reviewId": "r1", "sentiment": "negative", "themes": themes}]
    result = parse_result(json.dumps(with_analyses(analyses)), as_inputs())
    assert len(result.reviewAnalyses[0].themes) == 4
    assert {i.issue for i in result.issues} <= {f"theme {i}" for i in range(10)}


def test_issue_list_is_capped_at_eight():
    analyses = [
        {"reviewId": f"r{n}", "sentiment": "negative",
         "themes": [theme(f"t{n}{k}", "negative") for k in range(4)]}
        for n in (1, 2, 3)
    ]
    result = parse_result(json.dumps(with_analyses(analyses)), as_inputs())
    assert len(result.issues) == 8


@pytest.mark.parametrize("bad", ["not json", "[]", json.dumps({"summary": " "}), json.dumps({})])
def test_unusable_model_output_raises(bad):
    with pytest.raises(LLMError):
        parse_result(bad, as_inputs())


def test_unusable_model_output_returns_502(monkeypatch):
    use_reply(monkeypatch, "this is not json")
    assert post().status_code == 502


def test_invalid_requests_return_400_with_an_error_key():
    client = TestClient(app)
    for payload in (
        {"reviews": []},  # no product name
        {"productName": "X", "reviews": [{"id": "a", "rating": 9, "title": "t", "body": "b"}]},
    ):
        res = client.post("/ai/sentiment", json=payload)
        assert res.status_code == 400 and "error" in res.json()


def test_only_the_first_50_reviews_are_sent(monkeypatch):
    fake = use_reply(monkeypatch, {"summary": "ok", "reviewAnalyses": []})
    many = [{"id": f"cm{i}", "rating": 4, "title": "t", "body": "b"} for i in range(80)]
    res = post(reviews=many)
    assert res.status_code == 200
    assert len(res.json()["reviewAnalyses"]) == 50
    prompt = fake.chat.completions.create.call_args.kwargs["messages"][-1]["content"]
    assert "id=r50 " in prompt and "id=r51 " not in prompt


@pytest.mark.parametrize("rating,expected", [(1, "negative"), (2, "negative"), (3, "mixed"),
                                             (4, "positive"), (5, "positive")])
def test_rating_fallback(rating, expected):
    assert sentiment_from_rating(rating) == expected


# Optional live test: real model, clear-cut reviews. Skipped without a key.
@pytest.mark.asyncio
async def test_live_classifies_reviews_and_counts_themes():
    if not get_settings().openai_api_key:
        pytest.skip("OPENAI_API_KEY not set")
    get_llm_client.cache_clear()
    reviews = [
        {"id": "cmabc123pos", "rating": 5, "title": "Perfect", "body": "Absolutely love it. "
         "Great scent, lasts all day and I get compliments everywhere."},
        {"id": "cmabc123neg", "rating": 1, "title": "Waste of money", "body": "Smells cheap and "
         "disappears in 30 minutes. Way too expensive. Never buying again."},
        {"id": "cmabc123mix", "rating": 3, "title": "Nice but", "body": "Lovely fresh scent, "
         "but it fades after two hours and the price is steep."},
    ]
    res = post(reviews=reviews, name="Test Perfume")
    assert res.status_code == 200
    body = res.json()
    got = {a["reviewId"]: a["sentiment"] for a in body["reviewAnalyses"]}
    assert got == {"cmabc123pos": "positive", "cmabc123neg": "negative", "cmabc123mix": "mixed"}
    assert all(a["keyPoints"] for a in body["reviewAnalyses"])  # ids matched, not rating fallback
    issues = {i["issue"]: i for i in body["issues"]}
    assert issues["price"]["count"] == 2 and issues["price"]["sentiment"] == "negative"
    assert issues["longevity"]["count"] >= 2
    assert all(i["count"] <= 3 for i in body["issues"])
