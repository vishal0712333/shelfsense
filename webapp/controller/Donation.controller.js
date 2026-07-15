sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox"
], function (Controller, JSONModel, MessageToast, MessageBox) {
    "use strict";

    var API_BASE = "http://localhost:5000/api";

    return Controller.extend("expiry.app.controller.Donation", {

        _batchData: null,
        _selectedPartner: null,
        _currentStep: 1,

        onInit: function () {
            var oModel = new JSONModel({ partners: [] });
            this.getView().setModel(oModel, "donationModel");
            var oRouter = this.getOwnerComponent().getRouter();
            oRouter.getRoute("donation").attachPatternMatched(this._onRouteMatched, this);
        },

        _onRouteMatched: function (oEvent) {
            var sBatchId = oEvent.getParameter("arguments").batchId;
            this._currentStep = 1;
            this._selectedPartner = null;
            this._resetSteps();
            this._loadBatch(sBatchId);
        },

        _loadBatch: function (sBatchId) {
            var oView = this.getView();
            fetch(API_BASE + "/batch/" + sBatchId)
                .then(function (r) { return r.json(); })
                .then(function (b) {
                    this._batchData = b;
                    var totalRetail = b.stock_qty * b.retail_price;
                    var taxBenefit  = Math.round(totalRetail * 0.25);

                    oView.byId("donationBatchStatus").setText(b.batch_id + " — " + b.product_name);
                    oView.byId("donProductName").setText(b.product_name);
                    oView.byId("donExpiryDate").setText(b.expiry_date + " (" + b.days_to_expiry + " days left)");
                    oView.byId("donExpiryDate").setState(b.days_to_expiry <= 2 ? "Error" : "Warning");
                    oView.byId("donStockQty").setText(b.stock_qty + " units");
                    oView.byId("donRetailValue").setText("₹" + parseFloat(totalRetail).toLocaleString("en-IN"));
                    oView.byId("donTaxBenefit").setText("~₹" + taxBenefit.toLocaleString("en-IN"));
                    oView.byId("donationContextBanner").setText(
                        b.product_name + " has " + b.days_to_expiry + " day(s) until expiry with " +
                        b.stock_qty + " units in stock. Donating now prevents total waste and earns tax deduction on retail value."
                    );
                    oView.byId("donationUnits").setMax(b.stock_qty);
                    oView.byId("donationUnits").setValue(b.projected_units_expired || b.stock_qty);
                    oView.byId("unitsHint").setText("Max: " + b.stock_qty + " units available");
                    this._loadPartners(b.category);
                }.bind(this))
                .catch(function (err) {
                    MessageBox.error("Failed to load batch: " + err.message);
                });
        },

        _loadPartners: function (sCategory) {
            var oView = this.getView();
            fetch(API_BASE + "/charity/partners?category=" + encodeURIComponent(sCategory))
                .then(function (r) { return r.json(); })
                .then(function (data) {
                    this.getView().getModel("donationModel").setProperty("/partners", data.partners);
                    oView.byId("partnerCountText").setText(
                        data.total + " partners accept " + sCategory + " — sorted by distance"
                    );
                }.bind(this))
                .catch(function () {
                    MessageToast.show("Could not load charity partners.");
                });
        },

        onPartnerSelect: function (oEvent) {
            var oItem    = oEvent.getParameter("listItem");
            var oCtx     = oItem.getBindingContext("donationModel");
            this._selectedPartner = oCtx.getObject();
            this.getView().byId("nextBtn").setEnabled(true);
            MessageToast.show(this._selectedPartner.name + " selected");
        },

        onNext: function () {
            if (!this._selectedPartner) {
                MessageToast.show("Please select a charity partner first.");
                return;
            }
            this._goToStep2();
        },

        _goToStep2: function () {
            var oView = this.getView();
            var p = this._selectedPartner;
            var b = this._batchData;

            oView.byId("selectedPartnerName").setText(p.name + " — " + p.type);
            oView.byId("selectedPartnerContact").setText(
                p.contact_person + "  |  " + p.phone + "  |  " + p.email
            );
            oView.byId("selectedPartnerAddress").setText(
                p.address + "  |  " + p.distance_km + " km away  |  " + p.operating_hours
            );

            var nUnits = oView.byId("donationUnits").getValue();
            this._updateImpact(nUnits);

            oView.byId("step1Panel").setVisible(false);
            oView.byId("step2Panel").setVisible(true);
            oView.byId("nextBtn").setVisible(false);
            oView.byId("backBtn").setVisible(true);
            oView.byId("submitBtn").setVisible(true);

            // Step indicator — Text has no setStyle(); toggle CSS class instead
            oView.byId("step2Icon").setSrc("sap-icon://circle-task-2");
            oView.byId("step2Icon").setColor("#006DBE");
            oView.byId("step2Text").addStyleClass("shelfsense-step-active");
            oView.byId("step2Text").removeStyleClass("shelfsense-step-inactive");

            this._currentStep = 2;
        },

        onUnitsChange: function (oEvent) {
            var nUnits = oEvent.getParameter("value");
            this._updateImpact(nUnits);
        },

        _updateImpact: function (nUnits) {
            if (!this._batchData) return;
            var b = this._batchData;
            var units       = parseInt(nUnits) || 0;
            var wasteAvoided = units * b.cost_price;
            var taxBenefit  = Math.round(units * b.retail_price * 0.25);
            var meals       = Math.round(units * 2.5);

            var oView = this.getView();
            oView.byId("impactUnits").setText(units + " units");
            oView.byId("impactTaxSaving").setText("₹" + taxBenefit.toLocaleString("en-IN"));
            oView.byId("impactWasteAvoided").setText("₹" + Math.round(wasteAvoided).toLocaleString("en-IN"));
            oView.byId("impactMeals").setText("~" + meals + " meals");
        },

        onSubmitDonation: function () {
            var oView   = this.getView();
            var b       = this._batchData;
            var p       = this._selectedPartner;
            var nUnits  = parseInt(oView.byId("donationUnits").getValue());
            var sNotes  = oView.byId("donationNotes").getValue();
            var oPickup = oView.byId("pickupTime").getDateValue();
            var sPickup = oPickup ? oPickup.toISOString() : "";

            if (!nUnits || nUnits < 1) {
                MessageToast.show("Please enter the number of units to donate.");
                return;
            }

            MessageBox.confirm(
                "Confirm donation of " + nUnits + " units of " + b.product_name +
                " to " + p.name + "?\n\nThis will be scheduled and logged.",
                {
                    title: "Confirm Donation",
                    actions: [MessageBox.Action.OK, MessageBox.Action.CANCEL],
                    onClose: function (sResult) {
                        if (sResult !== MessageBox.Action.OK) return;
                        fetch(API_BASE + "/charity/donate", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                batch_id:    b.batch_id,
                                partner_id:  p.partner_id,
                                units:       nUnits,
                                pickup_time: sPickup,
                                notes:       sNotes,
                                approved_by: "store_manager"
                            })
                        })
                        .then(function (r) { return r.json(); })
                        .then(function (data) {
                            this._showSuccess(data, nUnits, p);
                        }.bind(this))
                        .catch(function (err) {
                            MessageBox.error("Donation failed: " + err.message);
                        });
                    }.bind(this)
                }
            );
        },

        _showSuccess: function (data, nUnits, p) {
            var oView = this.getView();
            var b = this._batchData;
            var meals = Math.round(nUnits * 2.5);
            var taxBenefit = Math.round(nUnits * b.retail_price * 0.25);

            oView.byId("step2Panel").setVisible(false);
            oView.byId("submitBtn").setVisible(false);
            oView.byId("cancelBtn").setVisible(false);
            oView.byId("step3Panel").setVisible(true);

            oView.byId("successMsg").setText(
                nUnits + " units of " + b.product_name + " successfully scheduled for donation to " +
                p.name + ". Estimated ~" + meals + " meals enabled and ₹" +
                taxBenefit.toLocaleString("en-IN") + " tax benefit for your store."
            );
            oView.byId("donationIdText").setText("Donation ID: " + data.donation.donation_id);

            // Step 3 indicator
            oView.byId("step3Icon").setSrc("sap-icon://sys-enter-2");
            oView.byId("step3Icon").setColor("#107e3e");
            oView.byId("step3Text").addStyleClass("shelfsense-step-done");
            oView.byId("step3Text").removeStyleClass("shelfsense-step-inactive");
        },

        _resetSteps: function () {
            var oView = this.getView();
            oView.byId("step1Panel").setVisible(true);
            oView.byId("step2Panel").setVisible(false);
            oView.byId("step3Panel").setVisible(false);
            oView.byId("nextBtn").setVisible(true);
            oView.byId("nextBtn").setEnabled(false);
            oView.byId("submitBtn").setVisible(false);
            oView.byId("backBtn").setVisible(false);
            oView.byId("cancelBtn").setVisible(true);
            oView.byId("step1Icon").setSrc("sap-icon://circle-task-2");
            oView.byId("step1Icon").setColor("#006DBE");
            oView.byId("step2Icon").setSrc("sap-icon://circle-task");
            oView.byId("step2Icon").setColor("#aaa");
            oView.byId("step2Text").addStyleClass("shelfsense-step-inactive");
            oView.byId("step2Text").removeStyleClass("shelfsense-step-active");
            oView.byId("step3Icon").setSrc("sap-icon://circle-task");
            oView.byId("step3Icon").setColor("#aaa");
            oView.byId("step3Text").addStyleClass("shelfsense-step-inactive");
            oView.byId("step3Text").removeStyleClass("shelfsense-step-done");
        },

        onBack: function () {
            var oView = this.getView();
            oView.byId("step2Panel").setVisible(false);
            oView.byId("step1Panel").setVisible(true);
            oView.byId("backBtn").setVisible(false);
            oView.byId("submitBtn").setVisible(false);
            oView.byId("nextBtn").setVisible(true);
            oView.byId("step2Icon").setSrc("sap-icon://circle-task");
            oView.byId("step2Icon").setColor("#aaa");
            oView.byId("step2Text").addStyleClass("shelfsense-step-inactive");
            oView.byId("step2Text").removeStyleClass("shelfsense-step-active");
            this._currentStep = 1;
        },

        onNavBack: function () {
            this.getOwnerComponent().getRouter().navTo("dashboard");
        },

        onGoHome: function () {
            this.getOwnerComponent().getRouter().navTo("dashboard");
        },

        onViewDonations: function () {
            fetch(API_BASE + "/charity/donations")
                .then(function (r) { return r.json(); })
                .then(function (data) {
                    if (data.total === 0) {
                        MessageBox.information("No donations logged yet.");
                        return;
                    }
                    var sMsg = data.total + " donation(s) today:\n\n" +
                        data.donations.map(function (d) {
                            return "• " + d.donation_id + "  |  " + d.batch_id +
                                "  →  " + d.partner_name + "\n  " +
                                d.units_donated + " units  |  Status: " + d.status.toUpperCase();
                        }).join("\n\n");
                    MessageBox.information(sMsg, { title: "Donation Log (" + data.total + ")" });
                });
        }
    });
});
