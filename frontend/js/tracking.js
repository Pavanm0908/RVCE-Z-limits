/**
 * PAPYRON — Customer Tracking Interface (Read-Only)
 */
(function () {
  "use strict";

  const api = window.PapyronAPI;

  const state = {
    currentTrackingId: null,
    isFetching: false
  };

  const el = {
    wsPill: document.getElementById("wsStatusPill"),
    wsLabel: document.getElementById("wsStatusLabel"),
    form: document.getElementById("trackSearchForm"),
    input: document.getElementById("trackSearchInput"),
    submitBtn: document.getElementById("trackSearchBtn"),
    feedback: document.getElementById("trackFeedback"),
    resultCard: document.getElementById("trackResultCard"),
    detailsGrid: document.getElementById("trackDetailsGrid"),
    timelineContainer: document.getElementById("trackTimeline")
  };

  function updateWsIndicator(mode, label) {
    el.wsPill.className = "status-pill " + mode;
    el.wsLabel.textContent = label;
  }

  function renderTracking(shipment, history) {
    api.clearElement(el.detailsGrid);
    api.clearElement(el.timelineContainer);

    const fields = [
      ["Tracking ID", shipment.tracking_id, true],
      ["Current Status", null, false, shipment.status],
      ["Product", shipment.product, false],
      ["Quantity", String(shipment.quantity), true],
      ["Origin", shipment.origin, false],
      ["Destination", shipment.destination, false],
      ["Registered", api.formatTimestamp(shipment.created_at), false],
      ["Last Updated", api.formatTimestamp(shipment.updated_at), false]
    ];

    fields.forEach(function (f) {
      const item = document.createElement("div");
      item.className = "detail-item";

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

      item.appendChild(label);
      item.appendChild(value);
      el.detailsGrid.appendChild(item);
    });

    if (!history || history.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No tracking history events recorded yet.";
      el.timelineContainer.appendChild(empty);
    } else {
      history.slice().sort(function (a, b) {
        return new Date(a.created_at) - new Date(b.created_at);
      }).forEach(function (entry) {
        const node = document.createElement("div");
        node.className = "timeline-item";

        const head = document.createElement("div");
        head.className = "timeline-head";
        head.appendChild(api.createStatusBadge(entry.status));

        const time = document.createElement("span");
        time.className = "timeline-time";
        time.textContent = api.formatTimestamp(entry.created_at);
        head.appendChild(time);

        const remarks = document.createElement("p");
        remarks.className = "timeline-remarks";
        remarks.textContent = entry.remarks || "Status updated.";

        node.appendChild(head);
        node.appendChild(remarks);
        el.timelineContainer.appendChild(node);
      });
    }

    el.resultCard.classList.remove("hidden");
  }

  async function trackShipment(trackingId, silent) {
    const id = String(trackingId || "").trim();
    if (!id) {
      el.feedback.className = "alert alert-error";
      el.feedback.textContent = "Please enter a valid tracking ID.";
      return;
    }

    if (state.isFetching) return;
    state.isFetching = true;

    if (!silent) {
      el.feedback.classList.add("hidden");
      el.submitBtn.disabled = true;
      el.submitBtn.textContent = "Tracking...";
    }

    try {
      const results = await Promise.all([
        api.getShipment(id),
        api.getShipmentHistory(id)
      ]);
      const shipment = results[0];
      const history = results[1];
      state.currentTrackingId = shipment.tracking_id;
      renderTracking(shipment, history);
    } catch (err) {
      if (!silent) {
        state.currentTrackingId = null;
        el.resultCard.classList.add("hidden");
        el.feedback.className = "alert alert-error";
        el.feedback.textContent = "Shipment not found or unavailable: " + err.message;
      }
    } finally {
      state.isFetching = false;
      if (!silent) {
        el.submitBtn.disabled = false;
        el.submitBtn.textContent = "Track Shipment";
      }
    }
  }

  function init() {
    el.form.addEventListener("submit", function (e) {
      e.preventDefault();
      trackShipment(el.input.value, false);
    });

    const params = new URLSearchParams(window.location.search);
    const queryId = params.get("tracking_id");
    if (queryId) {
      el.input.value = queryId;
      trackShipment(queryId, false);
    }

    const wsClient = api.createWebSocketClient({
      onStateChange: updateWsIndicator,
      onOpen: function () {
        if (state.currentTrackingId) {
          trackShipment(state.currentTrackingId, true);
        }
      },
      onEvent: function (payload) {
        if (state.currentTrackingId && payload.tracking_id === state.currentTrackingId) {
          trackShipment(state.currentTrackingId, true);
        }
      }
    });
    wsClient.start();
  }

  init();
})();
