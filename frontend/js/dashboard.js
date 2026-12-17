/**
 * PAPYRON — Logistics Dashboard, Shipment Management, Registration & Details
 */
(function () {
  "use strict";

  const api = window.PapyronAPI;

  const state = {
    shipments: [],
    isFetching: false,
    pendingRefetch: false,
    lastSynced: null,
    activeView: "dashboard",
    selectedTrackingId: null
  };

  const el = {
    sidebar: document.getElementById("sidebar"),
    sidebarBackdrop: document.getElementById("sidebarBackdrop"),
    collapseBtn: document.getElementById("collapseSidebarBtn"),
    mobileMenuBtn: document.getElementById("mobileMenuBtn"),
    navButtons: document.querySelectorAll("[data-view]"),
    views: document.querySelectorAll(".view-section"),
    pageTitle: document.getElementById("pageTitle"),
    pageSubtitle: document.getElementById("pageSubtitle"),
    wsPill: document.getElementById("wsStatusPill"),
    wsLabel: document.getElementById("wsStatusLabel"),
    lastSyncLabel: document.getElementById("lastSyncLabel"),
    globalBanner: document.getElementById("globalBanner"),
    refreshBtn: document.getElementById("refreshDataBtn"),

    kpiTotal: document.getElementById("kpiTotal"),
    kpiInTransit: document.getElementById("kpiInTransit"),
    kpiDelivered: document.getElementById("kpiDelivered"),
    kpiDelayed: document.getElementById("kpiDelayed"),

    distributionContainer: document.getElementById("statusDistribution"),
    recentActivityContainer: document.getElementById("recentActivity"),

    dashSearch: document.getElementById("dashSearchInput"),
    dashFilter: document.getElementById("dashStatusFilter"),
    dashTableBody: document.getElementById("dashTableBody"),

    mgmtSearch: document.getElementById("mgmtSearchInput"),
    mgmtFilter: document.getElementById("mgmtStatusFilter"),
    mgmtTableBody: document.getElementById("mgmtTableBody"),

    registerForm: document.getElementById("registerShipmentForm"),
    regProduct: document.getElementById("regProduct"),
    regQuantity: document.getElementById("regQuantity"),
    regOrigin: document.getElementById("regOrigin"),
    regDestination: document.getElementById("regDestination"),
    regSubmitBtn: document.getElementById("regSubmitBtn"),
    regFeedback: document.getElementById("regFeedback"),
    regResultBox: document.getElementById("regResultBox"),
    regResultId: document.getElementById("regResultId"),
    regCopyBtn: document.getElementById("regCopyBtn"),
    regViewDetailsBtn: document.getElementById("regViewDetailsBtn"),

    detailsModal: document.getElementById("detailsModal"),
    closeModalBtn: document.getElementById("closeModalBtn"),
    modalTitle: document.getElementById("modalTrackingTitle"),
    modalContent: document.getElementById("modalContent")
  };

  const VIEW_META = {
    dashboard: {
      title: "Logistics Dashboard",
      subtitle: "Real-time paper shipment visibility & fleet overview"
    },
    shipments: {
      title: "Shipment Management",
      subtitle: "Search, filter, and inspect active paper shipments"
    },
    register: {
      title: "Register Shipment",
      subtitle: "Create a new shipment record and generate a tracking ID"
    }
  };

  function showGlobalBanner(message, type) {
    if (!message) {
      el.globalBanner.classList.add("hidden");
      el.globalBanner.textContent = "";
      return;
    }
    el.globalBanner.className = "alert alert-" + (type || "info");
    el.globalBanner.textContent = message;
  }

  function updateWsIndicator(mode, label) {
    el.wsPill.className = "status-pill " + mode;
    el.wsLabel.textContent = label;
  }

  function switchView(viewName) {
    if (!VIEW_META[viewName]) return;
    state.activeView = viewName;

    el.navButtons.forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-view") === viewName);
    });

    el.views.forEach(function (sec) {
      sec.classList.toggle("active", sec.id === "view-" + viewName);
    });

    el.pageTitle.textContent = VIEW_META[viewName].title;
    el.pageSubtitle.textContent = VIEW_META[viewName].subtitle;

    el.sidebar.classList.remove("mobile-open");
    el.sidebarBackdrop.classList.remove("visible");
  }

  function renderKpis() {
    const total = state.shipments.length;
    const inTransit = state.shipments.filter(function (s) { return s.status === "In Transit"; }).length;
    const delivered = state.shipments.filter(function (s) { return s.status === "Delivered"; }).length;
    const delayed = state.shipments.filter(function (s) { return s.status === "Delayed"; }).length;

    el.kpiTotal.textContent = String(total);
    el.kpiInTransit.textContent = String(inTransit);
    el.kpiDelivered.textContent = String(delivered);
    el.kpiDelayed.textContent = String(delayed);
  }

  function renderStatusDistribution() {
    api.clearElement(el.distributionContainer);
    const total = state.shipments.length;

    if (total === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No shipments available to plot status distribution.";
      el.distributionContainer.appendChild(empty);
      return;
    }

    api.VALID_STATUSES.forEach(function (status) {
      const count = state.shipments.filter(function (s) { return s.status === status; }).length;
      const pct = total > 0 ? Math.round((count / total) * 100) : 0;
      const meta = api.getStatusMeta(status);

      const row = document.createElement("div");
      row.className = "dist-row";

      const metaRow = document.createElement("div");
      metaRow.className = "dist-meta";

      const label = document.createElement("span");
      label.textContent = status;

      const countSpan = document.createElement("span");
      countSpan.className = "dist-count";
      countSpan.textContent = count + " (" + pct + "%)";

      metaRow.appendChild(label);
      metaRow.appendChild(countSpan);

      const track = document.createElement("div");
      track.className = "dist-track";

      const fill = document.createElement("div");
      fill.className = "dist-fill";
      fill.style.width = pct + "%";
      fill.style.backgroundColor = meta.color;

      track.appendChild(fill);
      row.appendChild(metaRow);
      row.appendChild(track);
      el.distributionContainer.appendChild(row);
    });
  }

  function renderRecentActivity() {
    api.clearElement(el.recentActivityContainer);

    if (state.shipments.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No recent shipment activity recorded yet.";
      el.recentActivityContainer.appendChild(empty);
      return;
    }

    const sorted = state.shipments.slice().sort(function (a, b) {
      return new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at);
    }).slice(0, 6);

    sorted.forEach(function (s) {
      const item = document.createElement("div");
      item.className = "activity-item";
      item.setAttribute("role", "button");
      item.setAttribute("tabindex", "0");
      item.addEventListener("click", function () { openDetailsModal(s.tracking_id); });
      item.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openDetailsModal(s.tracking_id);
        }
      });

      const main = document.createElement("div");
      main.className = "activity-main";

      const idEl = document.createElement("span");
      idEl.className = "activity-id";
      idEl.textContent = s.tracking_id;

      const routeEl = document.createElement("span");
      routeEl.className = "activity-route";
      routeEl.textContent = s.product + " (" + s.quantity + ") • " + s.origin + " → " + s.destination;

      main.appendChild(idEl);
      main.appendChild(routeEl);

      const side = document.createElement("div");
      side.className = "activity-side";
      side.appendChild(api.createStatusBadge(s.status));

      const timeEl = document.createElement("span");
      timeEl.className = "activity-time";
      timeEl.textContent = api.formatTimestamp(s.updated_at || s.created_at);
      side.appendChild(timeEl);

      item.appendChild(main);
      item.appendChild(side);
      el.recentActivityContainer.appendChild(item);
    });
  }

  function filterShipments(query, statusFilter) {
    const q = String(query || "").trim().toLowerCase();
    return state.shipments.filter(function (s) {
      if (statusFilter && statusFilter !== "ALL" && s.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return [s.tracking_id, s.product, s.origin, s.destination]
        .some(function (field) {
          return String(field || "").toLowerCase().includes(q);
        });
    });
  }

  function renderTable(tbody, list, emptyMsg) {
    api.clearElement(tbody);

    if (list.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 7;
      td.className = "empty-state";
      td.textContent = emptyMsg;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    list.forEach(function (s) {
      const tr = document.createElement("tr");

      const tdId = document.createElement("td");
      const idBtn = document.createElement("button");
      idBtn.type = "button";
      idBtn.className = "tracking-link";
      idBtn.textContent = s.tracking_id;
      idBtn.addEventListener("click", function () { openDetailsModal(s.tracking_id); });
      tdId.appendChild(idBtn);

      const tdProduct = document.createElement("td");
      tdProduct.textContent = s.product;

      const tdQty = document.createElement("td");
      tdQty.className = "mono";
      tdQty.textContent = String(s.quantity);

      const tdRoute = document.createElement("td");
      tdRoute.textContent = s.origin + " → " + s.destination;

      const tdStatus = document.createElement("td");
      tdStatus.appendChild(api.createStatusBadge(s.status));

      const tdUpdated = document.createElement("td");
      tdUpdated.className = "text-secondary";
      tdUpdated.textContent = api.formatTimestamp(s.updated_at || s.created_at);

      const tdAction = document.createElement("td");
      const viewBtn = document.createElement("button");
      viewBtn.type = "button";
      viewBtn.className = "btn btn-secondary btn-sm";
      viewBtn.textContent = "Details";
      viewBtn.addEventListener("click", function () { openDetailsModal(s.tracking_id); });
      tdAction.appendChild(viewBtn);

      tr.appendChild(tdId);
      tr.appendChild(tdProduct);
      tr.appendChild(tdQty);
      tr.appendChild(tdRoute);
      tr.appendChild(tdStatus);
      tr.appendChild(tdUpdated);
      tr.appendChild(tdAction);
      tbody.appendChild(tr);
    });
  }

  function renderAllTables() {
    const dashList = filterShipments(el.dashSearch.value, el.dashFilter.value);
    renderTable(
      el.dashTableBody,
      dashList,
      state.shipments.length === 0 ? "No shipments registered yet." : "No shipments match your search or filter."
    );

    const mgmtList = filterShipments(el.mgmtSearch.value, el.mgmtFilter.value);
    renderTable(
      el.mgmtTableBody,
      mgmtList,
      state.shipments.length === 0 ? "No shipments registered yet." : "No shipments match your search or filter."
    );
  }

  async function fetchShipments() {
    if (state.isFetching) {
      state.pendingRefetch = true;
      return;
    }

    state.isFetching = true;
    el.refreshBtn.disabled = true;

    try {
      const data = await api.getShipments();
      state.shipments = data;
      state.lastSynced = new Date();
      el.lastSyncLabel.textContent = api.formatRelativeTime(state.lastSynced);
      showGlobalBanner("", "");

      renderKpis();
      renderStatusDistribution();
      renderRecentActivity();
      renderAllTables();

      if (state.selectedTrackingId && el.detailsModal.classList.contains("open")) {
        loadDetailsContent(state.selectedTrackingId);
      }
    } catch (err) {
      showGlobalBanner("Failed to sync shipments: " + err.message, "error");
    } finally {
      state.isFetching = false;
      el.refreshBtn.disabled = false;
      if (state.pendingRefetch) {
        state.pendingRefetch = false;
        fetchShipments();
      }
    }
  }

  async function loadDetailsContent(trackingId) {
    el.modalTitle.textContent = trackingId;
    api.clearElement(el.modalContent);

    const loading = document.createElement("div");
    loading.className = "empty-state";
    const spinner = document.createElement("span");
    spinner.className = "spinner";
    const text = document.createElement("span");
    text.textContent = "Loading shipment details and history...";
    loading.appendChild(spinner);
    loading.appendChild(text);
    el.modalContent.appendChild(loading);

    try {
      const results = await Promise.all([
        api.getShipment(trackingId),
        api.getShipmentHistory(trackingId)
      ]);
      const shipment = results[0];
      const history = results[1];

      api.clearElement(el.modalContent);

      const grid = document.createElement("div");
      grid.className = "detail-grid";

      const fields = [
        ["Tracking ID", shipment.tracking_id, true],
        ["Status", null, false, shipment.status],
        ["Product", shipment.product, false],
        ["Quantity", String(shipment.quantity), true],
        ["Origin", shipment.origin, false],
        ["Destination", shipment.destination, false],
        ["Created At", api.formatTimestamp(shipment.created_at), false],
        ["Last Updated", api.formatTimestamp(shipment.updated_at), false]
      ];

      fields.forEach(function (f) {
        const box = document.createElement("div");
        box.className = "detail-item";

        const label = document.createElement("div");
        label.className = "detail-label";
        label.textContent = f[0];

        const value = document.createElement("div");
        value.className = "detail-value" + (f[2] ? " mono" : "");
        if (f[0] === "Status") {
          value.appendChild(api.createStatusBadge(f[3]));
        } else {
          value.textContent = f[1];
        }

        box.appendChild(label);
        box.appendChild(value);
        grid.appendChild(box);
      });

      el.modalContent.appendChild(grid);

      const historyTitle = document.createElement("h3");
      historyTitle.className = "card-title";
      historyTitle.textContent = "Chronological History";
      el.modalContent.appendChild(historyTitle);

      if (history.length === 0) {
        const emptyHist = document.createElement("div");
        emptyHist.className = "empty-state";
        emptyHist.textContent = "No history entries found for this shipment.";
        el.modalContent.appendChild(emptyHist);
      } else {
        const timeline = document.createElement("div");
        timeline.className = "timeline";

        history.slice().sort(function (a, b) {
          return new Date(a.created_at) - new Date(b.created_at);
        }).forEach(function (entry) {
          const item = document.createElement("div");
          item.className = "timeline-item";

          const head = document.createElement("div");
          head.className = "timeline-head";
          head.appendChild(api.createStatusBadge(entry.status));

          const time = document.createElement("span");
          time.className = "timeline-time";
          time.textContent = api.formatTimestamp(entry.created_at);
          head.appendChild(time);

          const remarks = document.createElement("p");
          remarks.className = "timeline-remarks";
          remarks.textContent = entry.remarks || "No remarks provided.";

          item.appendChild(head);
          item.appendChild(remarks);
          timeline.appendChild(item);
        });

        el.modalContent.appendChild(timeline);
      }
    } catch (err) {
      api.clearElement(el.modalContent);
      const alert = document.createElement("div");
      alert.className = "alert alert-error";
      alert.textContent = "Could not load shipment details: " + err.message;
      el.modalContent.appendChild(alert);
    }
  }

  function openDetailsModal(trackingId) {
    state.selectedTrackingId = trackingId;
    el.detailsModal.classList.add("open");
    loadDetailsContent(trackingId);
  }

  function closeDetailsModal() {
    el.detailsModal.classList.remove("open");
    state.selectedTrackingId = null;
  }

  async function handleRegisterSubmit(event) {
    event.preventDefault();
    el.regFeedback.classList.add("hidden");
    el.regResultBox.classList.add("hidden");

    const product = el.regProduct.value.trim();
    const quantity = Number(el.regQuantity.value);
    const origin = el.regOrigin.value.trim();
    const destination = el.regDestination.value.trim();

    if (!product || !origin || !destination || !Number.isInteger(quantity) || quantity <= 0) {
      el.regFeedback.className = "alert alert-error";
      el.regFeedback.textContent = "Please enter valid product, origin, destination, and a positive whole-number quantity.";
      return;
    }

    el.regSubmitBtn.disabled = true;
    const origText = el.regSubmitBtn.textContent;
    el.regSubmitBtn.textContent = "Registering...";

    try {
      const created = await api.createShipment({
        product: product,
        quantity: quantity,
        origin: origin,
        destination: destination
      });

      el.regResultId.textContent = created.tracking_id;
      el.regResultBox.classList.remove("hidden");
      el.regViewDetailsBtn.onclick = function () {
        openDetailsModal(created.tracking_id);
      };

      el.registerForm.reset();
      fetchShipments();
    } catch (err) {
      el.regFeedback.className = "alert alert-error";
      el.regFeedback.textContent = "Registration failed: " + err.message;
    } finally {
      el.regSubmitBtn.disabled = false;
      el.regSubmitBtn.textContent = origText;
    }
  }

  function initEvents() {
    el.navButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        switchView(btn.getAttribute("data-view"));
      });
    });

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

    el.refreshBtn.addEventListener("click", fetchShipments);

    el.dashSearch.addEventListener("input", renderAllTables);
    el.dashFilter.addEventListener("change", renderAllTables);
    el.mgmtSearch.addEventListener("input", renderAllTables);
    el.mgmtFilter.addEventListener("change", renderAllTables);

    el.registerForm.addEventListener("submit", handleRegisterSubmit);

    el.regCopyBtn.addEventListener("click", async function () {
      const id = el.regResultId.textContent.trim();
      if (!id) return;
      try {
        await api.copyText(id);
        const old = el.regCopyBtn.textContent;
        el.regCopyBtn.textContent = "Copied!";
        window.setTimeout(function () {
          el.regCopyBtn.textContent = old;
        }, 1500);
      } catch (_) {
        el.regFeedback.className = "alert alert-warning";
        el.regFeedback.textContent = "Could not copy automatically. Please copy the tracking ID manually.";
      }
    });

    el.closeModalBtn.addEventListener("click", closeDetailsModal);
    el.detailsModal.addEventListener("click", function (e) {
      if (e.target === el.detailsModal) closeDetailsModal();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && el.detailsModal.classList.contains("open")) {
        closeDetailsModal();
      }
    });
  }

  function init() {
    initEvents();
    fetchShipments();

    const wsClient = api.createWebSocketClient({
      onStateChange: updateWsIndicator,
      onOpen: function () {
        fetchShipments();
      },
      onEvent: function (payload) {
        fetchShipments();
        if (state.selectedTrackingId && payload.tracking_id === state.selectedTrackingId && el.detailsModal.classList.contains("open")) {
          loadDetailsContent(state.selectedTrackingId);
        }
      }
    });
    wsClient.start();
  }

  init();
})();
