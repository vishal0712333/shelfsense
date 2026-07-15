sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/ui/core/HTML",
    "expiry/app/formatter/formatter"
], function (Controller, JSONModel, MessageToast, HTML, formatter) {
    "use strict";

    var API_BASE = "http://localhost:5000/api";

    var ROWS = [
        { label: "Category",        key: "category",               type: "text" },
        { label: "Expiry Date",     key: "expiry_date",            type: "text" },
        { label: "Days Left",       key: "days_to_expiry",         type: "days" },
        { label: "Stock (units)",   key: "stock_qty",              type: "text" },
        { label: "Risk Score",      key: "risk_score",             type: "score" },
        { label: "Risk Level",      key: "risk_level",             type: "level" },
        { label: "Sell-Through",    key: "sell_through_pct",       type: "pct" },
        { label: "Units at Risk",   key: "projected_units_expired",type: "units" },
        { label: "Est. Loss",       key: "estimated_loss_inr",     type: "inr" },
        { label: "AI Action",       key: "recommended_action",     type: "action" },
        { label: "Urgency",         key: "action_urgency",         type: "urgency" },
        { label: "Cold Chain",      key: "cold_chain_breach",      type: "bool" }
    ];

    function _val(row, b) {
        var v = b[row.key];
        var text = "", color = "#374151", bg = "#ffffff", bold = false;
        switch (row.type) {
            case "text":    text = v || "—"; break;
            case "days":
                text = v + " d";
                color = v <= 0 ? "#6b7280" : v <= 2 ? "#dc2626" : v <= 5 ? "#ea580c" : "#15803d";
                bold = true; break;
            case "score":
                text = v + " / 100";
                color = v >= 65 ? "#dc2626" : v >= 45 ? "#ea580c" : "#15803d";
                bold = true; break;
            case "level":
                text = v;
                color = v==="Critical"?"#dc2626":v==="High"?"#ea580c":v==="Medium"?"#2563eb":"#15803d";
                bold = true; break;
            case "pct":
                text = v + "%";
                color = v >= 70 ? "#15803d" : v >= 40 ? "#ea580c" : "#dc2626"; break;
            case "units":
                text = v + " units";
                color = v === 0 ? "#15803d" : v > 20 ? "#dc2626" : "#ea580c"; break;
            case "inr":
                text = "₹" + parseFloat(v).toLocaleString("en-IN");
                color = v === 0 ? "#15803d" : "#dc2626"; bold = true; break;
            case "action":
                text = v; bold = true; break;
            case "urgency":
                text = v;
                color = v==="Immediate"?"#dc2626":v==="Today"?"#ea580c":v==="This week"?"#2563eb":"#15803d"; break;
            case "bool":
                text = v ? "⚠ Breach" : "✓ OK";
                color = v ? "#dc2626" : "#15803d"; bold = true; break;
        }
        return { text: text, color: color, bg: bg, bold: bold };
    }

    function _bestIndex(row, aBatches) {
        var aVals = aBatches.map(function (b) { return b[row.key]; });
        if (["days", "score", "pct"].includes(row.type)) {
            var mx = Math.max.apply(null, aVals.filter(function(v){ return v !== undefined; }));
            return aVals.indexOf(mx);
        }
        if (["units", "inr"].includes(row.type)) {
            var mn = Math.min.apply(null, aVals.filter(function(v){ return v !== undefined; }));
            return aVals.indexOf(mn);
        }
        return -1;
    }

    return Controller.extend("expiry.app.controller.Compare", {

        formatter: formatter,
        _batches: [],

        onInit: function () {
            this.getView().setModel(new JSONModel({}), "compareModel");
            this.getOwnerComponent().getRouter().getRoute("compare")
                .attachPatternMatched(this._onRouteMatched, this);
        },

        _onRouteMatched: function () {
            this._loadBatchList();
        },

        _loadBatchList: function () {
            var self = this;
            fetch(API_BASE + "/batches")
                .then(function (r) { return r.json(); })
                .then(function (data) {
                    self._batches = data.batches;
                    ["sel1","sel2","sel3"].forEach(function (id, idx) {
                        var oSel = self.getView().byId(id);
                        oSel.destroyItems();
                        oSel.addItem(new sap.ui.core.Item({ key: "", text: idx === 2 ? "— None —" : "— Select —" }));
                        data.batches.forEach(function (b) {
                            oSel.addItem(new sap.ui.core.Item({
                                key: b.batch_id,
                                text: b.batch_id + " · " + b.product_name + " (" + b.risk_level + " " + b.risk_score + ")"
                            }));
                        });
                    });
                });
        },

        onCompare: function () {
            var self = this;
            var aIds = ["sel1","sel2","sel3"].map(function (id) {
                return self.getView().byId(id).getSelectedKey();
            }).filter(Boolean);

            if (aIds.length < 2) {
                MessageToast.show("Please select at least 2 batches to compare.");
                return;
            }

            var aBatches = aIds.map(function (id) {
                return self._batches.find(function (b) { return b.batch_id === id; });
            }).filter(Boolean);

            this._renderComparison(aBatches);
        },

        _renderComparison: function (aBatches) {
            var oContainer = this.getView().byId("compareGrid");
            oContainer.destroyItems();

            var LEVEL_COLOR = {
                "Critical": "#dc2626", "High": "#ea580c",
                "Medium": "#2563eb",   "Low":  "#16a34a"
            };
            var LEVEL_BG = {
                "Critical": "#fff1f2", "High": "#fff7ed",
                "Medium":   "#eff6ff", "Low":  "#f0fdf4"
            };

            function cellStyle(row, b, iBest, bIdx) {
                var v = b[row.key];
                var text = "", color = "#374151", bold = false;
                switch (row.type) {
                    case "text":    text = v || "—"; break;
                    case "days":    text = v + " d"; color = v <= 0 ? "#9ca3af" : v <= 2 ? "#dc2626" : v <= 5 ? "#ea580c" : "#16a34a"; bold = true; break;
                    case "score":   text = v + " / 100"; color = v >= 65 ? "#dc2626" : v >= 45 ? "#ea580c" : "#16a34a"; bold = true; break;
                    case "level":   text = v; color = LEVEL_COLOR[v] || "#374151"; bold = true; break;
                    case "pct":     text = v + "%"; color = v >= 70 ? "#16a34a" : v >= 40 ? "#ea580c" : "#dc2626"; break;
                    case "units":   text = v + " units"; color = v === 0 ? "#16a34a" : v > 20 ? "#dc2626" : "#ea580c"; break;
                    case "inr":     text = "₹" + parseFloat(v).toLocaleString("en-IN"); color = v === 0 ? "#16a34a" : "#dc2626"; bold = true; break;
                    case "action":  text = v; bold = true; break;
                    case "urgency": text = v; color = v==="Immediate"?"#dc2626":v==="Today"?"#ea580c":v==="This week"?"#2563eb":"#16a34a"; break;
                    case "bool":    text = v ? "⚠ Breach" : "✓ OK"; color = v ? "#dc2626" : "#16a34a"; bold = true; break;
                }
                var isBest = bIdx === iBest;
                return { text: text, color: color, bold: bold, isBest: isBest };
            }

            // Build full HTML table
            var colW = Math.floor(72 / aBatches.length);

            var sHtml = '<table style="width:100%;border-collapse:separate;border-spacing:0;font-family:inherit">';

            // Header row
            sHtml += '<thead><tr>';
            sHtml += '<th style="width:28%;padding:0.6rem 0.8rem;text-align:left;background:#f8fafc;border-bottom:2px solid #e2e8f0;font-size:0.72rem;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:0.05em;border-radius:8px 0 0 0">Field</th>';
            aBatches.forEach(function (b, i) {
                var lc = LEVEL_COLOR[b.risk_level] || "#64748b";
                var lb = LEVEL_BG[b.risk_level] || "#f8fafc";
                var radius = i === aBatches.length - 1 ? "border-radius:0 8px 0 0" : "";
                sHtml += '<th style="width:' + colW + '%;padding:0.75rem 0.6rem;text-align:center;background:' + lb + ';border-bottom:3px solid ' + lc + ';' + radius + '">';
                sHtml += '<div style="font-family:monospace;font-size:0.7rem;color:#64748b;font-weight:600">' + b.batch_id + '</div>';
                sHtml += '<div style="font-weight:800;font-size:0.9rem;color:#0d1f3c;margin-top:3px">' + b.product_name + '</div>';
                sHtml += '<div style="margin-top:5px;display:inline-block;background:' + lc + ';color:#fff;border-radius:20px;padding:2px 10px;font-size:0.72rem;font-weight:700">' + b.risk_level + ' · ' + b.risk_score + '</div>';
                sHtml += '</th>';
            });
            sHtml += '</tr></thead>';

            // Data rows
            sHtml += '<tbody>';
            ROWS.forEach(function (row, rIdx) {
                var sBg = rIdx % 2 === 0 ? "#ffffff" : "#f8fafc";

                // find best index
                var aVals = aBatches.map(function (b) { return b[row.key]; });
                var iBest = -1;
                if (["days","score","pct"].includes(row.type)) {
                    var mx = Math.max.apply(null, aVals.filter(function(v){ return v !== undefined; }));
                    iBest = aVals.indexOf(mx);
                } else if (["units","inr"].includes(row.type)) {
                    var mn = Math.min.apply(null, aVals.filter(function(v){ return v !== undefined; }));
                    iBest = aVals.indexOf(mn);
                }

                sHtml += '<tr style="background:' + sBg + '">';
                sHtml += '<td style="padding:0.55rem 0.8rem;font-size:0.8rem;font-weight:700;color:#475569;border-bottom:1px solid #f1f5f9">' + row.label + '</td>';

                aBatches.forEach(function (b, bIdx) {
                    var d = cellStyle(row, b, iBest, bIdx);
                    var cellBg   = d.isBest ? "#f0fdf4" : "transparent";
                    var cellBorder = d.isBest ? "1px solid #86efac" : "1px solid transparent";
                    sHtml += '<td style="padding:0.45rem 0.6rem;text-align:center;border-bottom:1px solid #f1f5f9">';
                    sHtml += '<span style="display:inline-block;background:' + cellBg + ';border:' + cellBorder + ';border-radius:6px;padding:3px 10px;font-size:0.83rem;font-weight:' + (d.bold ? "700" : "500") + ';color:' + d.color + '">' + d.text + '</span>';
                    sHtml += '</td>';
                });
                sHtml += '</tr>';
            });
            sHtml += '</tbody></table>';

            // Legend
            sHtml += '<div style="margin-top:10px;padding:8px 12px;background:#f0fdf4;border:1px solid #86efac;border-radius:8px;font-size:0.76rem;color:#15803d;font-weight:600">✓ Green = best value in that row</div>';

            oContainer.addItem(new HTML({
                content: '<div style="background:#ffffff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.05);padding:0">' + sHtml + '</div>'
            }));
        },

        onRefresh: function () { this._loadBatchList(); },
        onNavBack: function () { this.getOwnerComponent().getRouter().navTo("dashboard"); }
    });
});
