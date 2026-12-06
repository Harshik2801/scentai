"""The signed-in customer's own orders as extra context for ONE question.

The web app reads the orders for the logged-in user and sends them with the request. They are
never stored in the vector index and are only shown to the model when the question is about
orders, so other customers' data cannot leak and little personal data leaves the shop.
"""
import re

from rag.models import Hit
from schemas import AccountContext, OrderContext

# Words that mark a question about the customer's orders, cancelling or buying.
ORDER_INTENT = re.compile(
    r"\b(orders?|ordered|ordering|purchas\w*|bought|buy|cancel\w*|track\w*|parcel|package|"
    r"delivered|checkout|check out)\b",
    re.IGNORECASE,
)

STATUS_MEANING = {
    "PENDING": "waiting for payment",
    "PAID": "paid and being prepared, not shipped yet",
    "SHIPPED": "shipped and on its way",
    "DELIVERED": "delivered",
    "CANCELLED": "cancelled",
}


def wants_account(query: str, history: list[dict]) -> bool:
    """True when this question (or the customer's previous one) is about orders."""
    last_user = next((m["content"] for m in reversed(history) if m.get("role") == "user"), "")
    return bool(ORDER_INTENT.search(query) or ORDER_INTENT.search(last_user))


def _order_text(o: OrderContext) -> str:
    items = ", ".join(f"{i.quantity} x {i.name}" for i in o.items) or "no items"
    cancel = (
        "yes (it has not shipped)"
        if o.cancellable
        else "no (it has already shipped, been delivered or been cancelled)"
    )
    return (
        f"Customer order {o.number}, placed {o.placedOn}. Status: {o.status} "
        f"({STATUS_MEANING[o.status]}). Total: ${o.totalCents / 100:.2f}. Items: {items}. "
        f"Can be cancelled: {cancel}."
    )


def order_hits(account: AccountContext) -> list[Hit]:
    """One context item per order. Scored 1.0 so they always rank as relevant."""
    return [
        Hit(
            id=f"order:{o.id}",
            text=_order_text(o),
            metadata={
                "type": "order",
                "title": f"Order {o.number}",
                "url": f"/orders/{o.id}",
                "cancellable": o.cancellable,
            },
            collection="account",
            score=1.0,
            final_score=1.0,
        )
        for o in account.orders
    ]


def account_note(account: AccountContext) -> str:
    if not account.signedIn:
        return (
            "The customer is NOT signed in. You cannot see any orders. For questions about "
            "orders, cancelling or buying, tell them to sign in first (page /login)."
        )
    if account.ordersUnavailable:
        return "The customer is signed in, but their orders could not be loaded right now."
    if not account.orders:
        return "The customer is signed in and has no orders yet."
    return "The customer is signed in. Their own orders are listed in the context."
