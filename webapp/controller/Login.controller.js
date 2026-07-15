sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel"
], function (Controller, JSONModel) {
    "use strict";

    var USERS = {
        "EMP-1042": { pin: "1234", name: "Ravi Kumar",   role: "Store Manager" },
        "EMP-1055": { pin: "5678", name: "Priya Sharma", role: "Deputy Manager" },
        "EMP-1070": { pin: "9012", name: "Arjun Mehta",  role: "Floor Supervisor" }
    };

    return Controller.extend("expiry.app.controller.Login", {

        onInit: function () {
            this.getView().setModel(new JSONModel({ empId: "", pin: "" }), "loginModel");
            if (sessionStorage.getItem("shelfsense_user")) {
                this.getOwnerComponent().getRouter().navTo("dashboard");
            }
        },

        onLogin: function () {
            var oModel = this.getView().getModel("loginModel");
            var sId    = (oModel.getProperty("/empId") || "").trim().toUpperCase();
            var sPin   = (oModel.getProperty("/pin")   || "").trim();
            var oError = this.getView().byId("loginError");
            var oBtn   = this.getView().byId("loginBtn");

            if (!sId || !sPin) {
                oError.setText("Please enter both Employee ID and PIN.");
                oError.setVisible(true);
                return;
            }

            oBtn.setEnabled(false);
            oBtn.setText("Signing in...");

            var self = this;
            setTimeout(function () {
                var oUser = USERS[sId];
                if (oUser && oUser.pin === sPin) {
                    sessionStorage.setItem("shelfsense_user", JSON.stringify({
                        empId: sId, name: oUser.name, role: oUser.role
                    }));
                    self.getOwnerComponent().getRouter().navTo("dashboard");
                } else {
                    oError.setText("Invalid Employee ID or PIN. Please try again.");
                    oError.setVisible(true);
                    oBtn.setEnabled(true);
                    oBtn.setText("Sign In");
                    oModel.setProperty("/pin", "");
                    self.getView().byId("pinInput").focus();
                }
            }, 500);
        }
    });
});
