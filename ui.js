/* Shared drawing for the phones, the board, and the parts page. */
(function () {
  const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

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

  function pin(className, size) {
    const icon = L.divIcon({
      className: "",
      html: `<div class="pin ${className}"></div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
    return icon;
  }

  function mountMap(holder) {
    const map = L.map(holder, {
      zoomControl: false,
      scrollWheelZoom: false,
      attributionControl: true,
    });
    L.tileLayer(TILES, { maxZoom: 19, attribution: "&copy; OpenStreetMap" }).addTo(map);
    map._layersOwn = {};
    map.fitBounds([[42.27, -83.75], [42.29, -83.72]]);
    return map;
  }

  function clearLayer(map, key) {
    if (map._layersOwn[key]) {
      map.removeLayer(map._layersOwn[key]);
      delete map._layersOwn[key];
    }
  }

  function line(map, key, points, style) {
    clearLayer(map, key);
    if (!points || !points.length) return null;
    const drawn = L.polyline(points, style).addTo(map);
    map._layersOwn[key] = drawn;
    return drawn;
  }

  function updateMap(map, spec) {
    if (!map) return;
    const scenic = spec.scenic || [];
    const direct = spec.direct || [];
    const chosen = spec.choice;
    const showScenic = !chosen || chosen === "scenic";
    const showDirect = !chosen || chosen === "direct";
    line(map, "scenicBase", showScenic ? scenic : [], {
      color: "#ffffff",
      weight: 9,
      opacity: chosen ? 1 : 0.55,
      lineCap: "round",
      lineJoin: "round",
    });
    const dots = line(map, "scenicDots", showScenic ? scenic : [], {
      color: "#1f6f62",
      weight: 5,
      opacity: chosen ? 1 : 0.55,
      dashArray: "0.1 10",
      lineCap: "round",
    });
    line(map, "direct", showDirect ? direct : [], {
      color: "#12251f",
      weight: 2.5,
      opacity: 0.6,
      dashArray: "7 7",
    });
    const start = (scenic[0] || direct[0]);
    const end = chosen === "direct" ? direct[direct.length - 1] : (scenic[scenic.length - 1] || direct[direct.length - 1]);
    place(map, "ross", start, pin("ross", 14), "Ross");
    place(map, "drop", end, pin("drop", 16), spec.dropName || "");
    const bounds = L.latLngBounds([].concat(showScenic ? scenic : [], showDirect ? direct : []));
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [28, 28] });
    if (chosen && dots && spec.animate && !reduced()) drawOn(dots, scenic);
    map.invalidateSize();
  }

  function place(map, key, point, icon, label) {
    clearLayer(map, key);
    if (!point) return;
    const marker = L.marker(point, { icon, interactive: false }).addTo(map);
    if (label) {
      marker.bindTooltip(label, { permanent: true, direction: "right", className: "pin-label", offset: [8, 0] });
    }
    map._layersOwn[key] = marker;
  }

  function drawOn(layer, points) {
    if (!points || points.length < 2) return;
    const started = performance.now();
    function frame(now) {
      const portion = Math.min(1, (now - started) / 600);
      const count = Math.max(2, Math.round(points.length * portion));
      layer.setLatLngs(points.slice(0, count));
      if (portion < 1) requestAnimationFrame(frame);
    }
    layer.setLatLngs(points.slice(0, 2));
    requestAnimationFrame(frame);
  }

  window.Desk = { clean, money, age, clockNow, runId, reduced, strip, mountMap, updateMap };
})();
