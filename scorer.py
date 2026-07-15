from datetime import datetime

# Markdown window per category (days before expiry within which markdown makes sense)
MARKDOWN_WINDOW = {
    "Dairy": 4,
    "Meat": 3,
    "Seafood": 2,
    "Fresh Produce": 3,
    "Beverages": 7,
    "Bakery": 2,
    "Deli": 4,
}

# Store transfer window — days remaining where transferring to a higher-demand store makes sense
TRANSFER_WINDOW = {
    "Dairy": 5,
    "Meat": 4,
    "Seafood": 3,
    "Fresh Produce": 5,
    "Beverages": 14,
    "Bakery": 3,
    "Deli": 6,
}


def _score_days_to_expiry(days):
    if days <= 0:    return 100
    elif days == 1:  return 95
    elif days == 2:  return 85
    elif days == 3:  return 75
    elif days <= 5:  return 60
    elif days <= 7:  return 45
    elif days <= 10: return 30
    elif days <= 14: return 15
    else:            return 5


def _score_sell_through(stock_qty, projected_sold):
    if stock_qty == 0:
        return 0
    sell_through_rate = min(projected_sold / stock_qty, 1.0)
    if sell_through_rate >= 1.0:    return 0
    elif sell_through_rate >= 0.85: return 10
    elif sell_through_rate >= 0.70: return 25
    elif sell_through_rate >= 0.50: return 45
    elif sell_through_rate >= 0.30: return 65
    else:                           return 85


def calculate_risk_score(batch):
    days_score = _score_days_to_expiry(batch["days_to_expiry"])
    sell_score = _score_sell_through(batch["stock_qty"], batch["projected_units_sold"])

    raw_score = days_score * 0.55 + sell_score * 0.45

    breakdown = {
        "days_sub_score":         days_score,
        "sell_through_sub_score": sell_score,
        "days_weight":            "55%",
        "sell_through_weight":    "45%",
        "days_contribution":      round(days_score * 0.55, 1),
        "sell_contribution":      round(sell_score * 0.45, 1),
    }
    return min(100, round(raw_score)), breakdown


def get_risk_level(score):
    if score >= 65:   return "Critical"
    elif score >= 45: return "High"
    elif score >= 20: return "Medium"
    else:             return "Low"


def get_recommended_action(batch, score):
    category   = batch["category"]
    days       = batch["days_to_expiry"]
    stock_qty  = batch.get("stock_qty", 0)
    avg_daily  = batch.get("avg_daily_sales", 0)
    projected_expired = batch.get("projected_units_expired", 0)
    markdown_response = batch.get("last_markdown_response_rate", 0.5)

    sell_through_pct = round(min(batch.get("projected_units_sold", 0) / stock_qty, 1.0) * 100) if stock_qty else 0

    markdown_window  = MARKDOWN_WINDOW.get(category, 3)
    transfer_window  = TRANSFER_WINDOW.get(category, 5)

    # Store transfer — excess stock with enough days remaining to make transit worthwhile
    if projected_expired > 5 and days > markdown_window and days <= transfer_window:
        return {
            "action": "Store Transfer",
            "reason": (
                f"{projected_expired} units projected unsold. "
                f"Transfer to a higher-demand store before the markdown window opens. "
                f"{days}d remaining — enough time for intra-store logistics. "
                f"Preserves full margin vs a {markdown_window}d markdown."
            ),
            "urgency": "Today" if days <= transfer_window - 1 else "This week",
            "alternatives_rejected": [
                "Markdown not yet needed — transfer preserves margin while time allows",
                "Monitor rejected — without action, stock will require deeper markdown later"
            ]
        }

    # Markdown window — good response rate
    if days <= markdown_window and projected_expired > 0:
        if markdown_response >= 0.65:
            discount = 20 if score < 55 else 30 if score < 63 else 40
            return {
                "action": f"Markdown {discount}%",
                "reason": (
                    f"{projected_expired} units at risk ({sell_through_pct}% projected sell-through). "
                    f"Historical markdown response rate is {int(markdown_response*100)}% for this product — "
                    f"a {discount}% discount should move stock within {days}d window. "
                    f"Est. revenue saved vs waste: ₹{round(projected_expired * batch.get('retail_price', 0) * (1 - discount/100)):,}."
                ),
                "urgency": "Today" if score >= 70 else "This week",
                "alternatives_rejected": [
                    "Transfer too late — not enough time for store logistics",
                    f"Higher discount not needed — {int(markdown_response*100)}% response rate justifies {discount}%"
                ]
            }
        else:
            return {
                "action": "Loyalty App Push",
                "reason": (
                    f"{projected_expired} units at risk. Markdown response rate is low ({int(markdown_response*100)}%) "
                    f"— a blanket discount is unlikely to move stock. Push a targeted loyalty offer to "
                    f"{category} buyers to generate demand within the {days}d window. "
                    f"Loyalty redemption typically shows 2× conversion vs generic markdown."
                ),
                "urgency": "Today",
                "alternatives_rejected": [
                    f"Markdown skipped — only {int(markdown_response*100)}% historical response rate",
                    f"Transfer too late — only {days}d remaining"
                ]
            }

    # Replenishment freeze — overstock with enough days, stop incoming orders
    if projected_expired > 10 and days > markdown_window:
        return {
            "action": "Replenishment Freeze",
            "reason": (
                f"{projected_expired} units projected unsold with {days}d remaining. "
                f"Do not reorder — existing stock already exceeds projected demand. "
                f"Avg sales {avg_daily}/day × {days}d = {round(avg_daily * days)} units capacity, "
                f"but {batch['stock_qty']} units in stock."
            ),
            "urgency": "This week",
            "alternatives_rejected": [
                "Markdown not yet needed — enough time remains for natural sell-through",
                "New stock order would compound the overstock problem"
            ]
        }

    # Dynamic pricing — moderate risk
    if score >= 31 and projected_expired > 0:
        return {
            "action": "Dynamic Pricing",
            "reason": (
                f"{projected_expired} units at moderate risk ({sell_through_pct}% sell-through). "
                f"Apply gradual price reduction tied to days remaining — reduce by 5% every 2 days. "
                f"Preserves margin vs a fixed markdown while still stimulating demand."
            ),
            "urgency": "This week",
            "alternatives_rejected": [
                "Flat markdown too aggressive — dynamic pricing preserves margin for products with >3d left",
                "Transfer not justified — moderate risk does not warrant logistics cost"
            ]
        }

    # Shelf prioritisation — low risk, FEFO
    if projected_expired > 0:
        return {
            "action": "Shelf Prioritization",
            "reason": (
                f"{projected_expired} units projected unsold. Move to front of shelf (FEFO). "
                f"Avg daily sales {avg_daily} units/day — enough time to sell through if visibility improved. "
                f"No markdown needed yet at {sell_through_pct}% projected sell-through."
            ),
            "urgency": "This week",
            "alternatives_rejected": [
                "Markdown not yet needed — sell-through rate suggests natural sales will clear stock with better placement",
                "Transfer not cost-effective — risk is low"
            ]
        }

    return {
        "action": "Monitor",
        "reason": (
            f"Low risk. {sell_through_pct}% projected sell-through with {days}d remaining. "
            f"Avg daily sales {avg_daily} units/day is sufficient to clear stock before expiry."
        ),
        "urgency": "None",
        "alternatives_rejected": []
    }


def get_estimated_loss(batch):
    expired = batch.get("projected_units_expired", 0)
    return round(expired * batch.get("cost_price", 0), 2)


def score_all_batches(batches):
    results = []
    for batch in batches:
        score, breakdown = calculate_risk_score(batch)
        level            = get_risk_level(score)
        recommendation   = get_recommended_action(batch, score)
        estimated_loss   = get_estimated_loss(batch)

        sell_through_pct = 0
        if batch["stock_qty"] > 0:
            sell_through_pct = round(min(batch["projected_units_sold"] / batch["stock_qty"], 1.0) * 100)

        results.append({
            "batch_id":                batch["batch_id"],
            "matnr":                   batch.get("matnr", ""),
            "product_name":            batch["product_name"],
            "category":                batch["category"],
            "expiry_date":             batch["expiry_date"],
            "days_to_expiry":          batch["days_to_expiry"],
            "stock_qty":               batch["stock_qty"],
            "avg_daily_sales":         batch["avg_daily_sales"],
            "projected_units_sold":    batch["projected_units_sold"],
            "projected_units_expired": batch["projected_units_expired"],
            "sell_through_pct":        sell_through_pct,
            "cost_price":              batch["cost_price"],
            "retail_price":            batch["retail_price"],
            "risk_score":              score,
            "risk_level":              level,
            "score_breakdown":         breakdown,
            "recommended_action":      recommendation["action"],
            "action_reason":           recommendation["reason"],
            "action_urgency":          recommendation["urgency"],
            "alternatives_rejected":   recommendation.get("alternatives_rejected", []),
            "estimated_loss_inr":      estimated_loss,
            "delivery_date":           batch.get("delivery_date", ""),
            "last_markdown_response_rate": batch.get("last_markdown_response_rate", 0),
        })
    results.sort(key=lambda x: x["risk_score"], reverse=True)
    return results
