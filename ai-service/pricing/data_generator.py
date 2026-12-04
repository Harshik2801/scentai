"""Synthetic daily sales history, used to train the demand forecaster.

The shop has almost no real orders, so the history is simulated: seasonal and weekly
curves, holidays, price promotions, a competitor price, stock cycles, a slowly changing
"interest" level that drives both page views and sales, and random noise. Everything is
seeded from the product id, so the same product always gets the same history.
"""

import hashlib
from dataclasses import dataclass
from datetime import date, timedelta

import numpy as np
import pandas as pd

HISTORY_DAYS = 365

COLUMNS = [
    "date",
    "product_id",
    "base_price",
    "price",
    "competitor_price",
    "inventory",
    "views",
    "units_sold",
]

# Demand index per month (1.0 = average): perfume sells more around Valentine's Day, the
# autumn gifting season and Christmas, and less in the summer.
SEASON_BY_MONTH = {
    1: 0.90, 2: 1.15, 3: 0.95, 4: 0.95, 5: 1.10, 6: 0.90,
    7: 0.85, 8: 0.90, 9: 0.95, 10: 1.05, 11: 1.25, 12: 1.40,
}

# Day-of-week index, Monday = 0.
WEEKDAY_INDEX = [0.90, 0.90, 0.95, 1.00, 1.10, 1.20, 1.00]

# (month, day) of gift holidays; a window around each one sells better.
HOLIDAYS = [(2, 14), (5, 12), (11, 27), (12, 24), (12, 31)]
HOLIDAY_WINDOW_DAYS = 3
HOLIDAY_BOOST = 1.35

RESTOCK_LEVEL = 8      # reorder when stock falls to this many units
RESTOCK_QUANTITY = 60  # units that arrive
RESTOCK_LEAD_DAYS = 3  # days between ordering and the delivery arriving


@dataclass(frozen=True)
class ProductProfile:
    """What the simulator needs to know about one perfume."""

    product_id: str
    price: float  # current list price in currency units (dollars)
    cost: float


def seed_for(product_id: str, salt: int = 0) -> int:
    """Stable integer seed from a product id (Python's hash() changes between runs)."""
    digest = hashlib.sha256(f"{product_id}:{salt}".encode()).digest()
    return int.from_bytes(digest[:4], "big")


def is_holiday(day: date) -> bool:
    for month, dom in HOLIDAYS:
        try:
            target = date(day.year, month, dom)
        except ValueError:
            continue
        if abs((day - target).days) <= HOLIDAY_WINDOW_DAYS:
            return True
    return False


def generate_product_history(
    profile: ProductProfile, end: date, days: int = HISTORY_DAYS, salt: int = 0
) -> pd.DataFrame:
    """Daily rows for one perfume, ending on `end` (inclusive)."""
    rng = np.random.default_rng(seed_for(profile.product_id, salt))
    dates = [end - timedelta(days=days - 1 - i) for i in range(days)]

    # Cheaper perfumes sell more. Each product also gets its own popularity.
    price_tier = (150.0 / max(profile.price, 20.0)) ** 0.8
    base_demand = 3.5 * price_tier * rng.uniform(0.6, 1.5)
    elasticity = rng.uniform(0.8, 2.2)  # how strongly demand falls when the price rises
    views_per_sale = rng.uniform(14, 26)

    # Hidden interest level: a slow random walk around 1.0 that moves views and sales together.
    interest = np.empty(days)
    level = 1.0
    for i in range(days):
        level = 1.0 + 0.85 * (level - 1.0) + rng.normal(0, 0.10)
        interest[i] = max(level, 0.35)

    # Price tests and promotions: many short windows from -15% to +10% against the list price.
    # (A real shop changes prices less often; the variety lets the model learn price reaction.)
    promo = np.ones(days)
    for _ in range(rng.integers(14, 22)):
        start = int(rng.integers(0, days - 8))
        length = int(rng.integers(3, 8))
        promo[start : start + length] = rng.choice([0.85, 0.90, 0.95, 1.05, 1.10])

    # Competitor price: a slow random walk around the list price.
    competitor = np.empty(days)
    ratio = rng.uniform(0.92, 1.10)
    for i in range(days):
        ratio = float(np.clip(ratio + rng.normal(0, 0.006), 0.80, 1.25))
        competitor[i] = profile.price * ratio

    inventory = float(rng.integers(30, 80))
    pending: list[tuple[int, int]] = []  # (arrival day index, quantity)
    rows = []
    for i, day in enumerate(dates):
        for arrival, qty in [p for p in pending if p[0] == i]:
            inventory += qty
        pending = [p for p in pending if p[0] > i]

        price = profile.price * promo[i]
        season = SEASON_BY_MONTH[day.month]
        weekday = WEEKDAY_INDEX[day.weekday()]
        holiday = HOLIDAY_BOOST if is_holiday(day) else 1.0
        price_effect = (price / profile.price) ** (-elasticity)
        competitor_effect = (competitor[i] / price) ** 0.6

        expected = (
            base_demand * season * weekday * holiday * interest[i] * price_effect * competitor_effect
        )
        wanted = int(rng.poisson(max(expected, 0.05)))
        sold = int(min(wanted, inventory))
        views = int(rng.poisson(max(expected * views_per_sale, 1.0)))

        rows.append(
            {
                "date": pd.Timestamp(day),
                "product_id": profile.product_id,
                "base_price": profile.price,
                "price": round(price, 2),
                "competitor_price": round(float(competitor[i]), 2),
                "inventory": int(inventory),  # stock at the start of the day
                "views": views,
                "units_sold": sold,
            }
        )
        inventory -= sold
        on_order = sum(q for _, q in pending)
        if inventory + on_order <= RESTOCK_LEVEL:
            pending.append((i + RESTOCK_LEAD_DAYS, RESTOCK_QUANTITY))

    return pd.DataFrame(rows, columns=COLUMNS)


def generate_sales_history(
    profiles: list[ProductProfile], end: date | None = None, days: int = HISTORY_DAYS
) -> pd.DataFrame:
    """12 months of daily rows for every product, sorted by product then date."""
    end = end or date.today()
    if not profiles:
        return pd.DataFrame(columns=COLUMNS)
    frames = [generate_product_history(p, end, days) for p in profiles]
    return pd.concat(frames, ignore_index=True).sort_values(["product_id", "date"], ignore_index=True)
