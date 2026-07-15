sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "expiry/app/formatter/formatter"
], function (Controller, JSONModel, MessageToast, MessageBox, formatter) {
    "use strict";

    var API_BASE = "http://localhost:5000/api";

    return Controller.extend("expiry.app.controller.Main", {

        formatter: formatter,

        onInit: function () {
            var oModel = new JSONModel({
                batches: [],
                allBatches: [],
                summary: { critical: 0, high: 0, medium: 0, low: 0, total_estimated_loss_inr: 0 },
                loading: "Loading"
            });
            this.getView().setModel(oModel, "appModel");

            // Show logged-in user name on top bar
            var oUser = JSON.parse(sessionStorage.getItem("shelfsense_user") || "{}");
            if (oUser.name) {
                this.getView().byId("userMenuBtn").setText(oUser.name);
            }

            this._loadData();
        },

        _loadData: function () {
            var oModel = this.getView().getModel("appModel");
            fetch(API_BASE + "/batches")
                .then(function (res) { return res.json(); })
                .then(function (data) {
                    oModel.setProperty("/batches", data.batches);
                    oModel.setProperty("/allBatches", data.batches);
                    oModel.setProperty("/summary", data.summary);
                    oModel.setProperty("/loading", "Loaded");
                    var oView = this.getView();
                    oView.byId("storeStatus").setText(data.store.store_name + "  ·  " + data.store.location);
                    oView.byId("tableCountText").setText(data.batches.length + " batches loaded");
                    oView.byId("footerText").setText(
                        "Powered by ShelfSense AI  |  " + data.batches.length + " batches  |  Est. loss: ₹" +
                        parseFloat(data.summary.total_estimated_loss_inr).toLocaleString("en-IN")
                    );

                    // Restore surge button state from API
                    var oSurgeBtn = oView.byId("surgeBtn");
                    var oSurgeBanner = oView.byId("surgeBanner");
                    if (data.summary.surge_active) {
                        oSurgeBtn.setText("⚡ Surge: ON");
                        oSurgeBtn.setType("Emphasized");
                        oSurgeBanner.setText("⚡ Surge: " + data.summary.surge_reason + "  (AI recommendations updated)");
                        oSurgeBanner.setVisible(true);
                    } else {
                        oSurgeBtn.setText("Surge: OFF");
                        oSurgeBtn.setType("Transparent");
                        oSurgeBanner.setVisible(false);
                    }

                    // Stale data warning — batches with days_to_expiry <= 0
                    var nExpired = data.batches.filter(function (b) { return b.days_to_expiry <= 0; }).length;
                    var oBanner = oView.byId("staleBanner");
                    if (nExpired > 0) {
                        oBanner.setText(nExpired + " batch(es) have already expired (days ≤ 0). Refresh data from S/4HANA or update mock data.");
                        oBanner.setVisible(true);
                    } else {
                        oBanner.setVisible(false);
                    }

                    // Re-disable buttons for already-approved batches this session
                    var oApproved = JSON.parse(sessionStorage.getItem("shelfsense_approved") || "{}");
                    oView.byId("batchTable").getItems().forEach(function (oItem) {
                        var oCtx = oItem.getBindingContext("appModel");
                        if (!oCtx) return;
                        var sBid = oCtx.getProperty("batch_id");
                        if (oApproved[sBid]) {
                            var oCells = oItem.getCells();
                            oCells.forEach(function (oCell) {
                                if (oCell.isA("sap.m.Button") && oCell.getIcon() === "sap-icon://accept") {
                                    oCell.setEnabled(false);
                                    oCell.setText("Done");
                                }
                            });
                        }
                    });
                }.bind(this))
                .catch(function (err) {
                    MessageBox.error("Could not connect to Expiry API.\nMake sure api.py is running on port 5000.\n\n" + err.message);
                });
        },

        _refreshSummary: function () {
            var oModel = this.getView().getModel("appModel");
            fetch(API_BASE + "/batches")
                .then(function (res) { return res.json(); })
                .then(function (data) {
                    oModel.setProperty("/summary", data.summary);
                    this.getView().byId("footerText").setText(
                        "Powered by ShelfSense AI  |  " + data.batches.length + " batches  |  Est. loss: ₹" +
                        parseFloat(data.summary.total_estimated_loss_inr).toLocaleString("en-IN")
                    );
                }.bind(this));
        },

        onRefresh: function () {
            this._loadData();
            MessageToast.show("Data refreshed");
        },

        onRiskFilterChange: function (oEvent) {
            var sKey = oEvent.getParameter("item").getKey();
            this._applyFilter(sKey, this.byId("searchField").getValue());
        },

        onSearch: function (oEvent) {
            var sQuery = oEvent.getParameter("query") || oEvent.getParameter("newValue") || "";
            var sKey = this.byId("riskFilter").getSelectedKey();
            this._applyFilter(sKey, sQuery);
        },

        _applyFilter: function (sRisk, sSearch) {
            var oModel = this.getView().getModel("appModel");
            var aAll = oModel.getProperty("/allBatches");
            var aFiltered = aAll.filter(function (b) {
                var riskMatch = !sRisk || sRisk === "all" || b.risk_level === sRisk;
                var searchMatch = !sSearch || b.product_name.toLowerCase().includes(sSearch.toLowerCase()) ||
                    b.batch_id.toLowerCase().includes(sSearch.toLowerCase()) ||
                    b.category.toLowerCase().includes(sSearch.toLowerCase());
                return riskMatch && searchMatch;
            });
            oModel.setProperty("/batches", aFiltered);
        },

        onFilterByLevel: function (sLevel) {
            this.byId("riskFilter").setSelectedKey(sLevel);
            this._applyFilter(sLevel, "");
        },

        onFilterCritical: function () { this.onFilterByLevel("Critical"); },
        onFilterHigh: function () { this.onFilterByLevel("High"); },
        onFilterMedium: function () { this.onFilterByLevel("Medium"); },

        onBatchPress: function (oEvent) {
            var oItem = oEvent.getSource();
            var oCtx = oItem.getBindingContext("appModel");
            if (!oCtx) { oCtx = oItem.getParent().getBindingContext("appModel"); }
            var oBatch = oCtx.getObject();
            var oRouter = this.getOwnerComponent().getRouter();
            oRouter.navTo("batchDetail", { batchId: oBatch.batch_id });
        },

        onApproveFromTable: function (oEvent) {
            var oBtn = oEvent.getSource();
            var sBatchId = oBtn.data("batchId");
            var oModel = this.getView().getModel("appModel");
            var aBatches = oModel.getProperty("/allBatches");
            var oBatch = aBatches.find(function (b) { return b.batch_id === sBatchId; });
            if (!oBatch) { return; }
            var sAction = oBatch.recommended_action;

            // Donation Trigger → go to full donation flow
            if (sAction === "Donation Trigger") {
                this.getOwnerComponent().getRouter().navTo("donation", { batchId: sBatchId });
                return;
            }

            MessageBox.confirm(
                "Approve action '" + sAction + "' for batch " + sBatchId + " (" + oBatch.product_name + ")?\n\nThis will be logged.",
                {
                    title: "Confirm Action",
                    onClose: function (sResult) {
                        if (sResult === MessageBox.Action.OK) {
                            fetch(API_BASE + "/batch/" + sBatchId + "/approve", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ action: sAction, approved_by: "store_manager" })
                            }).then(function () {
                                MessageToast.show("✓ Approved: " + sAction + " for " + oBatch.product_name);
                                oBtn.setEnabled(false);
                                oBtn.setText("Done");
                                // Persist in session so button stays disabled after filter/refresh
                                var oApproved = JSON.parse(sessionStorage.getItem("shelfsense_approved") || "{}");
                                oApproved[sBatchId] = true;
                                sessionStorage.setItem("shelfsense_approved", JSON.stringify(oApproved));
                                // Refresh summary tiles immediately
                                this._refreshSummary();
                            }.bind(this));
                        }
                    }.bind(this)
                }
            );
        },

        onTableSelectionChange: function () {
            var oTable = this.byId("batchTable");
            var nSelected = oTable.getSelectedItems().length;
            this.byId("bulkApproveBtn").setVisible(nSelected > 0);
            this.byId("bulkApproveBtn").setText("Bulk Approve (" + nSelected + " selected)");
        },

        onBulkApprove: function () {
            var oTable = this.byId("batchTable");
            var aSelected = oTable.getSelectedItems();
            if (!aSelected.length) return;

            var aBulk = [], aDonations = [];
            aSelected.forEach(function (oItem) {
                var oCtx = oItem.getBindingContext("appModel");
                var oBatch = oCtx ? oCtx.getObject() : null;
                if (!oBatch) return;
                if (oBatch.recommended_action === "Donation Trigger") {
                    aDonations.push(oBatch.product_name);
                } else if (oBatch.recommended_action !== "Monitor") {
                    aBulk.push(oBatch);
                }
            });

            if (!aBulk.length) {
                MessageBox.information("No approvable actions selected.\n\nDonation Triggers require the full donation flow — use the Donate button on each row.");
                return;
            }

            var sMsg = "Approve actions for " + aBulk.length + " batch(es)?\n\n" +
                aBulk.map(function (b) { return "• " + b.product_name + "  →  " + b.recommended_action; }).join("\n");
            if (aDonations.length) {
                sMsg += "\n\n⚠ " + aDonations.length + " Donation Trigger batch(es) skipped (need full donation flow):\n" +
                    aDonations.map(function (n) { return "  • " + n; }).join("\n");
            }

            MessageBox.confirm(sMsg, {
                title: "Bulk Approve " + aBulk.length + " Actions",
                onClose: function (sResult) {
                    if (sResult !== MessageBox.Action.OK) return;
                    var aPromises = aBulk.map(function (b) {
                        return fetch(API_BASE + "/batch/" + b.batch_id + "/approve", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ action: b.recommended_action, approved_by: "store_manager" })
                        });
                    });
                    Promise.all(aPromises).then(function () {
                        MessageToast.show("✓ " + aBulk.length + " actions approved and logged.");
                        oTable.removeSelections(true);
                        this.byId("bulkApproveBtn").setVisible(false);
                    }.bind(this));
                }.bind(this)
            });
        },

        onDetailFromTable: function (oEvent) {
            var sBatchId = oEvent.getSource().data("batchId");
            this.getOwnerComponent().getRouter().navTo("batchDetail", { batchId: sBatchId });
        },

        onToggleSurge: function () {
            var oBtn = this.byId("surgeBtn");
            var bCurrentlyOff = oBtn.getText().indexOf("OFF") >= 0;

            if (!bCurrentlyOff) {
                this._setSurge(false, "", {});
                return;
            }

            var oProfiles = {
                "Festival Day (Diwali / Pongal / Eid)":
                    { Dairy:45, Meat:60, Seafood:50, "Fresh Produce":65, Beverages:80, Bakery:70, Deli:40 },
                "IPL Match / Sports Event":
                    { Dairy:20, Meat:55, Seafood:30, "Fresh Produce":20, Beverages:90, Bakery:50, Deli:60 },
                "Weekend Sale / Promotion":
                    { Dairy:25, Meat:35, Seafood:30, "Fresh Produce":40, Beverages:50, Bakery:45, Deli:20 },
                "Public Holiday":
                    { Dairy:30, Meat:40, Seafood:35, "Fresh Produce":50, Beverages:45, Bakery:55, Deli:25 },
                "Competitor Store Closed":
                    { Dairy:40, Meat:45, Seafood:40, "Fresh Produce":50, Beverages:40, Bakery:35, Deli:30 },
                "Local Event / Mela":
                    { Dairy:25, Meat:30, Seafood:25, "Fresh Produce":35, Beverages:60, Bakery:50, Deli:40 }
            };

            var oSelect = new sap.m.Select({ width: "100%" });
            Object.keys(oProfiles).forEach(function (sKey) {
                oSelect.addItem(new sap.ui.core.Item({ key: sKey, text: sKey }));
            });

            var oPreviewBox = new sap.m.VBox({ class: "sapUiSmallMarginTop" });

            var fnRefresh = function () {
                oPreviewBox.destroyItems();
                var sKey = oSelect.getSelectedKey();
                var oP = oProfiles[sKey] || {};
                var aCategories = Object.keys(oP).sort(function (a, b) { return oP[b] - oP[a]; });
                aCategories.forEach(function (cat) {
                    var pct = oP[cat];
                    var sColor = pct >= 60 ? "#16a34a" : pct >= 40 ? "#2563eb" : "#64748b";
                    oPreviewBox.addItem(new sap.m.HBox({
                        justifyContent: "SpaceBetween",
                        alignItems: "Center",
                        style: "padding:0.22rem 0;border-bottom:1px solid #f1f5f9",
                        items: [
                            new sap.m.Text({ text: cat, style: "font-size:0.82rem;color:#374151;min-width:150px" }),
                            new sap.m.Text({ text: "+" + pct + "% projected sales",
                                style: "font-size:0.82rem;font-weight:700;color:" + sColor })
                        ]
                    }));
                });
                oPreviewBox.addItem(new sap.m.Text({
                    text: "AI recommendations will recalculate instantly — some batches may shift from Markdown → Monitor or Donation → Shelf Prioritization.",
                    style: "font-size:0.72rem;color:#64748b;margin-top:0.5rem;font-style:italic"
                }));
            };

            oSelect.attachChange(fnRefresh);
            fnRefresh();

            var oDialog = new sap.m.Dialog({
                title: "⚡ Activate Surge Mode",
                contentWidth: "22rem",
                content: [
                    new sap.m.VBox({
                        class: "sapUiSmallMargin",
                        items: [
                            new sap.m.Label({ text: "What's driving footfall today?", design: "Bold",
                                class: "sapUiTinyMarginBottom" }),
                            oSelect,
                            oPreviewBox
                        ]
                    })
                ],
                beginButton: new sap.m.Button({
                    text: "Activate Surge",
                    type: "Emphasized",
                    icon: "sap-icon://journey-arrive",
                    press: function () {
                        var sReason = oSelect.getSelectedKey();
                        oDialog.close();
                        this._setSurge(true, sReason, oProfiles[sReason]);
                    }.bind(this)
                }),
                endButton: new sap.m.Button({
                    text: "Cancel",
                    press: function () { oDialog.close(); }
                })
            });
            this.getView().addDependent(oDialog);
            oDialog.open();
        },

        _setSurge: function (bActive, sReason, oProfile) {
            var oBtn = this.byId("surgeBtn");
            fetch(API_BASE + "/surge", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ active: bActive, reason: sReason })
            }).then(function (res) { return res.json(); })
            .then(function () {
                var oBanner = this.byId("surgeBanner");
                if (bActive && sReason) {
                    oBtn.setText("⚡ Surge: ON");
                    oBtn.setType("Emphasized");
                    var aSorted = Object.keys(oProfile || {}).sort(function (a, b) {
                        return (oProfile[b] || 0) - (oProfile[a] || 0);
                    });
                    var sTop = aSorted.slice(0, 4).map(function (c) {
                        return c + " +" + oProfile[c] + "%";
                    }).join("  ·  ");
                    oBanner.setText("⚡ Surge: " + sReason + "  |  " + sTop + "  (AI updated)");
                    oBanner.setType("Information");
                    oBanner.setVisible(true);
                } else {
                    oBtn.setText("Surge: OFF");
                    oBtn.setType("Transparent");
                    oBanner.setVisible(false);
                    sap.m.MessageToast.show("Surge mode off — normal projections restored");
                }
                this._loadData();
            }.bind(this));
        },

        onNavAnalytics: function () {
            this.getOwnerComponent().getRouter().navTo("analytics");
        },

        onNavHistory: function () {
            this.getOwnerComponent().getRouter().navTo("history");
        },

        onNavCompare: function () {
            this.getOwnerComponent().getRouter().navTo("compare");
        },

        onShowUserMenu: function (oEvent) {
            var oUser = JSON.parse(sessionStorage.getItem("shelfsense_user") || "{}");
            var sap_m = sap.m;
            if (!this._oUserPopover) {
                this._oUserPopover = new sap_m.Popover({
                    showHeader: false,
                    placement: "Bottom",
                    content: [
                        new sap_m.VBox({
                            class: "sapUiSmallMargin",
                            items: [
                                new sap_m.Title({ text: oUser.name || "Manager", level: "H5" }),
                                new sap_m.Text({ text: oUser.role || "", style: "color:#666;font-size:0.82rem" }),
                                new sap_m.Text({ text: oUser.empId || "", style: "color:#aaa;font-size:0.78rem;margin-bottom:0.5rem" }),
                                new sap_m.Button({
                                    text: "Sign Out",
                                    icon: "sap-icon://log",
                                    type: "Reject",
                                    width: "100%",
                                    press: function () {
                                        sessionStorage.removeItem("shelfsense_user");
                                        this._oUserPopover.close();
                                        this.getOwnerComponent().getRouter().navTo("login");
                                    }.bind(this)
                                })
                            ]
                        })
                    ]
                });
                this.getView().addDependent(this._oUserPopover);
            }
            this._oUserPopover.openBy(oEvent.getSource());
        },

        onViewLog: function () {
            fetch(API_BASE + "/actions/log")
                .then(function (res) { return res.json(); })
                .then(function (data) {
                    if (!this._oLogDialog) {
                        this._oLogDialog = new sap.m.Dialog({
                            title: "Today's Action Log",
                            contentWidth: "42rem",
                            contentHeight: "28rem",
                            resizable: true,
                            content: [
                                new sap.m.Table({
                                    id: this.getView().createId("logTable"),
                                    growing: true,
                                    growingThreshold: 20,
                                    alternateRowColors: true,
                                    noDataText: "No actions taken today yet.",
                                    columns: [
                                        new sap.m.Column({ width: "6.5rem", header: new sap.m.Text({ text: "Batch" }) }),
                                        new sap.m.Column({ header: new sap.m.Text({ text: "Action" }) }),
                                        new sap.m.Column({ width: "7rem", header: new sap.m.Text({ text: "Status" }) }),
                                        new sap.m.Column({ width: "7rem", header: new sap.m.Text({ text: "By" }) }),
                                        new sap.m.Column({ width: "9rem", header: new sap.m.Text({ text: "Time" }) })
                                    ]
                                })
                            ],
                            endButton: new sap.m.Button({
                                text: "Close",
                                press: function () { this._oLogDialog.close(); }.bind(this)
                            })
                        });
                        this.getView().addDependent(this._oLogDialog);
                    }

                    var oTable = this.byId("logTable");
                    oTable.removeAllItems();
                    var aActions = data.actions.slice().reverse();
                    aActions.forEach(function (a) {
                        var d = new Date(a.timestamp);
                        var sTime = d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true });
                        var sState = a.status === "approved" ? "Success" : "Warning";
                        oTable.addItem(new sap.m.ColumnListItem({
                            cells: [
                                new sap.m.Text({ text: a.batch_id, wrapping: false,
                                    style: "font-family:monospace;font-size:0.8rem;color:#555" }),
                                new sap.m.Text({ text: a.action }),
                                new sap.m.ObjectStatus({ text: a.status, state: sState, inverted: true }),
                                new sap.m.Text({ text: a.approved_by, style: "font-size:0.8rem" }),
                                new sap.m.Text({ text: sTime, style: "font-size:0.78rem;color:#888" })
                            ]
                        }));
                    });
                    var sDate = new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
                    this._oLogDialog.setTitle("Today's Actions  ·  " + sDate + "  (" + data.total + " records)");
                    this._oLogDialog.open();
                }.bind(this))
                .catch(function () {
                    MessageBox.error("Could not fetch action log. Make sure api.py is running.");
                });
        },

        formatDaysState: function (days) {
            if (days <= 2) return "Error";
            if (days <= 5) return "Warning";
            return "None";
        }
    });
});
