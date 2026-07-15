sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageBox",
    "expiry/app/formatter/formatter"
], function (Controller, JSONModel, MessageBox, formatter) {
    "use strict";

    var API_BASE = "http://localhost:5000/api";

    return Controller.extend("expiry.app.controller.History", {

        formatter: formatter,

        onInit: function () {
            var oModel = new JSONModel({ history: [], allHistory: [] });
            this.getView().setModel(oModel, "historyModel");
            var oRouter = this.getOwnerComponent().getRouter();
            oRouter.getRoute("history").attachPatternMatched(this._onRouteMatched, this);
        },

        _onRouteMatched: function () {
            this._loadHistory();
        },

        _loadHistory: function () {
            var oView = this.getView();
            fetch(API_BASE + "/history")
                .then(function (res) { return res.json(); })
                .then(function (data) {
                    var oModel = oView.getModel("historyModel");
                    oModel.setProperty("/history", data.history);
                    oModel.setProperty("/allHistory", data.history);
                    oView.byId("historyCountText").setText(data.total + " records");
                    oView.byId("historyFooter").setText(
                        "Approval History — FreshMart Koramangala  |  " + data.total + " total records"
                    );
                    this._updateSummary(data.history);
                }.bind(this))
                .catch(function (err) {
                    MessageBox.error("Could not load history.\nMake sure api.py is running.\n\n" + err.message);
                });
        },

        _updateSummary: function (aData) {
            var oView = this.getView();
            var nApproved  = aData.filter(function (r) { return r.status === "approved"; }).length;
            var nOverride  = aData.filter(function (r) { return r.status === "overridden"; }).length;
            var nDonation  = aData.filter(function (r) { return r.action === "Donation Trigger"; }).length;

            oView.byId("totalCount").setText(aData.length + " records");
            oView.byId("approvedCount").setText(nApproved + " approved");
            oView.byId("overrideCount").setText(nOverride + " overrides");
            oView.byId("donationCount").setText(nDonation + " donations");
        },

        onRefresh: function () {
            this._loadHistory();
        },

        onNavBack: function () {
            this.getOwnerComponent().getRouter().navTo("dashboard");
        },

        onExportCsv: function () {
            var aData = this.getView().getModel("historyModel").getProperty("/history");
            if (!aData || !aData.length) {
                sap.m.MessageToast.show("No records to export.");
                return;
            }
            var aHeaders = ["Date", "Time", "Batch ID", "Product", "Category",
                            "Action", "Original Action", "Status",
                            "Approved By", "Note", "Partner", "Override Reason"];
            var aRows = aData.map(function (r) {
                var d = new Date(r.timestamp);
                return [
                    d.toLocaleDateString("en-IN"),
                    d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
                    r.batch_id, r.product_name, r.category,
                    r.action, r.original_action || "",
                    r.status, r.approved_by, r.note || "",
                    r.partner_name || "", r.override_reason || ""
                ].map(function (v) {
                    return '"' + String(v).replace(/"/g, '""') + '"';
                }).join(",");
            });
            var sCsv = [aHeaders.join(",")].concat(aRows).join("\n");
            var oBlob = new Blob(["﻿" + sCsv], { type: "text/csv;charset=utf-8;" });
            var sUrl  = URL.createObjectURL(oBlob);
            var oLink = document.createElement("a");
            oLink.href = sUrl;
            oLink.download = "shelfsense_approval_history.csv";
            document.body.appendChild(oLink);
            oLink.click();
            document.body.removeChild(oLink);
            URL.revokeObjectURL(sUrl);
            sap.m.MessageToast.show("Exported " + aData.length + " records.");
        },

        onStatusFilter: function (oEvent) {
            var sKey = oEvent.getParameter("item").getKey();
            this._applyFilter(sKey, this.byId("historySearch").getValue());
        },

        onSearch: function (oEvent) {
            var sQuery = oEvent.getParameter("query") || oEvent.getParameter("newValue") || "";
            var sKey   = this.byId("statusFilter").getSelectedKey();
            this._applyFilter(sKey, sQuery);
        },

        _applyFilter: function (sStatus, sSearch) {
            var oModel = this.getView().getModel("historyModel");
            var aAll   = oModel.getProperty("/allHistory");
            var aFiltered = aAll.filter(function (r) {
                var statusMatch = !sStatus || sStatus === "all" ||
                    (sStatus === "donation" ? r.action === "Donation Trigger" : r.status === sStatus);
                var searchMatch = !sSearch ||
                    r.batch_id.toLowerCase().includes(sSearch.toLowerCase()) ||
                    (r.product_name || "").toLowerCase().includes(sSearch.toLowerCase()) ||
                    (r.action || "").toLowerCase().includes(sSearch.toLowerCase());
                return statusMatch && searchMatch;
            });
            oModel.setProperty("/history", aFiltered);
            this.getView().byId("historyCountText").setText(aFiltered.length + " records");
            this._updateSummary(aFiltered);
        },

        // ── Formatters ───────────────────────────────────────────

        formatDate: function (sTs) {
            if (!sTs) return "—";
            var d = new Date(sTs);
            return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
        },

        formatTime: function (sTs) {
            if (!sTs) return "";
            var d = new Date(sTs);
            return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
        },

        formatStatus: function (s) {
            var map = { "approved": "Approved", "overridden": "Override", "scheduled": "Scheduled" };
            return map[s] || s || "—";
        },

        formatStatusState: function (s) {
            var map = { "approved": "Success", "overridden": "Warning", "scheduled": "None" };
            return map[s] || "None";
        },

        formatOriginal: function (s) {
            return s ? "was: " + s : "";
        },

        formatPartner: function (s) {
            return s ? "Partner: " + s : "";
        },

        formatOverride: function (s) {
            return s ? "Reason: " + s : "";
        }
    });
});
