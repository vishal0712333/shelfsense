sap.ui.define([
    "sap/ui/core/UIComponent",
    "sap/ui/model/json/JSONModel"
], function (UIComponent, JSONModel) {
    "use strict";
    return UIComponent.extend("expiry.app.Component", {
        metadata: { manifest: "json" },
        init: function () {
            UIComponent.prototype.init.apply(this, arguments);
            var oRouter = this.getRouter();

            // Guard every route except login — redirect if not authenticated
            var aProtected = ["dashboard", "batchDetail", "donation", "analytics", "history", "compare"];
            aProtected.forEach(function (sRoute) {
                oRouter.getRoute(sRoute).attachPatternMatched(function () {
                    if (!sessionStorage.getItem("shelfsense_user")) {
                        oRouter.navTo("login");
                    }
                });
            });

            oRouter.initialize();

            // Start at login if not authenticated, else dashboard
            if (!sessionStorage.getItem("shelfsense_user")) {
                oRouter.navTo("login");
            }
        }
    });
});
