sap.ui.define([], function () {
    "use strict";
    return {
        riskStateColor: function (level) {
            var map = { "Critical": "Error", "High": "Warning", "Medium": "None", "Low": "Success" };
            return map[level] || "None";
        },
        riskIcon: function (level) {
            var map = {
                "Critical": "sap-icon://status-critical",
                "High":     "sap-icon://status-negative",
                "Medium":   "sap-icon://status-in-process",
                "Low":      "sap-icon://status-positive"
            };
            return map[level] || "sap-icon://status-in-process";
        },
        actionIcon: function (action) {
            if (!action) return "sap-icon://action";
            var a = action.toLowerCase();
            if (a.includes("markdown"))          return "sap-icon://tag";
            if (a.includes("donation"))          return "sap-icon://heart";
            if (a.includes("shelf"))             return "sap-icon://shelf";
            if (a.includes("replenishment"))     return "sap-icon://pause";
            if (a.includes("supplier"))          return "sap-icon://supplier";
            if (a.includes("cold chain"))        return "sap-icon://temperature";
            if (a.includes("dynamic pricing"))   return "sap-icon://money-bills";
            if (a.includes("loyalty"))           return "sap-icon://customer-and-contacts";
            if (a.includes("waste"))             return "sap-icon://delete";
            if (a.includes("monitor"))           return "sap-icon://show";
            return "sap-icon://action";
        },
        urgencyColor: function (urgency) {
            var map = { "Immediate": "Error", "Today": "Warning", "This week": "None", "None": "Success" };
            return map[urgency] || "None";
        },
        formatInr: function (value) {
            if (!value && value !== 0) return "—";
            return "₹" + parseFloat(value).toLocaleString("en-IN", { minimumFractionDigits: 2 });
        },
        formatTileInr: function (value) {
            if (!value && value !== 0) return "₹0";
            var n = parseFloat(value);
            return "₹" + Math.round(n).toLocaleString("en-IN");
        },
        formatScore: function (score) {
            return score !== undefined ? score + " / 100" : "—";
        },
        coldChainVisible: function (breach) {
            return breach === true;
        },
        approveButtonText: function (action) {
            return action === "Donation Trigger" ? "Donate" : "Approve";
        },
        approveButtonType: function (action) {
            return action === "Donation Trigger" ? "Emphasized" : "Accept";
        },
        approveButtonIcon: function (action) {
            return action === "Donation Trigger" ? "sap-icon://heart" : "sap-icon://accept";
        },
        donationRowClass: function (action) {
            return action === "Donation Trigger" ? "shelfsense-row shelfsense-donation-row" : "shelfsense-row";
        },
        isEscalated: function (days) {
            // Show escalation badge when expiry is ≤2 days — urgent window closing fast
            return days !== undefined && days <= 2;
        },
        formatPct: function (value) {
            if (value === undefined || value === null) return "—";
            return value + "%";
        },
        sellThroughState: function (pct) {
            if (pct >= 80) return "Success";
            if (pct >= 50) return "None";
            if (pct >= 30) return "Warning";
            return "Error";
        },
        avgScoreState: function (score) {
            if (score >= 86) return "Error";
            if (score >= 61) return "Warning";
            if (score >= 31) return "None";
            return "Success";
        }
    };
});
