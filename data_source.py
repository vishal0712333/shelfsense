import json
import os
from datetime import datetime

DATA_FILE   = os.path.join(os.path.dirname(__file__), "mock_data.json")
CONFIG_FILE = os.path.join(os.path.dirname(__file__), "store_config.json")

DEFAULT_STORE_ID = "STORE_042"


def get_stores():
    with open(DATA_FILE, "r") as f:
        data = json.load(f)
    return data["stores"]


def get_store_config(store_id):
    with open(CONFIG_FILE, "r") as f:
        configs = json.load(f)
    return configs.get(store_id, configs.get(DEFAULT_STORE_ID, {}))


def get_batches(store_id=None):
    with open(DATA_FILE, "r") as f:
        data = json.load(f)

    store_id = store_id or DEFAULT_STORE_ID
    store = next((s for s in data["stores"] if s["store_id"] == store_id), data["stores"][0])
    batches = data["batches_by_store"].get(store_id, data["batches_by_store"].get(DEFAULT_STORE_ID, []))

    today = datetime.today().date()
    for batch in batches:
        expiry = datetime.strptime(batch["expiry_date"], "%Y-%m-%d").date()
        batch["days_to_expiry"] = (expiry - today).days
        avg_daily = batch.get("avg_daily_sales", 0)
        batch["projected_units_sold"]   = round(avg_daily * batch["days_to_expiry"])
        batch["projected_units_expired"] = max(0, batch["stock_qty"] - batch["projected_units_sold"])

    return store, batches
