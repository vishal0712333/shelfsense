sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageBox",
    "sap/m/VBox",
    "sap/m/HBox",
    "sap/m/Text",
    "sap/m/ObjectStatus",
    "sap/m/ProgressIndicator",
    "expiry/app/formatter/formatter"
], function (Controller, JSONModel, MessageBox, VBox, HBox, Text, ObjectStatus, ProgressIndicator, formatter) {
    "use strict";

    var API_BASE = "http://localhost:5000/api";

    // Risk level colours for the distribution bars
    var RISK_COLORS = {
        "Critical": "#bb0000",
        "High":     "#e67e00",
        "Medium":   "#0064a0",
        "Low":      "#107e3e"
    };

    return Controller.extend("expiry.app.controller.Analytics", {

        formatter: formatter,

        onInit: function () {
            var oModel = new JSONModel({
                kpis: {}, risk_distribution: [], action_distribution: [],
                category_stats: [], top5_at_risk: [],
                suppliers: [], override_patterns: []
            });
            this.getView().setModel(oModel, "analyticsModel");
            var oRouter = this.getOwnerComponent().getRouter();
            oRouter.getRoute("analytics").attachPatternMatched(this._onRouteMatched, this);
        },

        _onRouteMatched: function () {
            this._loadAnalytics();
        },

        _loadAnalytics: function () {
            var oView = this.getView();
            fetch(API_BASE + "/analytics")
                .then(function (res) { return res.json(); })
                .then(function (data) {
                    oView.getModel("analyticsModel").setData(data);
                    this._renderRiskDist(data.risk_distribution);
                    this._renderActionDist(data.action_distribution);
                }.bind(this))
                .catch(function (err) {
                    MessageBox.error("Could not load analytics.\nMake sure api.py is running.\n\n" + err.message);
                });
        },

        _renderRiskDist: function (aData) {
            var oContainer = this.getView().byId("riskDistContainer");
            oContainer.destroyItems();
            var total = aData.reduce(function (s, r) { return s + r.count; }, 0);
            aData.forEach(function (row) {
                var pct = total > 0 ? Math.round(row.count / total * 100) : 0;
                var color = RISK_COLORS[row.level] || "#555";
                var sState = { "Critical": "Error", "High": "Warning", "Medium": "None", "Low": "Success" }[row.level] || "None";

                var oRow = new VBox({ class: "sapUiTinyMarginBottom" });

                var oHeader = new HBox({ justifyContent: "SpaceBetween", alignItems: "Center" });
                oHeader.addItem(new ObjectStatus({ text: row.level, state: sState, inverted: true }));
                oHeader.addItem(new Text({
                    text: row.count + " batch" + (row.count !== 1 ? "es" : "") + "  |  ₹" +
                        parseFloat(row.loss_inr).toLocaleString("en-IN", { maximumFractionDigits: 0 }) + " est. loss",
                    style: "font-size:0.8rem;color:#666"
                }));
                oRow.addItem(oHeader);

                var oBar = new ProgressIndicator({
                    percentValue: pct,
                    displayValue: pct + "%",
                    state: sState,
                    width: "100%",
                    class: "sapUiTinyMarginTop"
                });
                oRow.addItem(oBar);
                oContainer.addItem(oRow);
            });
        },

        _renderActionDist: function (aData) {
            var oContainer = this.getView().byId("actionDistContainer");
            oContainer.destroyItems();
            var maxCount = aData.length > 0 ? aData[0].count : 1;
            aData.forEach(function (row) {
                var pct = Math.round(row.count / maxCount * 100);

                var oRow = new VBox({ class: "sapUiTinyMarginBottom" });

                var oHeader = new HBox({ justifyContent: "SpaceBetween", alignItems: "Center" });
                oHeader.addItem(new HBox({
                    alignItems: "Center",
                    items: [
                        new sap.ui.core.Icon({
                            src: formatter.actionIcon(row.action),
                            color: "#006DBE",
                            size: "0.85rem",
                            class: "sapUiTinyMarginEnd"
                        }),
                        new Text({ text: row.action, style: "font-weight:500;font-size:0.85rem" })
                    ]
                }));
                oHeader.addItem(new Text({
                    text: row.count + " batch" + (row.count !== 1 ? "es" : ""),
                    style: "font-size:0.8rem;color:#666"
                }));
                oRow.addItem(oHeader);

                oRow.addItem(new ProgressIndicator({
                    percentValue: pct,
                    displayValue: "",
                    state: "None",
                    width: "100%",
                    class: "sapUiTinyMarginTop"
                }));
                oContainer.addItem(oRow);
            });
        },

        onRefresh: function () {
            this._loadAnalytics();
            var sTab = this.getView().byId("analyticsTabBar").getSelectedKey();
            if (sTab === "supplier") this._loadSuppliers();
            if (sTab === "calendar") this._loadCalendar();
            if (sTab === "overrides") this._loadOverrides();
        },

        onTabSelect: function (oEvent) {
            var sKey = oEvent.getParameter("selectedKey");
            var oView = this.getView();
            oView.byId("supplierTab").setVisible(sKey === "supplier");
            oView.byId("calendarTab").setVisible(sKey === "calendar");
            oView.byId("overridesTab").setVisible(sKey === "overrides");
            // Overview panels — hide when on other tabs
            ["riskDistContainer","actionDistContainer","categoryTable","top5Table"].forEach(function (id) {
                var oCtrl = oView.byId(id);
                if (oCtrl && oCtrl.getParent()) {
                    try { oCtrl.getParent().getParent().setVisible(sKey === "overview"); } catch (e) {}
                }
            });
            if (sKey === "supplier") this._loadSuppliers();
            if (sKey === "calendar") this._loadCalendar();
            if (sKey === "overrides") this._loadOverrides();
        },

        _loadSuppliers: function () {
            var oModel = this.getView().getModel("analyticsModel");
            fetch(API_BASE + "/suppliers/scorecard")
                .then(function (r) { return r.json(); })
                .then(function (data) {
                    oModel.setProperty("/suppliers", data.suppliers);
                });
        },

        _loadCalendar: function () {
            var oView = this.getView();
            fetch(API_BASE + "/expiry/calendar")
                .then(function (r) { return r.json(); })
                .then(function (data) {
                    var oBox = oView.byId("calendarContainer");
                    oBox.destroyItems();
                    data.calendar.forEach(function (day) {
                        var d = new Date(day.date);
                        var sLabel = d.toLocaleDateString("en-IN", { weekday:"short", day:"2-digit", month:"short" });
                        var sBg = day.count === 0 ? "#f8fafc" : day.count >= 5 ? "#fff1f2" : "#fffbeb";
                        var oBadge = new sap.m.HBox({
                            alignItems: "Center",
                            justifyContent: "SpaceBetween",
                            style: "background:" + sBg + ";border-radius:8px;padding:0.5rem 0.75rem;margin-bottom:0.4rem;border:1px solid #e2e8f0",
                            items: [
                                new sap.m.HBox({ alignItems: "Center", items: [
                                    new sap.m.Text({ text: sLabel, style: "min-width:100px;font-weight:700;color:#374151;font-size:0.85rem" }),
                                    new sap.m.ObjectStatus({
                                        text: day.count + " batch" + (day.count !== 1 ? "es" : "") + " expiring",
                                        state: day.count === 0 ? "None" : day.count >= 5 ? "Error" : "Warning"
                                    })
                                ]}),
                                new sap.m.HBox({
                                    items: day.batches.slice(0,4).map(function (b) {
                                        return new sap.m.ObjectStatus({
                                            text: b.category,
                                            state: b.risk_level === "Critical" ? "Error" :
                                                   b.risk_level === "High" ? "Warning" : "None",
                                            inverted: true,
                                            style: "margin-left:0.3rem;font-size:0.7rem"
                                        });
                                    })
                                })
                            ]
                        });
                        oBox.addItem(oBadge);
                    });
                });
        },

        _loadOverrides: function () {
            var oView = this.getView();
            var oModel = this.getView().getModel("analyticsModel");
            fetch(API_BASE + "/overrides/patterns")
                .then(function (r) { return r.json(); })
                .then(function (data) {
                    oModel.setProperty("/override_patterns", data.patterns);
                    oView.byId("overrideTotalText").setText(data.total_overrides + " total overrides");
                    var oInsight = oView.byId("overrideInsight");
                    if (data.insight) {
                        oInsight.setText(data.insight);
                        oInsight.setVisible(true);
                    } else {
                        oInsight.setVisible(false);
                    }
                });
        },

        formatGrade: function (g) {
            return g === "A" ? "Success" : g === "B" ? "None" : g === "C" ? "Warning" : "Error";
        },

        formatSupplierState: function (s) {
            return s >= 80 ? "Success" : s >= 60 ? "None" : s >= 40 ? "Warning" : "Error";
        },

        onSortCategory: function (oEvent) {
            var sField = oEvent.getSource().data("field");
            var oModel = this.getView().getModel("analyticsModel");
            var aData  = oModel.getProperty("/category_stats").slice();

            // Toggle direction
            if (this._sortField === sField) {
                this._sortAsc = !this._sortAsc;
            } else {
                this._sortField = sField;
                this._sortAsc = false; // default descending
            }
            var bAsc = this._sortAsc;
            aData.sort(function (a, b) {
                var vA = a[sField], vB = b[sField];
                if (typeof vA === "string") return bAsc ? vA.localeCompare(vB) : vB.localeCompare(vA);
                return bAsc ? vA - vB : vB - vA;
            });
            oModel.setProperty("/category_stats", aData);
        },

        onNavBack: function () {
            this.getOwnerComponent().getRouter().navTo("dashboard");
        },

        onGoToBatch: function (oEvent) {
            var sBatchId = oEvent.getSource().data("batchId");
            this.getOwnerComponent().getRouter().navTo("batchDetail", { batchId: sBatchId });
        },

        formatDaysState: function (days) {
            if (days <= 2) return "Error";
            if (days <= 5) return "Warning";
            return "None";
        }
    });
});
