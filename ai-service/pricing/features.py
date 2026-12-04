"""Feature engineering: turn raw daily history into the inputs of the demand model.

Every "recent" feature (rolling demand, views ratio) is built from days BEFORE the row's
own day (shifted by one), so the same code works for training and for predicting today,
when today's sales and views are not known yet.
"""

from datetime import date

import numpy as np
import pandas as pd

from pricing.data_generator import is_holiday

FEATURE_COLUMNS = [
    "day_of_week",
    "month",
    "is_weekend",
    "is_holiday",
    "rolling_7d_demand",
    "rolling_28d_demand",
    "inventory",
    "competitor_ratio",
    "price_ratio",
    "views_ratio",
    "base_price",
]
TARGET = "units_sold"

# Days of history needed before the first usable row (the 28-day rolling mean).
WARMUP_DAYS = 29

TYPICAL_ELASTICITY = -1.5   # prior: a 10% price rise loses about 15% of sales
ELASTICITY_WEIGHT = 0.5     # how much to trust one product's own (noisy) estimate


def _per_product(history: pd.DataFrame, fn) -> pd.Series:
    return history.groupby("product_id", group_keys=False)[["units_sold", "views"]].apply(fn)


def build_features(history: pd.DataFrame) -> pd.DataFrame:
    """Add the feature columns to a history frame (rows with too little history get NaN)."""
    df = history.sort_values(["product_id", "date"], ignore_index=True).copy()
    day = pd.to_datetime(df["date"])
    df["day_of_week"] = day.dt.dayofweek
    df["month"] = day.dt.month
    df["is_weekend"] = (df["day_of_week"] >= 5).astype(int)
    df["is_holiday"] = [int(is_holiday(d.date())) for d in day]

    grouped = df.groupby("product_id")
    units_prev = grouped["units_sold"].shift(1)
    views_prev = grouped["views"].shift(1)
    df["_u"] = units_prev
    df["_v"] = views_prev
    g2 = df.groupby("product_id")
    df["rolling_7d_demand"] = g2["_u"].transform(lambda s: s.rolling(7, min_periods=7).mean())
    df["rolling_28d_demand"] = g2["_u"].transform(lambda s: s.rolling(28, min_periods=28).mean())
    # Yesterday's views against the average of the 7 days before that.
    views_base = g2["_v"].transform(lambda s: s.shift(1).rolling(7, min_periods=7).mean())
    df["views_ratio"] = (df["_v"] / views_base.replace(0, np.nan)).clip(0, 5)

    df["competitor_ratio"] = df["competitor_price"] / df["price"]
    df["price_ratio"] = df["price"] / df["base_price"]
    return df.drop(columns=["_u", "_v"])


def training_frame(history: pd.DataFrame) -> pd.DataFrame:
    """Rows with a complete feature set, ready for model training."""
    df = build_features(history)
    return df.dropna(subset=FEATURE_COLUMNS + [TARGET]).reset_index(drop=True)


def today_features(
    history: pd.DataFrame,
    today: date,
    *,
    price: float,
    inventory: int,
    views_ratio: float | None = None,
) -> pd.DataFrame:
    """One feature row for `today` (one product), from its history plus the live facts.

    `price` becomes the base price of the row (price_ratio = 1: "if we keep the price").
    `views_ratio` replaces the history-based value when real page views are available.
    """
    last = history.iloc[-1]
    row = {
        "date": pd.Timestamp(today),
        "product_id": last["product_id"],
        "base_price": price,
        "price": price,
        "competitor_price": float(last["competitor_price"]),
        "inventory": int(inventory),
        "views": 0,
        "units_sold": 0,
    }
    frame = pd.concat([history, pd.DataFrame([row])], ignore_index=True)
    features = build_features(frame).iloc[[-1]].copy()
    if views_ratio is not None:
        features["views_ratio"] = float(np.clip(views_ratio, 0, 5))
    # A short or odd history can leave gaps; fall back to neutral values instead of failing.
    features["views_ratio"] = features["views_ratio"].fillna(1.0)
    features["rolling_7d_demand"] = features["rolling_7d_demand"].fillna(history["units_sold"].mean())
    features["rolling_28d_demand"] = features["rolling_28d_demand"].fillna(history["units_sold"].mean())
    return features


def estimate_elasticity(history: pd.DataFrame) -> float:
    """Price elasticity of demand for one product, from its own history.

    A log-log regression: log(units + 0.5) on log(price ratio), controlling for month,
    weekday, holidays, the competitor price level and recent demand. The coefficient on the price
    term is the percent change in demand per percent change in price: about -1.5 means a
    10% price rise loses roughly 15% of sales. One product's history is noisy, so the estimate
    is averaged with a typical value (shrinkage), then kept in [-5, 0]: demand does not rise
    with price, so a positive estimate is noise.
    """
    df = build_features(history).dropna(subset=FEATURE_COLUMNS)
    if len(df) < 60 or df["price_ratio"].nunique() < 2:
        return TYPICAL_ELASTICITY  # not enough price variation to learn from
    columns = [np.ones(len(df)), np.log(df["price_ratio"].to_numpy())]
    # Competitor level against OUR LIST price (not against today's price, which would mix in
    # the very price changes we want to measure).
    columns.append(np.log((df["competitor_ratio"] * df["price_ratio"]).to_numpy()))
    columns.append(df["is_holiday"].to_numpy(dtype=float))
    columns.append(np.log(df["rolling_28d_demand"].to_numpy() + 0.5))
    for m in range(2, 13):
        columns.append((df["month"].to_numpy() == m).astype(float))
    for d in range(1, 7):
        columns.append((df["day_of_week"].to_numpy() == d).astype(float))
    x = np.column_stack(columns)
    y = np.log(df["units_sold"].to_numpy() + 0.5)
    coef, *_ = np.linalg.lstsq(x, y, rcond=None)
    own = max(-5.0, min(0.0, float(coef[1])))
    blended = ELASTICITY_WEIGHT * own + (1 - ELASTICITY_WEIGHT) * TYPICAL_ELASTICITY
    return round(blended, 2)
