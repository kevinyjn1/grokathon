/* Shared drawing for the phones, the board, and the parts page. */
(function () {
  function clean(value) {
    if (value == null || value !== value) return "";
    const text = String(value);
    if (text === "undefined" || text === "null" || text === "NaN") return "";
    return text;
  }

  function money(value) {
    const number = Number(value);
    return Number.isFinite(number) ? `$${number}` : "";
  }

  function age(seconds) {
    const number = Number(seconds);
    if (!Number.isFinite(number) || number < 0) return "";
    if (number > 90) {
      const mins = Math.max(1, Math.round(number / 60));
      return mins === 1 ? "1 minute ago" : `${mins} minutes ago`;
    }
    return `${number} s`;
  }

  function clockNow() {
    return new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }

  function runId(value) {
    const text = clean(value);
    return text ? text.slice(0, 8) : "";
  }

  function reduced() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function strip(stops, kind) {
    const node = document.createElement("div");
    node.className = `strip ${kind || ""}`;
    const line = document.createElement("div");
    line.className = "strip-line";
    node.appendChild(line);
    (stops || []).forEach((name) => {
      const stop = document.createElement("div");
      stop.className = "stop";
      const mark = document.createElement("i");
      const label = document.createElement("span");
      label.textContent = clean(name);
      stop.append(mark, label);
      node.appendChild(stop);
    });
    if (stops && stops.length) {
      node.setAttribute("aria-label", stops.join(", "));
    }
    return node;
  }

  window.Desk = { clean, money, age, clockNow, runId, reduced, strip };
})();
