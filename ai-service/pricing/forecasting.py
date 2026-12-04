"""Demand forecasting: a Random Forest that predicts units sold per day."""

import threading
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error

from pricing.features import FEATURE_COLUMNS, TARGET, training_frame

MODEL_PATH = Path(__file__).resolve().parent.parent / "models" / "pricing_model.joblib"
TEST_FRACTION = 0.2
_lock = threading.Lock()
_cached: "TrainedModel | None" = None


@dataclass
class ModelInfo:
    trainedAt: str
    products: int
    trainRows: int
    testRows: int
    maeTest: float
    rmseTest: float
    baselineMae: float
    meanUnitsTest: float
    synthetic: bool = True


@dataclass
class TrainedModel:
    model: RandomForestRegressor
    info: ModelInfo

    def predict(self, features: pd.DataFrame) -> np.ndarray:
        return np.clip(self.model.predict(features[FEATURE_COLUMNS]), 0, None)


def train_model(history: pd.DataFrame, seed: int = 42) -> TrainedModel:
    """Train on the older 80% of the days and measure on the newest 20%.

    The split is by date, not random: a random split would put days next to each other in
    both sets and make the test score look better than it is for real forecasting.
    """
    data = training_frame(history)
    if len(data) < 50:
        raise ValueError("Not enough history to train the model.")
    cutoff = data["date"].sort_values().iloc[int(len(data) * (1 - TEST_FRACTION))]
    train = data[data["date"] < cutoff]
    test = data[data["date"] >= cutoff]

    model = RandomForestRegressor(
        n_estimators=120, min_samples_leaf=3, random_state=seed, n_jobs=1
    )
    model.fit(train[FEATURE_COLUMNS], train[TARGET])

    pred = np.clip(model.predict(test[FEATURE_COLUMNS]), 0, None)
    mae = float(mean_absolute_error(test[TARGET], pred))
    rmse = float(np.sqrt(mean_squared_error(test[TARGET], pred)))
    # Naive baseline: "tomorrow looks like the last 7 days". The model should beat it.
    baseline = float(mean_absolute_error(test[TARGET], test["rolling_7d_demand"]))

    info = ModelInfo(
        trainedAt=datetime.now(UTC).isoformat(timespec="seconds"),
        products=int(data["product_id"].nunique()),
        trainRows=int(len(train)),
        testRows=int(len(test)),
        maeTest=round(mae, 3),
        rmseTest=round(rmse, 3),
        baselineMae=round(baseline, 3),
        meanUnitsTest=round(float(test[TARGET].mean()), 3),
    )
    # Refit on everything so the saved model has seen the newest days too.
    model.fit(data[FEATURE_COLUMNS], data[TARGET])
    return TrainedModel(model=model, info=info)


def save_model(trained: TrainedModel, path: Path | None = None) -> None:
    path = path or MODEL_PATH  # read at call time so tests can point it at a temp folder
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": trained.model, "info": asdict(trained.info)}, path)


def load_model(path: Path | None = None) -> TrainedModel | None:
    path = path or MODEL_PATH
    if not path.exists():
        return None
    try:
        blob = joblib.load(path)
        return TrainedModel(model=blob["model"], info=ModelInfo(**blob["info"]))
    except Exception:  # corrupt or from an older version: caller retrains
        return None


def retrain(history: pd.DataFrame, path: Path | None = None) -> TrainedModel:
    """Train a new model, save it and make it the active one."""
    global _cached
    trained = train_model(history)
    with _lock:
        save_model(trained, path)
        _cached = trained
    return trained


def get_model(history_factory, path: Path | None = None) -> TrainedModel:
    """The active model: in memory, else from disk, else trained now from `history_factory()`."""
    global _cached
    with _lock:
        if _cached is not None:
            return _cached
        loaded = load_model(path)
        if loaded is not None:
            _cached = loaded
            return loaded
    return retrain(history_factory(), path)


def reset_cache() -> None:
    """Forget the in-memory model (tests)."""
    global _cached
    with _lock:
        _cached = None
