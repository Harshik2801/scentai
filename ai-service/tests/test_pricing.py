import sys
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parent.parent))

import pricing.forecasting as forecasting  # noqa: E402
from main import app  # noqa: E402
from pricing.data_generator import (  # noqa: E402
    COLUMNS,
    HISTORY_DAYS,
    ProductProfile,
    generate_product_history,
    generate_sales_history,
    is_holiday,
)
from pricing.features import (  # noqa: E402
    FEATURE_COLUMNS,
    TYPICAL_ELASTICITY,
    build_features,
    estimate_elasticity,
    today_features,
    training_frame,
)
from pricing.forecasting import load_model, reset_cache, train_model  # noqa: E402
from pricing.rules_engine import RuleInputs, decide  # noqa: E402

TODAY = date(2026, 12, 4)
PROFILES = [ProductProfile(f"p{i}", 60.0 + 9 * i, 25.0 + 3 * i) for i in range(12)]


@pytest.fixture(scope="module")
def history():
    return generate_sales_history(PROFILES, end=TODAY)


@pytest.fixture(scope="module")
def trained(history):
    return train_model(history)


@pytest.fixture(autouse=True)
def temp_model_path(tmp_path, monkeypatch):
    """Never touch the real saved model; every test starts with no model in memory."""
    monkeypatch.setattr(forecasting, "MODEL_PATH", tmp_path / "model.joblib")
    reset_cache()
    yield
    reset_cache()


# ---------------------------------------------------------------- data generator


def test_generator_returns_a_valid_year_of_daily_rows_per_product(history):
    assert list(history.columns) == COLUMNS
    assert len(history) == len(PROFILES) * HISTORY_DAYS
    one = history[history["product_id"] == "p0"]
    assert one["date"].is_monotonic_increasing and one["date"].is_unique
    assert one["date"].iloc[-1] == pd.Timestamp(TODAY)
    assert (one["date"].iloc[-1] - one["date"].iloc[0]).days == HISTORY_DAYS - 1
    assert history.notna().all().all()
    assert (history[["units_sold", "views", "inventory"]] >= 0).all().all()
    assert (history["units_sold"] <= history["inventory"]).all()  # cannot sell what is not in stock


def test_generator_is_repeatable_and_differs_between_products():
    a = generate_product_history(PROFILES[0], TODAY)
    b = generate_product_history(PROFILES[0], TODAY)
    c = generate_product_history(PROFILES[1], TODAY)
    pd.testing.assert_frame_equal(a, b)
    assert not a["units_sold"].equals(c["units_sold"])


def test_generated_data_has_season_weekday_promotions_and_restocks(history):
    by_month = history.groupby(history["date"].dt.month)["units_sold"].mean()
    assert by_month[12] > by_month[7] * 1.2 and by_month[11] > by_month[7]  # gifting vs summer
    by_day = history.groupby(history["date"].dt.dayofweek)["units_sold"].mean()
    assert by_day[5] > by_day[0]  # Saturday beats Monday
    ratio = history["price"] / history["base_price"]
    assert ratio.min() < 1.0 < ratio.max()  # promotions in both directions
    one = history[history["product_id"] == "p0"]["inventory"]
    assert (one.diff().dropna() > 0).any()  # stock goes back up: restocks happen


def test_empty_profile_list_gives_an_empty_frame():
    assert list(generate_sales_history([]).columns) == COLUMNS


def test_holiday_window():
    assert is_holiday(date(2026, 2, 14)) and is_holiday(date(2026, 2, 12))
    assert not is_holiday(date(2026, 3, 20))


# --------------------------------------------------------------------- features


def test_features_have_the_expected_columns_and_values(history):
    df = build_features(history)
    for col in FEATURE_COLUMNS:
        assert col in df.columns
    one = df[df["product_id"] == "p0"].reset_index(drop=True)
    row = one.iloc[40]
    expected_7d = one["units_sold"].iloc[33:40].mean()  # the 7 days BEFORE row 40
    assert row["rolling_7d_demand"] == pytest.approx(expected_7d)
    assert row["rolling_28d_demand"] == pytest.approx(one["units_sold"].iloc[12:40].mean())
    assert row["competitor_ratio"] == pytest.approx(row["competitor_price"] / row["price"])
    assert row["price_ratio"] == pytest.approx(row["price"] / row["base_price"])
    assert row["day_of_week"] == pd.Timestamp(row["date"]).dayofweek
    assert row["is_weekend"] == int(row["day_of_week"] >= 5)
    assert row["views_ratio"] == pytest.approx(
        one["views"].iloc[39] / one["views"].iloc[32:39].mean()
    )


def test_features_never_use_the_rows_own_sales(history):
    df = build_features(history)
    changed = history.copy()
    changed.loc[changed.index[100], "units_sold"] += 50
    again = build_features(changed)
    assert df.loc[100, "rolling_7d_demand"] == again.loc[100, "rolling_7d_demand"]
    assert df.loc[101, "rolling_7d_demand"] != again.loc[101, "rolling_7d_demand"]


def test_flags_for_holidays():
    rows = generate_product_history(PROFILES[0], date(2026, 2, 20), days=120)
    df = build_features(rows)
    valentines = df[df["date"] == pd.Timestamp(2026, 2, 14)].iloc[0]
    assert valentines["is_holiday"] == 1
    assert df[df["date"] == pd.Timestamp(2026, 1, 20)].iloc[0]["is_holiday"] == 0


def test_training_frame_drops_the_warmup_rows(history):
    df = training_frame(history)
    assert df[FEATURE_COLUMNS + ["units_sold"]].notna().all().all()
    assert len(df) < len(history)
    assert len(df) > len(history) * 0.9


def test_today_features_use_live_facts(history):
    one = history[history["product_id"] == "p3"].reset_index(drop=True)
    row = today_features(one, date(2026, 12, 5), price=100.0, inventory=7, views_ratio=2.0)
    assert len(row) == 1
    assert row["inventory"].iloc[0] == 7
    assert row["price_ratio"].iloc[0] == 1.0  # "if we keep today's price"
    assert row["views_ratio"].iloc[0] == 2.0
    assert row["rolling_7d_demand"].iloc[0] == pytest.approx(one["units_sold"].tail(7).mean())
    assert row[FEATURE_COLUMNS].notna().all().all()


def test_elasticity_is_negative_in_range_and_shrunk_toward_typical(history):
    estimates = [
        estimate_elasticity(history[history["product_id"] == p.product_id].reset_index(drop=True))
        for p in PROFILES
    ]
    assert all(-5.0 <= e <= 0.0 for e in estimates)
    assert np.mean(estimates) < -0.5  # demand falls when the price rises
    # shrinkage: halfway to the typical value, so no estimate is more extreme than -3.25
    assert min(estimates) >= (-5.0 + TYPICAL_ELASTICITY) / 2 - 1e-9


def test_elasticity_falls_back_to_typical_without_price_changes(history):
    flat = history[history["product_id"] == "p0"].reset_index(drop=True).copy()
    flat["price"] = flat["base_price"]
    assert estimate_elasticity(flat) == TYPICAL_ELASTICITY


# ------------------------------------------------------------------ forecasting


def test_model_trains_and_beats_the_naive_baseline(trained):
    info = trained.info
    assert info.maeTest < info.baselineMae  # better than "same as last week"
    assert info.maeTest < 0.5 * info.meanUnitsTest + 0.5  # reasonable error for count data
    assert info.rmseTest >= info.maeTest
    assert info.synthetic is True


def test_split_is_by_date_80_20(history):
    info = train_model(history).info
    total = info.trainRows + info.testRows
    assert info.testRows / total == pytest.approx(0.2, abs=0.03)


def test_predictions_are_never_negative(trained, history):
    df = training_frame(history)
    assert (trained.predict(df) >= 0).all()


def test_saved_model_can_be_loaded_again(trained, tmp_path):
    path = tmp_path / "m" / "model.joblib"
    forecasting.save_model(trained, path)
    loaded = load_model(path)
    assert loaded is not None and loaded.info == trained.info
    sample = training_frame(generate_sales_history(PROFILES[:2], end=TODAY)).head(5)
    assert np.allclose(trained.predict(sample), loaded.predict(sample))
    assert load_model(tmp_path / "missing.joblib") is None
    (tmp_path / "bad.joblib").write_text("not a model")
    assert load_model(tmp_path / "bad.joblib") is None


def test_retrain_replaces_the_active_model_and_saves_it(history):
    first = forecasting.retrain(history)
    assert forecasting.MODEL_PATH.exists()
    second = forecasting.get_model(lambda: pytest.fail("should reuse the active model"))
    assert second is first


# ------------------------------------------------------------------ rules engine


def inputs(**kw):
    base = dict(
        current_cents=12900, cost_cents=5200, stock=60, forecast_per_day=4.0,
        baseline_per_day=4.0, month=4, is_holiday=False, competitor_ratio=1.0,
        views_ratio=None, elasticity=-1.2,
    )
    base.update(kw)
    return RuleInputs(**base)


def factor(decision, name):
    return next((f for f in decision.factors if f.factor == name), None)


def test_a_neutral_situation_changes_nothing():
    d = decide(inputs())
    assert d.suggested_cents == 12900 and d.change_pct == 0.0 and d.factors == []


def test_high_demand_adds_a_premium_with_a_readable_reason():
    d = decide(inputs(forecast_per_day=7.2, stock=300))  # 1.8x the average, plenty of stock
    assert factor(d, "demand").deltaPct == 10.0
    assert "1.8x" in factor(d, "demand").text and "+10%" in factor(d, "demand").text
    assert d.suggested_cents == 14200  # 12900 * 1.10 = 14190, rounded to whole units
    assert d.change_pct > 0


def test_low_demand_gives_a_discount():
    d = decide(inputs(forecast_per_day=2.0))
    assert factor(d, "demand").deltaPct == -8.0
    assert d.suggested_cents < 12900


def test_low_inventory_raises_and_overstock_lowers():
    # Stock is judged against sales speed (days of cover) as well as in absolute units.
    assert factor(decide(inputs(stock=8)), "inventory").deltaPct == 8.0
    assert "8 units" in factor(decide(inputs(stock=8)), "inventory").text
    assert factor(decide(inputs(stock=15)), "inventory").deltaPct == 8.0  # 15 units = 4 days at 4/day
    assert factor(decide(inputs(stock=15, forecast_per_day=1.0, baseline_per_day=1.0)), "inventory").deltaPct == 3.0
    assert factor(decide(inputs(stock=400)), "inventory").deltaPct == -5.0
    assert factor(decide(inputs(stock=60)), "inventory") is None


def test_competitors_and_views_and_season():
    assert factor(decide(inputs(competitor_ratio=0.8)), "competitor").deltaPct == -5.0
    assert factor(decide(inputs(competitor_ratio=1.2)), "competitor").deltaPct == 4.0
    assert factor(decide(inputs(views_ratio=3.0)), "views").deltaPct == 6.0
    assert factor(decide(inputs(views_ratio=1.7)), "views").deltaPct == 3.0
    assert factor(decide(inputs(views_ratio=0.3)), "views").deltaPct == -2.0
    assert factor(decide(inputs(views_ratio=None)), "views") is None  # unknown: no effect
    assert factor(decide(inputs(month=12)), "season").deltaPct == 5.0
    assert factor(decide(inputs(month=7)), "season").deltaPct < 0


def test_price_sensitive_demand_halves_increases_but_not_decreases():
    base = decide(inputs(forecast_per_day=7.2, elasticity=-1.2))
    sensitive = decide(inputs(forecast_per_day=7.2, elasticity=-2.5))
    assert factor(sensitive, "elasticity") is not None
    assert sensitive.suggested_cents < base.suggested_cents
    assert factor(decide(inputs(forecast_per_day=2.0, elasticity=-2.5)), "elasticity") is None


def test_the_price_never_goes_below_cost_times_1_4():
    d = decide(inputs(current_cents=10000, cost_cents=9000, forecast_per_day=1.0, stock=500))
    assert d.suggested_cents >= 12600  # 9000 * 1.4, even though the current price is below it
    assert "minimum" in d.bounds_note
    ok = decide(inputs(forecast_per_day=1.0, stock=500))  # an ordinary product, big discount wanted
    assert ok.suggested_cents >= 5200 * 1.4


def test_the_price_never_rises_more_than_25_percent_and_steps_are_limited():
    d = decide(inputs(forecast_per_day=9.0, stock=3, month=12, competitor_ratio=1.3,
                      views_ratio=4.0, elasticity=-0.5))
    assert d.change_pct <= 15.5  # one step is at most +15%
    assert d.suggested_cents <= 12900 * 1.25
    assert "limited" in (d.bounds_note or "")
    down = decide(inputs(forecast_per_day=0.5, stock=900, month=7, competitor_ratio=0.8,
                         views_ratio=0.2))
    assert down.change_pct >= -15.5
    assert down.suggested_cents >= 5200 * 1.4


def test_the_step_limit_is_never_overshot_by_rounding():
    # $90 with every factor pushing up: +15% is $103.50. Rounding must go toward the current
    # price ($103), not up to $104 (+15.6%), which was a bug.
    up = decide(inputs(current_cents=9000, cost_cents=4000, stock=8, forecast_per_day=7.5,
                       baseline_per_day=5.0, month=12, is_holiday=True, competitor_ratio=1.06,
                       views_ratio=1.7, elasticity=-1.2))
    assert "limited" in up.bounds_note
    assert up.suggested_cents == 10300 and up.change_pct <= 15.0
    down = decide(inputs(current_cents=9000, cost_cents=2000, forecast_per_day=0.5, stock=900,
                         month=7, competitor_ratio=0.8, views_ratio=0.2, elasticity=-1.8))
    assert down.suggested_cents == 7700 and down.change_pct >= -15.0  # -15% = $76.50 -> $77


def test_inventory_text_uses_the_right_plural():
    one = factor(decide(inputs(stock=4)), "inventory").text  # 4 units at 4/day = 1 day
    assert "about 1 day of sales" in one and "1 days" not in one
    assert "about 2 days of sales" in factor(decide(inputs(stock=8)), "inventory").text


def test_a_cut_is_only_suggested_when_it_raises_expected_revenue():
    # Elastic demand (-1.8): a lower price brings enough extra sales, so revenue goes up.
    elastic = decide(inputs(forecast_per_day=2.0, elasticity=-1.8))
    assert elastic.suggested_cents < 12900
    assert elastic.expected_revenue_pct > 0
    # Inelastic demand (-0.6): the same cut would bring in less money, so the price is kept.
    inelastic = decide(inputs(forecast_per_day=2.0, elasticity=-0.6))
    assert inelastic.suggested_cents == 12900 and inelastic.change_pct == 0.0
    assert "Price kept" in inelastic.bounds_note and "revenue" in inelastic.bounds_note
    assert factor(inelastic, "demand").deltaPct < 0  # the reasons are still shown


def test_cuts_never_go_below_the_profit_floor_and_effects_are_reported():
    d = decide(inputs(current_cents=8000, cost_cents=5200, forecast_per_day=0.5, stock=900,
                      month=7, competitor_ratio=0.8, elasticity=-3.0))
    assert d.min_cents == 7300  # 5200 x 1.4 = 7280, up to whole units
    assert d.suggested_cents >= d.min_cents > 5200  # never below cost x 1.4: no loss
    raise_ = decide(inputs(forecast_per_day=7.2, stock=300))
    assert raise_.expected_revenue_pct is not None and raise_.expected_profit_pct is not None
    assert decide(inputs()).expected_revenue_pct is None  # no change, no effect


def test_a_raise_stops_at_the_most_profitable_price():
    # Cost $65, elasticity -1.9: best price = 65 x 1.9 / 0.9 = $137.22. A wanted +10% on $129
    # ($142) is capped at $137.
    d = decide(inputs(cost_cents=6500, forecast_per_day=7.2, stock=300, elasticity=-1.9))
    assert d.suggested_cents == 13700 and "most profitable" in d.bounds_note
    assert d.expected_profit_pct > 0
    # Already above the best price ($105.56 at cost $50): the raise is dropped, not losing profit.
    held = decide(inputs(cost_cents=5000, forecast_per_day=7.2, stock=300, elasticity=-1.9))
    assert held.suggested_cents == 12900 and held.change_pct == 0.0
    assert "Raise dropped" in held.bounds_note
    # Inelastic demand has no best price inside the range: the raise goes ahead.
    assert decide(inputs(forecast_per_day=7.2, stock=300, elasticity=-0.8)).suggested_cents == 14200


def test_the_step_limit_holds_even_when_rounding_would_cross_it():
    # Factors add up to exactly +15% (demand +10, views +3, competitor +2): $132 x 1.15 = $151.80,
    # which plain rounding turns into $152 (+15.2%). The limit is checked after rounding.
    d = decide(inputs(current_cents=13200, cost_cents=4000, forecast_per_day=7.2, stock=300,
                      competitor_ratio=1.06, views_ratio=1.7, elasticity=-0.8))
    assert d.suggested_cents == 15100 and d.change_pct <= 15.0


def test_expected_effect_follows_constant_elasticity():
    from pricing.rules_engine import expected_effect
    revenue, profit = expected_effect(10000, 9000, 4000, -2.0)  # -10% price
    assert revenue == round((0.9 * 0.9 ** -2.0 - 1) * 100, 1)  # +11.1%: elastic, cut pays off
    assert profit == round(((9000 - 4000) * 0.9 ** -2.0 / 6000 - 1) * 100, 1)
    assert expected_effect(10000, 9000, 4000, -0.5)[0] < 0  # inelastic: revenue falls


def test_suggested_prices_are_whole_currency_units_and_tiny_moves_are_dropped():
    for stock in (8, 15, 400):
        assert decide(inputs(stock=stock)).suggested_cents % 100 == 0
    flat = decide(inputs(current_cents=40000, forecast_per_day=3.8))  # 0.95x: inside the dead band
    assert flat.suggested_cents == 40000 and flat.change_pct == 0.0


# --------------------------------------------------------------------- endpoints


def facts(i, **kw):
    base = {
        "productId": f"api-{i}", "name": f"Perfume {i}", "costCents": 4000 + i * 300,
        "priceCents": 9000 + i * 900, "stock": 5 + i * 9, "views24h": 0,
        "viewsBaselinePerDay": None, "asOf": "2026-12-04",
    }
    base.update(kw)
    return base


def test_batch_endpoint_returns_a_suggestion_for_every_product():
    products = [facts(i) for i in range(6)]
    res = TestClient(app).post("/ai/pricing/suggest-batch", json={"products": products})
    assert res.status_code == 200
    body = res.json()
    assert [s["productId"] for s in body["suggestions"]] == [p["productId"] for p in products]
    for s, p in zip(body["suggestions"], products, strict=True):
        assert s["currentPriceCents"] == p["priceCents"]
        assert s["suggestedPriceCents"] >= p["costCents"] * 1.4 - 1
        assert s["suggestedPriceCents"] <= p["priceCents"] * 1.25 + 1
        assert abs(s["changePct"]) <= 15.5 or s["suggestedPriceCents"] == int(
            -(-p["costCents"] * 1.4 // 100) * 100
        )
        assert 0.3 <= s["confidence"] <= 0.95
        assert s["simulatedData"] is True
        assert isinstance(s["factors"], list) and -5 <= s["elasticity"] <= 0
    assert body["model"]["synthetic"] is True and body["model"]["maeTest"] > 0


def test_low_stock_and_busy_pages_explain_themselves():
    low = facts(3, stock=4, views24h=300, viewsBaselinePerDay=100)
    res = TestClient(app).post("/ai/pricing/suggest", json=low)
    assert res.status_code == 200
    s = res.json()["suggestion"]
    names = {f["factor"] for f in s["factors"]}
    assert "inventory" in names and "views" in names
    assert s["changePct"] > 0 and s["suggestedPriceCents"] > low["priceCents"]
    texts = " ".join(f["text"] for f in s["factors"])
    assert "Inventory is low (4 units" in texts and "3.0x the usual" in texts


def test_unknown_view_baseline_has_no_views_effect():
    res = TestClient(app).post("/ai/pricing/suggest", json=facts(2, views24h=999))
    assert "views" not in {f["factor"] for f in res.json()["suggestion"]["factors"]}


def test_empty_batch_and_bad_input():
    client = TestClient(app)
    ok = client.post("/ai/pricing/suggest-batch", json={"products": []})
    assert ok.status_code == 200 and ok.json()["suggestions"] == []
    bad = client.post("/ai/pricing/suggest", json=facts(1, priceCents=0))
    assert bad.status_code == 400 and "error" in bad.json()


def test_retrain_endpoint_trains_saves_and_reports_error_numbers():
    client = TestClient(app)
    res = client.post("/ai/pricing/retrain", json={"products": [facts(i) for i in range(5)]})
    assert res.status_code == 200
    info = res.json()
    assert info["products"] == 5 and info["trainRows"] > info["testRows"] > 0
    assert info["maeTest"] < info["baselineMae"]
    assert forecasting.MODEL_PATH.exists()
    # suggestions after a retrain use the new model
    again = client.post("/ai/pricing/suggest", json=facts(1)).json()
    assert again["model"]["trainedAt"] == info["trainedAt"]
