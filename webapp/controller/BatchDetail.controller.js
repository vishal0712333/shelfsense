sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/m/Dialog",
    "sap/m/Button",
    "sap/m/TextArea",
    "sap/m/Text",
    "sap/m/VBox",
    "sap/m/Select",
    "sap/ui/core/Item",
    "expiry/app/formatter/formatter"
], function (Controller, MessageToast, MessageBox, Dialog, Button, TextArea, Text, VBox, Select, Item, formatter) {
    "use strict";

    var API_BASE = "http://localhost:5000/api";

    var ACTIONS = [
        "Shelf Prioritization",
        "Markdown 20%",
        "Markdown 30%",
        "Markdown 40%",
        "Donation Trigger",
        "Replenishment Freeze",
        "Dynamic Pricing",
        "Cold Chain Alert",
        "Loyalty App Push",
        "Waste Log"
    ];

    return Controller.extend("expiry.app.controller.BatchDetail", {

        formatter: formatter,
        _batchData: null,

        onInit: function () {
            var oRouter = this.getOwnerComponent().getRouter();
            oRouter.getRoute("batchDetail").attachPatternMatched(this._onRouteMatched, this);
        },

        _onRouteMatched: function (oEvent) {
            var sBatchId = oEvent.getParameter("arguments").batchId;
            // Load full batch list for prev/next navigation
            fetch(API_BASE + "/batches")
                .then(function (res) { return res.json(); })
                .then(function (data) {
                    this._allBatches = data.batches || [];
                    this._currentIndex = this._allBatches.findIndex(function (b) {
                        return b.batch_id === sBatchId;
                    });
                    this._updateNavButtons();
                    this._loadBatch(sBatchId);
                }.bind(this))
                .catch(function () { this._loadBatch(sBatchId); }.bind(this));
        },

        _updateNavButtons: function () {
            var oView = this.getView();
            var n = this._allBatches.length;
            var i = this._currentIndex;
            if (!oView || n === 0) return;
            oView.byId("prevBatchBtn").setEnabled(i > 0);
            oView.byId("nextBatchBtn").setEnabled(i < n - 1);
            oView.byId("batchPositionText").setText((i + 1) + " / " + n);
        },

        onPrevBatch: function () {
            if (this._currentIndex > 0) {
                this._currentIndex--;
                var sBatchId = this._allBatches[this._currentIndex].batch_id;
                this._updateNavButtons();
                this._loadBatch(sBatchId);
            }
        },

        onNextBatch: function () {
            if (this._currentIndex < this._allBatches.length - 1) {
                this._currentIndex++;
                var sBatchId = this._allBatches[this._currentIndex].batch_id;
                this._updateNavButtons();
                this._loadBatch(sBatchId);
            }
        },

        _loadBatch: function (sBatchId) {
            var oView = this.getView();
            fetch(API_BASE + "/batch/" + sBatchId)
                .then(function (res) { return res.json(); })
                .then(function (b) {
                    this._batchData = b;

                    // Update all three title slots (expanded, snapped, generic)
                    var sTitleText = b.product_name;
                    var sBatchText = "Batch: " + b.batch_id + " · " + b.category;
                    oView.byId("productTitle").setText(sTitleText);
                    var oExp = oView.byId("productTitleExpanded");
                    if (oExp) { oExp.setText(sTitleText); }
                    var oSnap = oView.byId("productTitleSnapped");
                    if (oSnap) { oSnap.setText(sTitleText); }
                    oView.byId("batchIdText").setText(sBatchText);

                    // Risk score
                    var sState = formatter.riskStateColor(b.risk_level);
                    oView.byId("riskStatus").setText(b.risk_level + "  " + b.risk_score + " / 100");
                    oView.byId("riskStatus").setState(sState);
                    var oRiskSnap = oView.byId("riskStatusSnapped");
                    if (oRiskSnap) { oRiskSnap.setText(b.risk_level + " · " + b.risk_score); oRiskSnap.setState(sState); }
                    oView.byId("scoreTitle").setText(b.risk_score);
                    oView.byId("scoreTitle").setState(sState);
                    oView.byId("riskProgress").setPercentValue(b.risk_score);
                    oView.byId("riskProgress").setDisplayValue("");
                    oView.byId("riskProgress").setState(sState);

                    // Cold chain — show reason from scorer
                    oView.byId("coldChainBanner").setVisible(b.cold_chain_breach === true);
                    if (b.cold_chain_breach) {
                        oView.byId("coldChainBanner").setText(b.action_reason || "Cold chain breach detected.");
                    }

                    // Action deadline countdown for urgent batches
                    var oDeadline = oView.byId("deadlineBox");
                    if (b.action_urgency === "Immediate" || b.action_urgency === "Today") {
                        var now = new Date();
                        var endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 0);
                        var diffMs = endOfDay - now;
                        var diffH = Math.floor(diffMs / 3600000);
                        var diffM = Math.floor((diffMs % 3600000) / 60000);
                        oView.byId("deadlineText").setText(diffH + "h " + diffM + "m remaining today");
                        oDeadline.setVisible(true);
                    } else {
                        oDeadline.setVisible(false);
                    }

                    // Expiry info
                    oView.byId("expiryDate").setText(b.expiry_date);
                    oView.byId("daysStatus").setText(b.days_to_expiry + " days");
                    oView.byId("daysStatus").setState(b.days_to_expiry <= 2 ? "Error" : b.days_to_expiry <= 5 ? "Warning" : "None");
                    oView.byId("deliveryDate").setText(b.delivery_date || "—");
                    oView.byId("supplierSla").setText(b.supplier_sla_days ? b.supplier_sla_days + " days" : "—");
                    var fTemp = parseFloat(b.temperature_log_avg);
                    if (!isNaN(fTemp)) {
                        oView.byId("tempStatus").setText(fTemp.toFixed(1) + " °C");
                        oView.byId("tempStatus").setState(b.cold_chain_breach ? "Error" : fTemp > 20 ? "Warning" : "Success");
                    } else {
                        oView.byId("tempStatus").setText("—");
                        oView.byId("tempStatus").setState("None");
                    }

                    // Stock info
                    oView.byId("stockQty").setText(b.stock_qty + " units");
                    oView.byId("avgSales").setText(b.avg_daily_sales + " units/day");
                    oView.byId("projSold").setText(b.projected_units_sold + " units");
                    oView.byId("projSold").setState(b.projected_units_expired > 0 ? "Warning" : "Success");
                    oView.byId("unitsAtRisk").setText(b.projected_units_expired + " units");

                    // Financial
                    oView.byId("costPrice").setText("₹" + b.cost_price);
                    oView.byId("retailPrice").setText("₹" + b.retail_price);
                    oView.byId("estimatedLoss").setText("₹" + parseFloat(b.estimated_loss_inr).toLocaleString("en-IN"));

                    // ── Donation financial comparison ─────────────────────
                    var bIsDonation = b.recommended_action === "Donation Trigger";
                    oView.byId("donationFinanceBox").setVisible(bIsDonation);
                    if (bIsDonation) {
                        var nCostSaved  = parseFloat(b.estimated_loss_inr);
                        var nTaxBenefit = Math.round(b.projected_units_expired * b.retail_price * 0.25);
                        var nTotal      = nCostSaved + nTaxBenefit;
                        oView.byId("donSaveCost").setText("₹" + nCostSaved.toLocaleString("en-IN"));
                        oView.byId("donTaxSaving").setText("₹" + nTaxBenefit.toLocaleString("en-IN"));
                        oView.byId("donTotalBenefit").setText("₹" + nTotal.toLocaleString("en-IN"));
                    }

                    // ── Dynamic pricing curve ─────────────────────────────
                    var bShowPricing = b.recommended_action.includes("Markdown") ||
                                       b.recommended_action === "Dynamic Pricing";
                    oView.byId("pricingCurveBox").setVisible(bShowPricing);
                    if (bShowPricing) {
                        var oRows = oView.byId("pricingCurveRows");
                        oRows.destroyItems();
                        var nRetail  = parseFloat(b.retail_price);
                        var nDays    = b.days_to_expiry;
                        var aSteps   = [];
                        // Generate price steps: reduce 5% every 2 days
                        for (var d = nDays; d >= 0; d -= 2) {
                            var pct = Math.min(40, Math.round((nDays - d) / 2) * 5);
                            var price = (nRetail * (1 - pct / 100)).toFixed(2);
                            aSteps.push({ day: d, pct: pct, price: price });
                        }
                        aSteps.forEach(function (step) {
                            var sColor = step.pct >= 30 ? "#dc2626" : step.pct >= 15 ? "#ea580c" : "#15803d";
                            oRows.addItem(new sap.m.HBox({
                                justifyContent: "SpaceBetween",
                                alignItems: "Center",
                                style: "padding:0.18rem 0;border-bottom:1px solid #dbeafe",
                                items: [
                                    new sap.m.Text({ text: step.day + " day" + (step.day !== 1 ? "s" : "") + " left",
                                        style: "font-size:0.8rem;color:#374151;min-width:90px" }),
                                    new sap.m.Text({ text: step.pct + "% off",
                                        style: "font-size:0.78rem;color:" + sColor + ";font-weight:700;min-width:60px" }),
                                    new sap.m.Text({ text: "₹" + step.price,
                                        style: "font-size:0.82rem;font-weight:700;color:#1d4ed8" })
                                ]
                            }));
                        });
                    }

                    // ── Loyalty Push preview ──────────────────────────────
                    var bIsLoyalty = b.recommended_action === "Loyalty App Push";
                    oView.byId("loyaltyPanel").setVisible(bIsLoyalty);
                    if (bIsLoyalty) {
                        var nDiscount = Math.round((1 - b.sell_through_pct / 100) * 30);
                        nDiscount = Math.max(10, Math.min(30, nDiscount));
                        oView.byId("pushTitle").setText("🛒 " + nDiscount + "% off — " + b.product_name);
                        oView.byId("pushBody").setText(
                            "Grab " + b.product_name + " at " + nDiscount + "% off today at FreshMart Koramangala. " +
                            "Best before " + b.expiry_date + ". Limited stock — " + b.stock_qty + " units available."
                        );
                        oView.byId("pushAudience").setText("Sending to 850 loyalty members near Koramangala");
                    }

                    // ── Batch status badge ────────────────────────────────
                    var oApproved = JSON.parse(sessionStorage.getItem("shelfsense_approved") || "{}");
                    var oBadge = oView.byId("batchStatusBadge");
                    if (oApproved[b.batch_id]) {
                        oBadge.setText("Actioned");
                        oBadge.setState("Success");
                    } else {
                        oBadge.setText("Pending");
                        oBadge.setState("Warning");
                    }

                    // Action recommendation
                    oView.byId("actionTitle").setText(b.recommended_action);
                    oView.byId("actionReason").setText(b.action_reason);
                    oView.byId("actionIcon").setSrc(formatter.actionIcon(b.recommended_action));
                    // Urgency
                    oView.byId("urgencyStatus").setText(b.action_urgency);
                    oView.byId("urgencyStatus").setState(formatter.urgencyColor(b.action_urgency));

                    // Sell-through KPI in header
                    var oStKpi = oView.byId("sellThroughKpi");
                    if (oStKpi) {
                        oStKpi.setText(b.sell_through_pct + "%");
                        oStKpi.setState(b.sell_through_pct >= 70 ? "Success" : b.sell_through_pct >= 40 ? "Warning" : "Error");
                    }

                    // Alternatives rejected
                    var oList = oView.byId("alternativesList");
                    oList.destroyItems ? oList.destroyItems() : oList.removeAllItems();
                    var alts = b.alternatives_rejected || [];
                    alts.forEach(function (alt) {
                        oList.addItem(new Text({
                            text: "✗  " + alt,
                            wrapping: true
                        }).addStyleClass("sapUiTinyMarginBottom"));
                    });

                    // Score breakdown
                    var bd = b.score_breakdown || {};
                    var subScoreState = function(s) {
                        if (s >= 70) return "Error";
                        if (s >= 40) return "Warning";
                        if (s > 0)   return "None";
                        return "Success";
                    };
                    oView.byId("daysSubScore").setText(bd.days_sub_score + " / 100");
                    oView.byId("daysSubScore").setState(subScoreState(bd.days_sub_score));
                    oView.byId("daysContribution").setText("+" + bd.days_contribution + " pts");
                    oView.byId("daysBreakdownBar").setPercentValue(bd.days_sub_score || 0);

                    oView.byId("sellSubScore").setText(bd.sell_through_sub_score + " / 100");
                    oView.byId("sellSubScore").setState(subScoreState(bd.sell_through_sub_score));
                    oView.byId("sellContribution").setText("+" + bd.sell_contribution + " pts");
                    oView.byId("sellBreakdownBar").setPercentValue(bd.sell_through_sub_score || 0);

                    oView.byId("coldSubScore").setText(bd.cold_chain_sub_score + " / 100");
                    oView.byId("coldSubScore").setState(bd.cold_chain_sub_score > 0 ? "Error" : "Success");
                    oView.byId("coldContribution").setText("+" + bd.cold_contribution + " pts");
                    oView.byId("coldBreakdownBar").setPercentValue(bd.cold_chain_sub_score || 0);

                    oView.byId("slaSubScore").setText(bd.sla_sub_score + " / 100");
                    oView.byId("slaSubScore").setState(bd.sla_sub_score > 0 ? "Warning" : "Success");
                    oView.byId("slaContribution").setText("+" + bd.sla_contribution + " pts");
                    oView.byId("slaBreakdownBar").setPercentValue(bd.sla_sub_score || 0);

                    oView.byId("formulaStrip").setText(
                        "Final score = (" + bd.days_sub_score + "×45%) + (" +
                        bd.sell_through_sub_score + "×35%) + (" +
                        bd.cold_chain_sub_score + "×12%) + (" +
                        bd.sla_sub_score + "×8%) = " + b.risk_score + " / 100  →  " + b.risk_level
                    );

                    // Dynamic approve button
                    var oApprove = oView.byId("approveBtn");
                    if (b.recommended_action === "Donation Trigger") {
                        oApprove.setText("Donate Now");
                        oApprove.setIcon("sap-icon://heart");
                        oApprove.setType("Emphasized");
                    } else {
                        oApprove.setText("Approve Recommendation");
                        oApprove.setIcon("sap-icon://accept");
                        oApprove.setType("Accept");
                    }

                    // Hide approve if monitor only
                    oView.byId("approveBtn").setVisible(b.recommended_action !== "Monitor");
                    oView.byId("actionConfirmMsg").setVisible(false);

                }.bind(this))
                .catch(function (err) {
                    MessageBox.error("Failed to load batch: " + err.message);
                });
        },

        onNavBack: function () {
            var oRouter = this.getOwnerComponent().getRouter();
            oRouter.navTo("dashboard");
        },

        onApprove: function () {
            var b = this._batchData;
            if (!b) return;

            // Donation Trigger → navigate to full donation flow
            if (b.recommended_action === "Donation Trigger") {
                this.getOwnerComponent().getRouter().navTo("donation", { batchId: b.batch_id });
                return;
            }

            MessageBox.confirm(
                "Approve '" + b.recommended_action + "' for " + b.product_name + "?\n\nThis will be logged and executed in S/4HANA.",
                {
                    title: "Confirm Action",
                    onClose: function (sResult) {
                        if (sResult === MessageBox.Action.OK) {
                            fetch(API_BASE + "/batch/" + b.batch_id + "/approve", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ action: b.recommended_action, approved_by: "store_manager" })
                            }).then(function () {
                                var oView = this.getView();
                                var oMsg = oView.byId("actionConfirmMsg");
                                oMsg.setText("✓ Action '" + b.recommended_action + "' approved and logged.");
                                oMsg.setVisible(true);
                                oView.byId("approveBtn").setEnabled(false);
                                oView.byId("approveBtn").setText("Approved");

                                // Update status badge
                                oView.byId("batchStatusBadge").setText("Actioned");
                                oView.byId("batchStatusBadge").setState("Success");

                                // Persist in session
                                var oApproved = JSON.parse(sessionStorage.getItem("shelfsense_approved") || "{}");
                                oApproved[b.batch_id] = true;
                                sessionStorage.setItem("shelfsense_approved", JSON.stringify(oApproved));

                                // Reorder suggestion after Replenishment Freeze
                                if (b.recommended_action === "Replenishment Freeze") {
                                    var nDaysToSell = b.stock_qty > 0 && b.avg_daily_sales > 0
                                        ? Math.ceil(b.stock_qty / b.avg_daily_sales) : 14;
                                    oView.byId("reorderSuggestion").setText(
                                        "Freeze approved. At current sales of " + b.avg_daily_sales +
                                        " units/day, stock will clear in ~" + nDaysToSell +
                                        " days. Reorder can resume around " +
                                        new Date(Date.now() + nDaysToSell * 86400000)
                                            .toLocaleDateString("en-IN", { day:"2-digit", month:"short" }) + "."
                                    );
                                    oView.byId("reorderSuggestion").setVisible(true);
                                }
                            }.bind(this));
                        }
                    }.bind(this)
                }
            );
        },

        onOverride: function () {
            var b = this._batchData;
            if (!b) return;

            var oSelect = new Select({ width: "100%" });
            ACTIONS.forEach(function (a) {
                oSelect.addItem(new Item({ key: a, text: a }));
            });

            var oReason = new TextArea({
                placeholder: "Enter reason for override (mandatory)",
                width: "100%",
                rows: 3
            });

            var oDialog = new Dialog({
                title: "Override AI Recommendation",
                content: [
                    new sap.m.VBox({
                        items: [
                            new sap.m.Label({ text: "Select Override Action:", labelFor: oSelect }),
                            oSelect,
                            new sap.m.Label({ text: "Reason:", labelFor: oReason, class: "sapUiSmallMarginTop" }),
                            oReason
                        ],
                        class: "sapUiSmallMargin"
                    })
                ],
                beginButton: new Button({
                    text: "Submit Override",
                    type: "Attention",
                    press: function () {
                        var sReason = oReason.getValue().trim();
                        if (!sReason) {
                            MessageToast.show("Reason is mandatory for override.");
                            return;
                        }
                        fetch(API_BASE + "/batch/" + b.batch_id + "/override", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                original_action: b.recommended_action,
                                override_action: oSelect.getSelectedKey(),
                                reason: sReason,
                                approved_by: "store_manager"
                            })
                        }).then(function () {
                            MessageToast.show("Override submitted: " + oSelect.getSelectedKey());
                            oDialog.close();
                        });
                    }
                }),
                endButton: new Button({ text: "Cancel", press: function () { oDialog.close(); } })
            });

            this.getView().addDependent(oDialog);
            oDialog.open();
        },

        onMarkWaste: function () {
            var b = this._batchData;
            if (!b) return;
            MessageBox.confirm(
                "Mark batch " + b.batch_id + " (" + b.product_name + ") as waste?\n\nThis action will be logged.",
                {
                    title: "Confirm Waste Log",
                    actions: [MessageBox.Action.YES, MessageBox.Action.NO],
                    onClose: function (sResult) {
                        if (sResult === MessageBox.Action.YES) {
                            fetch(API_BASE + "/batch/" + b.batch_id + "/approve", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ action: "Waste Log", approved_by: "store_manager", note: "Manually marked as waste" })
                            }).then(function () {
                                MessageToast.show("Batch marked as waste and logged.");
                            });
                        }
                    }
                }
            );
        },

        onPrintLabel: function () {
            var b = this._batchData;
            if (!b) return;

            var sAction = b.recommended_action;
            var sNewPrice = "";
            var sLabelType = "SHELF LABEL";
            if (sAction.includes("Markdown")) {
                var pct = parseInt(sAction.replace(/[^0-9]/g, "")) || 20;
                var discounted = (b.retail_price * (1 - pct / 100)).toFixed(2);
                sNewPrice = "NOW ₹" + discounted + " (was ₹" + b.retail_price + ")";
                sLabelType = "MARKDOWN LABEL — " + pct + "% OFF";
            } else if (sAction === "Donation Trigger") {
                sLabelType = "DONATION — DO NOT SELL";
            }

            var sHtml = [
                "<html><head><title>Shelf Label</title>",
                "<style>",
                "  body{font-family:Arial,sans-serif;padding:20px;max-width:400px;margin:auto}",
                "  .label{border:3px solid #dc2626;border-radius:12px;padding:20px;text-align:center}",
                "  .type{font-size:11px;font-weight:700;color:#dc2626;letter-spacing:2px;text-transform:uppercase;margin-bottom:8px}",
                "  .name{font-size:22px;font-weight:800;color:#0d1f3c;margin-bottom:4px}",
                "  .batch{font-size:11px;color:#64748b;margin-bottom:12px;font-family:monospace}",
                "  .price{font-size:28px;font-weight:800;color:#dc2626;margin:10px 0}",
                "  .expiry{font-size:13px;color:#475569;margin-top:10px}",
                "  .footer{font-size:10px;color:#94a3b8;margin-top:16px;border-top:1px solid #e2e8f0;padding-top:8px}",
                "</style></head><body>",
                "<div class='label'>",
                "  <div class='type'>" + sLabelType + "</div>",
                "  <div class='name'>" + b.product_name + "</div>",
                "  <div class='batch'>" + b.batch_id + " | " + b.category + "</div>",
                sNewPrice ? "  <div class='price'>" + sNewPrice + "</div>" : "",
                "  <div class='expiry'>Best Before: <strong>" + b.expiry_date + "</strong></div>",
                "  <div class='expiry'>Stock: <strong>" + b.stock_qty + " units</strong></div>",
                "  <div class='footer'>Generated by ShelfSense AI | FreshMart Koramangala</div>",
                "</div></body></html>"
            ].join("");

            var oWin = window.open("", "_blank", "width=480,height=400");
            oWin.document.write(sHtml);
            oWin.document.close();
            oWin.focus();
            oWin.print();
        }
    });
});
