/**
 * PAPYRON — Shared API, Formatting, Safe DOM & WebSocket Utility Layer
 * Uses relative same-origin URLs served by FastAPI.
 */
(function (window) {
  "use strict";

  const VALID_STATUSES = [
    "Created",
    "Dispatched",
    "In Transit",
    "Out for Delivery",
    "Delayed",
    "Delivered"
  ];

  const STATUS_META = {
    "Created": { className: "badge-created", color: "#94A3B8" },
    "Dispatched": { className: "badge-dispatched", color: "#818CF8" },
    "In Transit": { className: "badge-in-transit", color: "#38BDF8" },
    "Out for Delivery": { className: "badge-out-for-delivery", color: "#A78BFA" },
    "Delayed": { className: "badge-delayed", color: "#F59E0B" },
    "Delivered": { className: "badge-delivered", color: "#34D399" }
  };

  function getStatusMeta(status) {
    return STATUS_META[status] || { className: "badge-created", color: "#94A3B8" };
  }

  function createStatusBadge(status) {
    const span = document.createElement("span");
    const meta = getStatusMeta(status);
    span.className = "badge " + meta.className;
    span.textContent = status || "Unknown";
    return span;
  }

  function formatTimestamp(isoString) {
    if (!isoString) return "—";
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return String(isoString);
    return date.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
  }

  function formatRelativeTime(dateObj) {
    if (!dateObj || Number.isNaN(dateObj.getTime())) return "Not synced yet";
    return "Last synced: " + dateObj.toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
  }

  async function requestJson(url, options) {
    const fetchOptions = Object.assign({
      headers: {
        "Accept": "application/json"
      }
    }, options || {});

    let response;
    try {
      response = await fetch(url, fetchOptions);
    } catch (networkErr) {
      const err = new Error("Network error: unable to reach the PAPYRON server.");
      err.cause = networkErr;
      err.status = 0;
      throw err;
    }

    const contentType = response.headers.get("content-type") || "";
    let data = null;

    if (contentType.includes("application/json")) {
      try {
        data = await response.json();
      } catch (_) {
        data = null;
      }
    } else {
      try {
        data = await response.text();
      } catch (_) {
        data = null;
      }
    }

    if (!response.ok) {
      let detail = "Request failed with HTTP " + response.status;
      if (data && typeof data === "object") {
        if (typeof data.detail === "string") {
          detail = data.detail;
        } else if (Array.isArray(data.detail)) {
          detail = data.detail.map(function (item) {
            const loc = Array.isArray(item.loc) ? item.loc.slice(1).join(".") : "";
            return loc ? (loc + ": " + item.msg) : (item.msg || "Validation error");
          }).join(" | ");
        } else if (typeof data.message === "string") {
          detail = data.message;
        }
      }
      const err = new Error(detail);
      err.status = response.status;
      err.payload = data;
      throw err;
    }

    return data;
  }

  const api = {
    VALID_STATUSES: VALID_STATUSES,
    getStatusMeta: getStatusMeta,
    createStatusBadge: createStatusBadge,
    formatTimestamp: formatTimestamp,
    formatRelativeTime: formatRelativeTime,

    async getHealth() {
      return requestJson("/api/health", { method: "GET" });
    },

    async getShipments() {
      const data = await requestJson("/api/shipments", { method: "GET" });
      return Array.isArray(data) ? data : [];
    },

    async getShipment(trackingId) {
      const id = encodeURIComponent(String(trackingId || "").trim());
      return requestJson("/api/shipments/" + id, { method: "GET" });
    },

    async getShipmentHistory(trackingId) {
      const id = encodeURIComponent(String(trackingId || "").trim());
      const data = await requestJson("/api/shipments/" + id + "/history", { method: "GET" });
      return Array.isArray(data) ? data : [];
    },

    async createShipment(payload) {
      return requestJson("/api/shipments", {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });
    },

    async updateShipmentStatus(trackingId, payload) {
      const id = encodeURIComponent(String(trackingId || "").trim());
      return requestJson("/api/shipments/" + id + "/status", {
        method: "PATCH",
        headers: {
          "Accept": "application/json",
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });
    },

    createWebSocketClient(handlers) {
      const cb = handlers || {};
      let ws = null;
      let stopped = false;
      let reconnectAttempts = 0;
      let reconnectTimer = null;
      const maxDelayMs = 15000;
      const baseDelayMs = 1000;

      function getWsUrl() {
        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        return protocol + "//" + window.location.host + "/ws/shipments";
      }

      function scheduleReconnect() {
        if (stopped || reconnectTimer !== null) return;
        const expDelay = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, reconnectAttempts));
        reconnectAttempts += 1;
        if (typeof cb.onStateChange === "function") {
          cb.onStateChange("connecting", "Reconnecting...");
        }
        reconnectTimer = window.setTimeout(function () {
          reconnectTimer = null;
          connect();
        }, expDelay);
      }

      function connect() {
        if (stopped) return;
        if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
          return;
        }

        if (typeof cb.onStateChange === "function") {
          cb.onStateChange("connecting", "Connecting...");
        }

        try {
          ws = new WebSocket(getWsUrl());
        } catch (_) {
          if (typeof cb.onStateChange === "function") {
            cb.onStateChange("disconnected", "Disconnected");
          }
          scheduleReconnect();
          return;
        }

        ws.addEventListener("open", function () {
          const isReconnect = reconnectAttempts > 0;
          reconnectAttempts = 0;
          if (typeof cb.onStateChange === "function") {
            cb.onStateChange("connected", "Live");
          }
          if (typeof cb.onOpen === "function") {
            cb.onOpen(isReconnect);
          }
        });

        ws.addEventListener("message", function (event) {
          let payload = null;
          try {
            payload = JSON.parse(event.data);
          } catch (_) {
            return;
          }
          if (payload && (payload.event === "shipment_created" || payload.event === "shipment_updated")) {
            if (typeof cb.onEvent === "function") {
              cb.onEvent(payload);
            }
          }
        });

        ws.addEventListener("error", function () {
        });

        ws.addEventListener("close", function () {
          ws = null;
          if (typeof cb.onStateChange === "function") {
            cb.onStateChange("disconnected", "Disconnected");
          }
          if (!stopped) {
            scheduleReconnect();
          }
        });
      }

      return {
        start: connect,
        stop: function () {
          stopped = true;
          if (reconnectTimer !== null) {
            window.clearTimeout(reconnectTimer);
            reconnectTimer = null;
          }
          if (ws) {
            ws.close();
            ws = null;
          }
        }
      };
    },

    async copyText(text) {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.left = "-9999px";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(textarea);
      return ok;
    },

    clearElement(el) {
      while (el && el.firstChild) {
        el.removeChild(el.firstChild);
      }
    }
  };

  window.PapyronAPI = api;
})(window);
