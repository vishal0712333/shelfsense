import json
import os
from datetime import datetime
from flask import Flask, jsonify, request
from flask_cors import CORS
from data_source import get_batches, get_stores, get_store_config
from scorer import score_all_batches

app = Flask(__name__)
ALLOWED_ORIGINS = os.environ.get("ALLOWED_ORIGINS", "*")
CORS(app, origins=ALLOWED_ORIGINS)

ACTION_LOG_FILE  = os.path.join(os.path.dirname(__file__), "action_log.json")
TRANSFER_LOG_FILE = os.path.join(os.path.dirname(__file__), "transfer_log.json")
CONFIG_FILE      = os.path.join(os.path.dirname(__file__), "store_config.json")


def _load_log(path):
    if os.path.exists(path):
        with open(path, "r") as f:
            return json.load(f)
    return []


def _save_log(path, data):
    with open(path, "w") as f:
        json.dump(data, f, indent=2)


action_log   = _load_log(ACTION_LOG_FILE)
transfer_log = _load_log(TRANSFER_LOG_FILE)

SURGE_PROFILES = {
    "Festival Day (Diwali / Pongal / Eid)": {
        "Dairy": 1.45, "Meat": 1.60, "Seafood": 1.50,
        "Fresh Produce": 1.65, "Beverages": 1.80, "Bakery": 1.70, "Deli": 1.40
    },
    "IPL Match / Sports Event": {
        "Dairy": 1.20, "Meat": 1.55, "Seafood": 1.30,
        "Fresh Produce": 1.20, "Beverages": 1.90, "Bakery": 1.50, "Deli": 1.60
    },
    "Weekend Sale / Promotion": {
        "Dairy": 1.25, "Meat": 1.35, "Seafood": 1.30,
        "Fresh Produce": 1.40, "Beverages": 1.50, "Bakery": 1.45, "Deli": 1.20
    },
    "Public Holiday": {
        "Dairy": 1.30, "Meat": 1.40, "Seafood": 1.35,
        "Fresh Produce": 1.50, "Beverages": 1.45, "Bakery": 1.55, "Deli": 1.25
    },
    "Competitor Store Closed": {
        "Dairy": 1.40, "Meat": 1.45, "Seafood": 1.40,
        "Fresh Produce": 1.50, "Beverages": 1.40, "Bakery": 1.35, "Deli": 1.30
    },
    "Local Event / Mela": {
        "Dairy": 1.25, "Meat": 1.30, "Seafood": 1.25,
        "Fresh Produce": 1.35, "Beverages": 1.60, "Bakery": 1.50, "Deli": 1.40
    }
}

surge_active = False
surge_reason = ""


def _get_store_id():
    return request.args.get("store_id", "STORE_042")


# ─────────────────────────────────────────────
# HEALTH
# ─────────────────────────────────────────────
@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "service": "ShelfSense API"})


# ─────────────────────────────────────────────
# STORES
# ─────────────────────────────────────────────
@app.route("/api/stores", methods=["GET"])
def list_stores():
    stores = get_stores()
    return jsonify({"stores": stores})


@app.route("/api/store", methods=["GET"])
def get_store():
    store_id = _get_store_id()
    store, _ = get_batches(store_id)
    return jsonify(store)


# ─────────────────────────────────────────────
# CONFIG
# ─────────────────────────────────────────────
@app.route("/api/config", methods=["GET"])
def get_config():
    store_id = _get_store_id()
    config = get_store_config(store_id)
    return jsonify({"store_id": store_id, "config": config})


@app.route("/api/config", methods=["POST"])
def save_config():
    store_id = _get_store_id()
    body = request.get_json()
    with open(CONFIG_FILE, "r") as f:
        all_configs = json.load(f)
    all_configs[store_id] = {**all_configs.get(store_id, {}), **body}
    with open(CONFIG_FILE, "w") as f:
        json.dump(all_configs, f, indent=2)
    return jsonify({"message": "Config saved", "store_id": store_id, "config": all_configs[store_id]})


# ─────────────────────────────────────────────
# SURGE
# ─────────────────────────────────────────────
@app.route("/api/surge", methods=["GET", "POST"])
def surge():
    global surge_active, surge_reason
    if request.method == "POST":
        body = request.get_json()
        surge_active = body.get("active", False)
        surge_reason = body.get("reason", "") if surge_active else ""
        profile = SURGE_PROFILES.get(surge_reason, {})
        return jsonify({"surge_active": surge_active, "reason": surge_reason, "profile": profile})
    return jsonify({"surge_active": surge_active, "reason": surge_reason, "profiles": SURGE_PROFILES})


# ─────────────────────────────────────────────
# BATCHES
# ─────────────────────────────────────────────
@app.route("/api/batches", methods=["GET"])
def get_all_batches():
    store_id = _get_store_id()
    store, batches = get_batches(store_id)
    if surge_active and surge_reason:
        profile = SURGE_PROFILES.get(surge_reason, {})
        for b in batches:
            mult = profile.get(b.get("category", ""), 1.0)
            if mult > 1.0:
                b["projected_units_sold"]    = min(b["stock_qty"], round(b["projected_units_sold"] * mult))
                b["projected_units_expired"] = max(0, b["stock_qty"] - b["projected_units_sold"])
                b["surge_boost_pct"]         = round((mult - 1) * 100)
    scored = score_all_batches(batches)
    risk_filter = request.args.get("risk_level")
    if risk_filter:
        scored = [b for b in scored if b["risk_level"].lower() == risk_filter.lower()]
    today_transfers = len([t for t in transfer_log if t["timestamp"].startswith(datetime.now().date().isoformat())])
    summary = {
        "critical": sum(1 for b in scored if b["risk_level"] == "Critical"),
        "high":     sum(1 for b in scored if b["risk_level"] == "High"),
        "medium":   sum(1 for b in scored if b["risk_level"] == "Medium"),
        "low":      sum(1 for b in scored if b["risk_level"] == "Low"),
        "total_estimated_loss_inr": round(sum(b["estimated_loss_inr"] for b in scored), 2),
        "actions_taken_today": len([a for a in action_log if a["timestamp"].startswith(datetime.now().date().isoformat())]),
        "transfers_today": today_transfers,
        "surge_active": surge_active,
        "surge_reason": surge_reason,
    }
    return jsonify({"store": store, "summary": summary, "batches": scored})


@app.route("/api/batch/<batch_id>", methods=["GET"])
def get_batch(batch_id):
    store_id = _get_store_id()
    _, batches = get_batches(store_id)
    scored = score_all_batches(batches)
    batch = next((b for b in scored if b["batch_id"] == batch_id), None)
    if not batch:
        return jsonify({"error": "Batch not found"}), 404
    return jsonify(batch)


# ─────────────────────────────────────────────
# STORE TRANSFER
# ─────────────────────────────────────────────
@app.route("/api/batch/<batch_id>/transfer", methods=["POST"])
def create_transfer(batch_id):
    body          = request.get_json()
    from_store    = body.get("from_store_id")
    to_store_id   = body.get("to_store_id")
    to_store_name = body.get("to_store_name", to_store_id)
    units         = body.get("units")
    reason        = body.get("reason", "")
    approved_by   = body.get("approved_by", "store_manager")

    if not all([from_store, to_store_id, units]):
        return jsonify({"error": "from_store_id, to_store_id, and units are required"}), 400

    transfer_entry = {
        "transfer_id":  f"TRF-{len(transfer_log)+1:04d}",
        "batch_id":     batch_id,
        "from_store":   from_store,
        "to_store_id":  to_store_id,
        "to_store_name": to_store_name,
        "units":        units,
        "reason":       reason,
        "approved_by":  approved_by,
        "status":       "scheduled",
        "timestamp":    datetime.now().isoformat()
    }
    transfer_log.append(transfer_entry)
    _save_log(TRANSFER_LOG_FILE, transfer_log)

    action_log.append({
        "batch_id":   batch_id,
        "action":     "Store Transfer",
        "approved_by": approved_by,
        "note":       f"Transfer {units} units to {to_store_name}",
        "status":     "approved",
        "timestamp":  datetime.now().isoformat()
    })
    _save_log(ACTION_LOG_FILE, action_log)

    return jsonify({"message": f"Transfer scheduled to {to_store_name}", "transfer": transfer_entry})


@app.route("/api/transfers", methods=["GET"])
def get_transfers():
    store_id = _get_store_id()
    filtered = [t for t in transfer_log if t.get("from_store") == store_id or t.get("to_store_id") == store_id]
    return jsonify({"transfers": filtered, "total": len(filtered)})


# ─────────────────────────────────────────────
# ACTIONS
# ─────────────────────────────────────────────
@app.route("/api/batch/<batch_id>/approve", methods=["POST"])
def approve_action(batch_id):
    body        = request.get_json()
    action      = body.get("action")
    approved_by = body.get("approved_by", "store_manager")
    note        = body.get("note", "")
    if not action:
        return jsonify({"error": "action is required"}), 400
    log_entry = {
        "batch_id":   batch_id,
        "action":     action,
        "approved_by": approved_by,
        "note":       note,
        "status":     "approved",
        "timestamp":  datetime.now().isoformat()
    }
    action_log.append(log_entry)
    _save_log(ACTION_LOG_FILE, action_log)
    return jsonify({"message": f"Action '{action}' approved for batch {batch_id}", "log": log_entry})


@app.route("/api/batch/<batch_id>/override", methods=["POST"])
def override_action(batch_id):
    body     = request.get_json()
    original = body.get("original_action")
    override = body.get("override_action")
    reason   = body.get("reason")
    approved_by = body.get("approved_by", "store_manager")
    if not reason:
        return jsonify({"error": "Override reason is mandatory"}), 400
    log_entry = {
        "batch_id":        batch_id,
        "original_action": original,
        "override_action": override,
        "override_reason": reason,
        "approved_by":     approved_by,
        "status":          "overridden",
        "timestamp":       datetime.now().isoformat()
    }
    action_log.append(log_entry)
    _save_log(ACTION_LOG_FILE, action_log)
    return jsonify({"message": f"Action overridden for batch {batch_id}", "log": log_entry})


@app.route("/api/actions/log", methods=["GET"])
def get_action_log():
    today   = datetime.now().date().isoformat()
    todays  = [a for a in action_log if a["timestamp"].startswith(today)]
    return jsonify({"actions": todays, "total": len(todays), "date": today})


@app.route("/api/history", methods=["GET"])
def get_history():
    store_id = _get_store_id()
    _, batches = get_batches(store_id)
    scored   = score_all_batches(batches)
    batch_map = {b["batch_id"]: b for b in scored}
    entries  = []
    for a in reversed(action_log):
        b = batch_map.get(a["batch_id"], {})
        entry = {
            "batch_id":       a["batch_id"],
            "product_name":   b.get("product_name", a["batch_id"]),
            "matnr":          b.get("matnr", ""),
            "category":       b.get("category", "—"),
            "action":         a.get("action") or a.get("override_action", "—"),
            "original_action": a.get("original_action", ""),
            "override_reason": a.get("override_reason", ""),
            "note":           a.get("note", ""),
            "approved_by":    a.get("approved_by", "—"),
            "status":         a.get("status", "approved"),
            "timestamp":      a["timestamp"],
        }
        entries.append(entry)
    return jsonify({"history": entries, "total": len(entries)})


# ─────────────────────────────────────────────
# ANALYTICS
# ─────────────────────────────────────────────
@app.route("/api/analytics", methods=["GET"])
def get_analytics():
    store_id = _get_store_id()
    _, batches = get_batches(store_id)
    scored   = score_all_batches(batches)

    risk_dist = {"Critical": 0, "High": 0, "Medium": 0, "Low": 0}
    risk_loss = {"Critical": 0.0, "High": 0.0, "Medium": 0.0, "Low": 0.0}
    for b in scored:
        risk_dist[b["risk_level"]] += 1
        risk_loss[b["risk_level"]] += b["estimated_loss_inr"]

    action_counts = {}
    for b in scored:
        a = b["recommended_action"]
        action_counts[a] = action_counts.get(a, 0) + 1

    cat_map = {}
    for b in scored:
        c = b["category"]
        if c not in cat_map:
            cat_map[c] = {"scores": [], "loss": 0.0, "sell_pcts": [], "actions": {}}
        cat_map[c]["scores"].append(b["risk_score"])
        cat_map[c]["loss"] += b["estimated_loss_inr"]
        cat_map[c]["sell_pcts"].append(b.get("sell_through_pct", 0))
        a = b["recommended_action"]
        cat_map[c]["actions"][a] = cat_map[c]["actions"].get(a, 0) + 1

    category_stats = []
    for cat, data in cat_map.items():
        top_action = max(data["actions"], key=data["actions"].get)
        category_stats.append({
            "category":            cat,
            "batch_count":         len(data["scores"]),
            "avg_risk_score":      round(sum(data["scores"]) / len(data["scores"])),
            "avg_sell_through_pct": round(sum(data["sell_pcts"]) / len(data["sell_pcts"])),
            "total_loss_inr":      round(data["loss"], 2),
            "top_action":          top_action,
        })
    category_stats.sort(key=lambda x: x["avg_risk_score"], reverse=True)

    today_actions   = len([a for a in action_log if a["timestamp"].startswith(datetime.now().date().isoformat())])
    today_transfers = len([t for t in transfer_log if t["timestamp"].startswith(datetime.now().date().isoformat())])
    total_loss      = round(sum(b["estimated_loss_inr"] for b in scored), 2)
    potential_saved = round(sum(
        b["estimated_loss_inr"] for b in scored
        if b["recommended_action"] not in ["Monitor"]
    ), 2)

    return jsonify({
        "risk_distribution": [
            {"level": k, "count": risk_dist[k], "loss_inr": round(risk_loss[k], 2)}
            for k in ["Critical", "High", "Medium", "Low"]
        ],
        "action_distribution": [
            {"action": k, "count": v}
            for k, v in sorted(action_counts.items(), key=lambda x: -x[1])
        ],
        "category_stats": category_stats,
        "top5_at_risk": [
            {k: b[k] for k in ["batch_id", "matnr", "product_name", "category",
                                "days_to_expiry", "risk_score", "risk_level",
                                "recommended_action", "estimated_loss_inr"]}
            for b in scored[:5]
        ],
        "kpis": {
            "total_batches":       len(scored),
            "total_loss_inr":      total_loss,
            "potential_saved_inr": potential_saved,
            "actions_taken_today": today_actions,
            "transfers_today":     today_transfers,
            "critical_pct":        round(risk_dist["Critical"] / len(scored) * 100) if scored else 0,
        }
    })


# ─────────────────────────────────────────────
# EXPIRY CALENDAR
# ─────────────────────────────────────────────
@app.route("/api/expiry/calendar", methods=["GET"])
def expiry_calendar():
    store_id = _get_store_id()
    _, batches = get_batches(store_id)
    scored   = score_all_batches(batches)
    from datetime import timedelta
    today    = datetime.now().date()
    calendar = {}
    for i in range(14):
        day = (today + timedelta(days=i)).isoformat()
        calendar[day] = []
    for b in scored:
        if b["expiry_date"] in calendar:
            calendar[b["expiry_date"]].append({
                "batch_id":           b["batch_id"],
                "matnr":              b.get("matnr", ""),
                "product_name":       b["product_name"],
                "category":           b["category"],
                "risk_level":         b["risk_level"],
                "risk_score":         b["risk_score"],
                "stock_qty":          b["stock_qty"],
                "recommended_action": b["recommended_action"]
            })
    result = [{"date": k, "batches": v, "count": len(v)} for k, v in sorted(calendar.items())]
    return jsonify({"calendar": result})


# ─────────────────────────────────────────────
# SUMMARY
# ─────────────────────────────────────────────
@app.route("/api/summary", methods=["GET"])
def get_summary():
    store_id = _get_store_id()
    _, batches = get_batches(store_id)
    scored   = score_all_batches(batches)
    total_loss = round(sum(b["estimated_loss_inr"] for b in scored), 2)
    return jsonify({
        "total_batches":            len(scored),
        "critical_count":           sum(1 for b in scored if b["risk_level"] == "Critical"),
        "high_count":               sum(1 for b in scored if b["risk_level"] == "High"),
        "medium_count":             sum(1 for b in scored if b["risk_level"] == "Medium"),
        "low_count":                sum(1 for b in scored if b["risk_level"] == "Low"),
        "total_estimated_loss_inr": total_loss,
        "actions_taken_today":      len(action_log),
        "top_risk_batches":         scored[:3]
    })


if __name__ == "__main__":
    app.run(debug=True, port=5000)
