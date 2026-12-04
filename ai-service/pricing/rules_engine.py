"""Business rules: turn a demand forecast plus market facts into a price suggestion.

The model only forecasts demand. How much to move the price is decided here, by simple
rules that a shop owner can read and change. Each rule adds a percentage to the current
price and explains itself; the total is limited by hard price bounds.
"""

from dataclasses import dataclass, field

from pricing.data_generator import SEASON_BY_MONTH

MIN_MARKUP = 1.4          # never price below cost x 1.4
MAX_RISE = 0.25           # never go more than 25% above the current price
MAX_STEP_PCT = 15.0       # one suggestion moves the price by at most 15% either way
NO_CHANGE_PCT = 1.0       # smaller moves are not worth suggesting
ROUND_TO_CENTS = 100      # suggested prices are whole currency units
LOW_STOCK_UNITS = 10
LOW_STOCK_DAYS = 5
OVERSTOCK_DAYS = 45


@dataclass
class RuleInputs:
    current_cents: int
    cost_cents: int
    stock: int
    forecast_per_day: float
    baseline_per_day: float
    month: int
    is_holiday: bool
    competitor_ratio: float  # competitor price / our price
    views_ratio: float | None  # recent views / usual views, None when unknown
    elasticity: float  # percent change in demand per percent change in price (usually < 0)


@dataclass
class Factor:
    factor: str
    deltaPct: float
    text: str


@dataclass
class Decision:
    suggested_cents: int
    change_pct: float
    factors: list[Factor] = field(default_factory=list)
    bounds_note: str | None = None
    demand_ratio: float = 1.0


def _fmt(pct: float) -> str:
    return f"{pct:+g}%"


def demand_ratio(inputs: RuleInputs) -> float:
    return inputs.forecast_per_day / max(inputs.baseline_per_day, 0.1)


def _demand_rule(r: float) -> float:
    if r >= 1.8:
        return 10.0
    if r >= 1.4:
        return 6.0
    if r >= 1.15:
        return 3.0
    if r <= 0.6:
        return -8.0
    if r <= 0.8:
        return -5.0
    if r <= 0.92:
        return -2.0
    return 0.0


def _inventory_rule(stock: int, forecast_per_day: float) -> tuple[float, str]:
    cover = stock / max(forecast_per_day, 0.1)
    if stock <= LOW_STOCK_UNITS or cover <= LOW_STOCK_DAYS:
        return 8.0, f"Inventory is low ({stock} units, about {cover:.0f} days of sales)"
    if stock <= 20 or cover <= 10:
        return 3.0, f"Inventory is getting low ({stock} units, about {cover:.0f} days of sales)"
    if cover >= OVERSTOCK_DAYS:
        return -5.0, f"Inventory is high ({stock} units, about {cover:.0f} days of sales)"
    return 0.0, ""


def _season_rule(month: int, is_holiday: bool) -> tuple[float, str]:
    index = SEASON_BY_MONTH[month]
    pct = max(-4.0, min(5.0, round((index - 1.0) * 20, 1)))
    if abs(pct) < 2.0:  # an ordinary month: not worth a line in the explanation
        pct = 0.0
    note = f"Seasonal demand index is {index:.2f} for this month"
    if is_holiday:
        pct = min(pct + 2.0, 6.0)
        note += " and a gift holiday is close"
    return pct, note


def _competitor_rule(ratio: float) -> tuple[float, str]:
    if ratio <= 0.85:
        return -5.0, f"Competitors charge {abs(ratio - 1):.0%} less"
    if ratio <= 0.95:
        return -2.0, f"Competitors charge {abs(ratio - 1):.0%} less"
    if ratio >= 1.15:
        return 4.0, f"Competitors charge {ratio - 1:.0%} more"
    if ratio >= 1.05:
        return 2.0, f"Competitors charge {ratio - 1:.0%} more"
    return 0.0, ""


def _views_rule(ratio: float | None) -> tuple[float, str]:
    if ratio is None:
        return 0.0, ""
    if ratio >= 2.5:
        return 6.0, f"Page views are {ratio:.1f}x the usual level"
    if ratio >= 1.6:
        return 3.0, f"Page views are {ratio:.1f}x the usual level"
    if ratio <= 0.5:
        return -2.0, f"Page views are only {ratio:.1f}x the usual level"
    return 0.0, ""


def round_price(cents: float) -> int:
    return int(round(cents / ROUND_TO_CENTS)) * ROUND_TO_CENTS


def decide(inputs: RuleInputs) -> Decision:
    ratio = demand_ratio(inputs)
    factors: list[Factor] = []

    def add(name: str, pct: float, text: str):
        if pct != 0.0:
            factors.append(Factor(name, pct, f"{text}: {_fmt(pct)}"))

    add("demand", _demand_rule(ratio), f"Forecast demand is {ratio:.1f}x the average")
    pct, text = _inventory_rule(inputs.stock, inputs.forecast_per_day)
    add("inventory", pct, text)
    pct, text = _season_rule(inputs.month, inputs.is_holiday)
    add("season", pct, text)
    pct, text = _competitor_rule(inputs.competitor_ratio)
    add("competitor", pct, text)
    pct, text = _views_rule(inputs.views_ratio)
    add("views", pct, text)

    total = sum(f.deltaPct for f in factors)

    # Price sensitivity: when shoppers react strongly to price, raises lose more sales than
    # they earn, so upward moves are halved. When demand barely reacts, they are kept.
    if total > 0 and inputs.elasticity <= -2.0:
        cut = round(total / 2, 1)
        factors.append(
            Factor(
                "elasticity",
                -cut,
                f"Demand is very price-sensitive (elasticity {inputs.elasticity:.1f}), "
                f"so increases are halved: {_fmt(-cut)}",
            )
        )
        total -= cut

    note: str | None = None
    if total > MAX_STEP_PCT:
        note = f"Change limited to +{MAX_STEP_PCT:g}% per step"
        total = MAX_STEP_PCT
    elif total < -MAX_STEP_PCT:
        note = f"Change limited to -{MAX_STEP_PCT:g}% per step"
        total = -MAX_STEP_PCT

    suggested = round_price(inputs.current_cents * (1 + total / 100))
    floor = int(-(-inputs.cost_cents * MIN_MARKUP // 1))  # ceil
    floor = int(-(-floor // ROUND_TO_CENTS)) * ROUND_TO_CENTS  # up to a whole unit
    ceiling = int(inputs.current_cents * (1 + MAX_RISE) // ROUND_TO_CENTS) * ROUND_TO_CENTS

    if suggested > ceiling:
        suggested = ceiling
        note = f"Capped at {MAX_RISE:.0%} above the current price"
    # The floor is applied last, so it wins even when the current price is already below the
    # minimum margin: the engine never suggests selling below cost x MIN_MARKUP.
    if suggested < floor:
        suggested = floor
        note = f"Held at the minimum price (cost x {MIN_MARKUP:g})"

    change = (suggested - inputs.current_cents) / inputs.current_cents * 100
    if abs(change) < NO_CHANGE_PCT:
        return Decision(inputs.current_cents, 0.0, factors, note, ratio)
    return Decision(suggested, round(change, 1), factors, note, ratio)
