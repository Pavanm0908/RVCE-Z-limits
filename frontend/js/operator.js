/**
 * PAPYRON — Operator Panel Logic
 */
(function () {
  "use strict";

  const api = window.PapyronAPI;

  const state = {
    currentTrackingId: null,
    isFetching: false
  };

  const el = {
    sidebar: document.getElementById("sidebar"),
    sidebarBackdrop: document.getElementById("sidebarBackdrop"),
    collapseBtn: document.getElementById("collapseSidebarBtn"),
    mobileMenuBtn: document.getElementById("mobileMenuBtn"),
    wsPill: document.getElementById("wsStatusPill"),
    wsLabel: document.getElementById("wsStatusLabel"),
    lastSyncLabel: document.getElementById("lastSyncLabel"),

    searchForm: document.getElementById("opSearchForm"),
    searchInput: document.getElementById("opSearchInput"),
    searchBtn: document.getElementById("opSearchBtn"),
    searchFeedback: document.getElementById("opSearchFeedback"),

    shipmentCard: document.getElementById("opShipmentCard"),
    infoContainer: document.getElementById("opShipmentInfo"),

    updateForm: document.getElementById("opUpdateForm"),
    statusSelect: document.getElementById("opStatusSelect"),
    remarksInput: document.getElementById("opRemarksInput"),
    updateBtn: document.getElementById("opUpdateBtn"),
    updateFeedback: document.getElementById("opUpdateFeedback"),
    apiResponseBox: document.getElementById("opApiResponseBox"),
    apiResponsePre: document.getElementById("opApiResponsePre")
  };

  function updateWsIndicator(mode, label) {
    el.wsPill.className = "status-pill " + mode;
    el.wsLabel.textContent = label;
  }

  function renderShipmentInfo(shipment) {
    api.clearElement(el.infoContainer);

    const fields = [
      ["Tracking ID", shipment.tracking_id, true],
      ["Current Status", null, false, shipment.status],
      ["Product", shipment.product, false],
      ["Quantity", String(shipment.quantity), true],
      ["Origin", shipment.origin, false],
      ["Destination", shipment.destination, false],
      ["Created At", api.formatTimestamp(shipment.created_at), false],
      ["Updated At", api.formatTimestamp(shipment.updated_at), false]
    ];

    fields.forEach(function (f) {
      const box = document.createElement("div");
      box.className = "detail-item";

      const label = document.createElement("div");
      label.className = "detail-label";
      label.textContent = f[0];

      const value = document.createElement("div");
      value.className = "detail-value" + (f[2] ? " mono" : "");
      if (f[0] === "Current Status") {
        value.appendChild(api.createStatusBadge(f[3]));
      } else {
        value.textContent = f[1];
      }

      box.appendChild(label);
      box.appendChild(value);
      el.infoContainer.appendChild(box);
    });

    el.statusSelect.value = api.VALID_STATUSES.includes(shipment.status) ? shipment.status : "Created";
    el.shipmentCard.classList.remove("hidden");
  }

  async function lookupShipment(trackingId, silent) {
    const id = String(trackingId || "").trim();
    if (!id) {
      el.searchFeedback.className = "alert alert-error";
      el.searchFeedback.textContent = "Please enter a tracking ID.";
      return;
    }

    if (state.isFetching) return;
    state.isFetching = true;
    if (!silent) {
      el.searchFeedback.classList.add("hidden");
      el.searchBtn.disabled = true;
      el.searchBtn.textContent = "Searching...";
    }

    try {
      const shipment = await api.getShipment(id);
      state.currentTrackingId = shipment.tracking_id;
      el.lastSyncLabel.textContent = api.formatRelativeTime(new Date());
      renderShipmentInfo(shipment);
    } catch (err) {
      if (!silent) {
        state.currentTrackingId = null;
        el.shipmentCard.classList.add("hidden");
        el.searchFeedback.className = "alert alert-error";
        el.searchFeedback.textContent = "Lookup failed: " + err.message;
      }
    } finally {
      state.isFetching = false;
      if (!silent) {
        el.searchBtn.disabled = false;
        el.searchBtn.textContent = "Find Shipment";
      }
    }
  }

  async function handleStatusUpdate(event) {
    event.preventDefault();
    if (!state.currentTrackingId) return;

    el.updateFeedback.classList.add("hidden");
    el.apiResponseBox.classList.add("hidden");

    const status = el.statusSelect.value;
    const remarks = el.remarksInput.value.trim();

    if (!api.VALID_STATUSES.includes(status)) {
      el.updateFeedback.className = "alert alert-error";
      el.updateFeedback.textContent = "Please select a valid shipment status.";
      return;
    }

    el.updateBtn.disabled = true;
    el.updateBtn.textContent = "Updating...";

    try {
      const updated = await api.updateShipmentStatus(state.currentTrackingId, {
        status: status,
        remarks: remarks
      });

      el.updateFeedback.className = "alert alert-success";
      el.updateFeedback.textContent = "Shipment status updated successfully.";
      el.apiResponsePre.textContent = JSON.stringify(updated, null, 2);
      el.apiResponseBox.classList.remove("hidden");

      renderShipmentInfo(updated);
      el.remarksInput.value = "";
      el.lastSyncLabel.textContent = api.formatRelativeTime(new Date());
    } catch (err) {
      el.updateFeedback.className = "alert alert-error";
      el.updateFeedback.textContent = "Status update failed: " + err.message;
    } finally {
      el.updateBtn.disabled = false;
      el.updateBtn.textContent = "Update Status";
    }
  }

  function init() {
    el.collapseBtn.addEventListener("click", function () {
      el.sidebar.classList.toggle("collapsed");
    });

    el.mobileMenuBtn.addEventListener("click", function () {
      el.sidebar.classList.add("mobile-open");
      el.sidebarBackdrop.classList.add("visible");
    });

    el.sidebarBackdrop.addEventListener("click", function () {
      el.sidebar.classList.remove("mobile-open");
      el.sidebarBackdrop.classList.remove("visible");
    });

    el.searchForm.addEventListener("submit", function (e) {
      e.preventDefault();
      lookupShipment(el.searchInput.value, false);
    });

    el.updateForm.addEventListener("submit", handleStatusUpdate);

    const wsClient = api.createWebSocketClient({
      onStateChange: updateWsIndicator,
      onOpen: function () {
        if (state.currentTrackingId) {
          lookupShipment(state.currentTrackingId, true);
        }
      },
      onEvent: function (payload) {
        if (state.currentTrackingId && payload.tracking_id === state.currentTrackingId) {
          lookupShipment(state.currentTrackingId, true);
        }
      }
    });
    wsClient.start();
  }

  init();
})();
