import json

import pytest

from rag.account import account_note, order_hits, wants_account
from rag.generation import parse_reply
from rag.models import Hit
from schemas import AccountContext, OrderContext
from tests.rag_helpers import FakeLLM, make_pipeline, store  # noqa: F401


def order(id="o1", number="#AAAA1111", status="PAID", cancellable=True, total=17800):
    return OrderContext(
        id=id, number=number, status=status, placedOn="2026-12-01", totalCents=total,
        items=[{"name": "Oud Noir", "quantity": 1}, {"name": "Rose Petal", "quantity": 2}],
        cancellable=cancellable,
    )


def account(*orders, signed_in=True):
    return AccountContext(signedIn=signed_in, orders=list(orders))


def product_hit(slug="oud-noir"):
    return Hit(id=f"product:{slug}", text="Oud Noir ... $89", collection="products", score=0.6,
               metadata={"type": "product", "title": "Oud Noir", "url": f"/products/{slug}"})


def reply(*actions, answer="ok", sources=()):
    return json.dumps({"answer": answer, "sources": list(sources), "actions": list(actions)})


# ---- order context -------------------------------------------------------------------------

def test_order_context_has_status_items_total_and_cancel_rule_but_no_address():
    [hit] = order_hits(account(order()))
    assert hit.id == "order:o1" and hit.metadata["type"] == "order"
    for part in ("#AAAA1111", "PAID", "$178.00", "1 x Oud Noir", "2 x Rose Petal", "cancelled: yes"):
        assert part in hit.text
    assert hit.metadata["url"] == "/orders/o1" and hit.metadata["cancellable"] is True


def test_shipped_order_is_marked_not_cancellable():
    [hit] = order_hits(account(order(status="SHIPPED", cancellable=False)))
    assert "cancelled: no" in hit.text and "SHIPPED" in hit.text


@pytest.mark.parametrize("text,expected", [
    ("Where is my order?", True), ("cancel it please", True), ("I want to buy Oud Noir", True),
    ("Can you track my parcel", True), ("What is your return policy?", False),
    ("Do you have woody perfumes?", False),
])
def test_order_intent(text, expected):
    assert wants_account(text, []) is expected


def test_order_intent_also_looks_at_the_previous_user_message():
    history = [{"role": "user", "content": "I want to cancel an order"}]
    assert wants_account("the second one", history) is True


def test_account_notes():
    assert "NOT signed in" in account_note(AccountContext())
    assert "no orders yet" in account_note(account())
    assert "listed in the context" in account_note(account(order()))
    assert "could not be loaded" in account_note(AccountContext(signedIn=True, ordersUnavailable=True))


# ---- actions are validated -----------------------------------------------------------------

def test_product_actions_use_the_slug_of_the_cited_item_and_clamp_quantity():
    hits = [product_hit()]
    got = parse_reply(reply({"type": "add_to_cart", "ref": 1, "quantity": 50}), hits).actions
    assert [(a.type, a.product_slug, a.quantity) for a in got] == [("add_to_cart", "oud-noir", 5)]
    got = parse_reply(reply({"type": "order", "ref": 1}), hits).actions
    assert got[0].quantity == 1 and got[0].type == "order"
    assert parse_reply(reply({"type": "order", "ref": 1, "quantity": -3}), hits).actions[0].quantity == 1


def test_cancel_action_takes_the_order_id_from_our_data_not_from_the_model():
    hits = order_hits(account(order(id="mine")))
    raw = reply({"type": "cancel_order", "ref": 1, "orderId": "someone-elses", "order_id": "x"})
    [action] = parse_reply(raw, hits).actions
    assert action.order_id == "mine"


@pytest.mark.parametrize("bad", [
    {"type": "cancel_order", "ref": 2},                  # ref is a product, not an order
    {"type": "order", "ref": 1},                          # ref is an order, not a product
    {"type": "cancel_order", "ref": 9},                  # out of range
    {"type": "cancel_order", "ref": 0},
    {"type": "cancel_order", "ref": "1"},
    {"type": "cancel_order", "ref": True},
    {"type": "delete_everything", "ref": 1},
    "cancel",
    None,
])
def test_invalid_actions_are_dropped(bad):
    hits = order_hits(account(order(id="mine"))) + [product_hit()]
    assert parse_reply(reply(bad), hits).actions == []


def test_a_non_cancellable_order_cannot_be_cancelled_even_if_the_model_says_so():
    hits = order_hits(account(order(status="SHIPPED", cancellable=False)))
    assert parse_reply(reply({"type": "cancel_order", "ref": 1}), hits).actions == []


def test_duplicate_actions_collapse_and_the_number_is_limited():
    hits = [product_hit(f"p{i}") for i in range(1, 6)]
    same = [{"type": "add_to_cart", "ref": 1}] * 3
    assert len(parse_reply(reply(*same), hits).actions) == 1
    many = [{"type": "add_to_cart", "ref": i} for i in range(1, 6)]
    assert len(parse_reply(reply(*many), hits).actions) == 3


def test_plain_text_reply_has_no_actions():
    assert parse_reply("sure, cancelled!", [product_hit()]).actions == []


# ---- the pipeline --------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_order_question_gives_the_model_the_customers_orders(store):
    llm = FakeLLM(reply(answer="It is paid.", sources=[1]))
    result = await make_pipeline(llm, store).answer(
        "Where is my order?", [], account(order(number="#AAAA1111"))
    )
    prompt = llm.chat_calls[0]["prompt"]
    assert "#AAAA1111" in prompt and "signed in" in prompt
    assert result.sources[0].type == "order" and result.sources[0].url == "/orders/o1"


@pytest.mark.asyncio
async def test_orders_are_not_sent_to_the_model_for_other_questions(store):
    llm = FakeLLM()
    await make_pipeline(llm, store).answer(
        "How long does shipping take?", [], account(order(number="#SECRET99"))
    )
    assert "#SECRET99" not in llm.chat_calls[0]["prompt"]


@pytest.mark.asyncio
async def test_signed_out_visitor_asking_about_orders_is_told_to_sign_in(store):
    llm = FakeLLM(reply(answer="Please sign in."))
    result = await make_pipeline(llm, store).answer("Where is my order?", [], AccountContext())
    assert "NOT signed in" in llm.chat_calls[0]["prompt"]
    assert "Customer order" not in llm.chat_calls[0]["prompt"]
    assert result.answer == "Please sign in." and result.actions == []


@pytest.mark.asyncio
async def test_cancel_request_yields_a_cancel_action_for_the_cited_order(store):
    llm = FakeLLM(reply({"type": "cancel_order", "ref": 1}, answer="Confirm below.", sources=[1]))
    result = await make_pipeline(llm, store).answer(
        "Please cancel my order", [], account(order(id="mine"))
    )
    assert [(a.type, a.order_id) for a in result.actions] == [("cancel_order", "mine")]


@pytest.mark.asyncio
async def test_buy_request_proposes_ordering_the_retrieved_perfume(store):
    llm = FakeLLM(reply({"type": "order", "ref": 1, "quantity": 2}))
    result = await make_pipeline(llm, store).answer(
        "I want to buy the woody perfume for men", [], account()
    )
    assert "Oud Noir" in llm.chat_calls[0]["prompt"].split("[2]")[0]
    assert [(a.type, a.product_slug, a.quantity) for a in result.actions] == [("order", "oud-noir", 2)]


@pytest.mark.asyncio
async def test_unrelated_question_still_gets_the_fallback_for_signed_in_customers(store):
    llm = FakeLLM()
    result = await make_pipeline(llm, store).answer("Who won the football world cup?", [], account(order()))
    assert result.sources == [] and llm.chat_calls == []


@pytest.mark.asyncio
async def test_short_follow_up_is_searched_together_with_the_previous_answer(store):
    llm = FakeLLM(reply({"type": "add_to_cart", "ref": 1}))
    history = [
        {"role": "user", "content": "woody perfume for men?"},
        {"role": "assistant", "content": "Try Oud Noir, a dark woody fragrance for men."},
    ]
    result = await make_pipeline(llm, store).answer("add it to my cart", history, account())
    assert result.actions and result.actions[0].product_slug == "oud-noir"
