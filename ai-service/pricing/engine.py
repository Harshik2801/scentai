"""Pricing engine: model forecast + business rules = a price suggestion with reasoning."""

from datetime import date
from functools import lru_cache

import pandas as pd

from pricing.data_generator import (
    HISTORY_DAYS,
    ProductProfile,
    generate_product_history,
    generate_sales_history,
    is_holiday,
)
from pricing.features import estimate_elasticity, today_features
from pricing.forecasting import ModelInfo, TrainedModel, get_model, retrain
from pricing.rules_engine import RuleInputs, decide
from schemas import PriceFactor, PriceSuggestion, PricingFacts

# The model is trained when the first suggestion is asked for, on these many sample
# perfumes if the request has none (it normally lists the shop's real products).
MIN_BASELINE_VIEWS = 5.0   # fewer views than this per day: not enough to call it a trend


def _profile(facts: PricingFacts) -> ProductProfile:
    return ProductProfile(facts.productId, facts.priceCents / 100, facts.costCents / 100)


@lru_cache(maxsize=512)
def _history(product_id: str, price: float, cost: float, end: date) -> pd.DataFrame:
    return generate_product_history(ProductProfile(product_id, price, cost), end, HISTORY_DAYS)


def history_for(facts: PricingFacts, today: date) -> pd.DataFrame:
    # Round the price in the key so cents-level edits do not regenerate the history.
    return _history(facts.productId, round(facts.priceCents / 100, 0), facts.costCents / 100, today)


def training_history(products: list[PricingFacts], today: date) -> pd.DataFrame:
    profiles = [_profile(p) for p in products] or [
        ProductProfile(f"sample-{i}", 60.0 + 9 * i, 25.0 + 3 * i) for i in range(12)
    ]
    return generate_sales_history(profiles, end=today)


def retrain_model(products: list[PricingFacts], today: date | None = None) -> ModelInfo:
    _history.cache_clear()
    return retrain(training_history(products, today or date.today())).info


def _views_ratio(facts: PricingFacts) -> float | None:
    base = facts.viewsBaselinePerDay
    if base is None or base < MIN_BASELINE_VIEWS:
        return None
    return facts.views24h / base


def _forecast(model: TrainedModel, features: pd.DataFrame) -> float:
    return float(model.predict(features)[0])


def _confidence(info: ModelInfo, change_pct: float) -> float:
    """0..1. Starts from how accurate the model was on unseen days (relative error), and is
    lowered for bigger price moves, because a bigger move relies more on the forecast."""
    relative_error = info.maeTest / max(info.meanUnitsTest, 0.1)
    score = 1 - 0.8 * relative_error
    score -= min(abs(change_pct), 15) / 100
    return round(max(0.3, min(0.95, score)), 2)


def suggest_one(facts: PricingFacts, model: TrainedModel, today: date) -> PriceSuggestion:
    history = history_for(facts, today)
    price = facts.priceCents / 100
    views_ratio = _views_ratio(facts)
    features = today_features(
        history, today, price=price, inventory=facts.stock, views_ratio=views_ratio
    )
    forecast = _forecast(model, features)
    baseline = float(history["units_sold"].tail(28).mean())
    elasticity = estimate_elasticity(history)
    competitor_ratio = float(features["competitor_ratio"].iloc[0])

    decision = decide(
        RuleInputs(
            current_cents=facts.priceCents,
            cost_cents=facts.costCents,
            stock=facts.stock,
            forecast_per_day=forecast,
            baseline_per_day=baseline,
            month=today.month,
            is_holiday=is_holiday(today),
            competitor_ratio=competitor_ratio,
            views_ratio=views_ratio,
            elasticity=elasticity,
        )
    )
    return PriceSuggestion(
        productId=facts.productId,
        name=facts.name,
        currentPriceCents=facts.priceCents,
        suggestedPriceCents=decision.suggested_cents,
        changePct=decision.change_pct,
        confidence=_confidence(model.info, decision.change_pct),
        forecastUnitsPerDay=round(forecast, 2),
        baselineUnitsPerDay=round(baseline, 2),
        demandRatio=round(decision.demand_ratio, 2),
        elasticity=elasticity,
        competitorPriceCents=int(round(float(history["competitor_price"].iloc[-1]) * 100)),
        factors=[PriceFactor(factor=f.factor, deltaPct=f.deltaPct, text=f.text) for f in decision.factors],
        boundsNote=decision.bounds_note,
        minPriceCents=decision.min_cents,
        expectedRevenueChangePct=decision.expected_revenue_pct,
        expectedProfitChangePct=decision.expected_profit_pct,
        simulatedData=True,
    )


def suggest_many(
    products: list[PricingFacts], today: date | None = None
) -> tuple[list[PriceSuggestion], ModelInfo]:
    today = today or date.today()
    model = get_model(lambda: training_history(products, today))
    return [suggest_one(p, model, p.asOf or today) for p in products], model.info
