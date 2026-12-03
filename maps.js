/* One Map, one Map3DElement, and two StreetViewPanoramas for the page. Nothing from Google is stored. */
(function () {
  const counts = { map: 0, panorama: 0, map3d: 0 };
  window.__longwayMaps = counts;
  const preview = { kind: "", fps: null, reason: "" };
  window.__longwayPreview = preview;
  const INK = "#12251f";
  const GREEN = "#1f6f62";
  let map = null;
  let pano = null;
  let panoB = null;
  let passPano = null;
  let service = null;
  let map3d = null;
  let map3dLib = null;
  let map3dBox = null;
  let flatForVisit = false;
  let ready = null;
  let failed = false;
  let markers = [];
  let labels = [];
  let lines = [];
  let turnToken = 0;
  let onPick = null;
  let onIdle = null;
  let onMove = null;
  let riderMoved = false;
  let stepKey = "";
  let flying = false;
  let centerMode = false;
  let approachLive = false;
  let approachToken = 0;
  let gliding = false;
  const flightForce = new URLSearchParams(location.search).get("flight");

  const styles = [
    { featureType: "poi", stylers: [{ visibility: "off" }] },
    { featureType: "transit", stylers: [{ visibility: "off" }] },
    { featureType: "landscape", stylers: [{ color: "#e7eee6" }] },
    { featureType: "water", stylers: [{ color: "#c9ddd8" }] },
    { featureType: "road", elementType: "geometry", stylers: [{ color: "#f7faf6" }] },
    { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#d5dfd8" }, { weight: 0.4 }] },
    { featureType: "road", elementType: "labels", stylers: [{ visibility: "simplified" }] },
    { featureType: "administrative", elementType: "labels", stylers: [{ visibility: "off" }] },
    { elementType: "labels.text.fill", stylers: [{ color: "#5a6e66" }] },
    { elementType: "labels.text.stroke", stylers: [{ color: "#f7faf6" }] },
  ];

  function ensureBoxes() {
    const view = document.getElementById("view");
    if (!view) return;
    ["map3d", "pano-b"].forEach(function (id) {
      if (document.getElementById(id)) return;
      const node = document.createElement("div");
      node.id = id;
      node.hidden = true;
      const plain = document.getElementById("plain");
      view.insertBefore(node, plain || null);
    });
  }

  function makePano(StreetViewPanorama, el) {
    const view = new StreetViewPanorama(el, {
      visible: true,
      addressControl: false,
      linksControl: false,
      panControl: false,
      zoomControl: false,
      fullscreenControl: false,
      motionTracking: false,
      motionTrackingControl: false,
      clickToGo: false,
      scrollwheel: false,
      disableDefaultUI: true,
      showRoadLabels: false,
      enableCloseButton: false,
    });
    counts.panorama += 1;
    return view;
  }

  function boot(key) {
    if (ready) return ready;
    ready = new Promise((resolve) => {
      window.gm_authFailure = function () {
        failed = true;
        const gmap = document.getElementById("gmap");
        const panoNode = document.getElementById("pano");
        const plain = document.getElementById("plain");
        if (gmap) gmap.hidden = true;
        if (panoNode) panoNode.hidden = true;
        if (plain) {
          plain.hidden = false;
          if (!plain.childElementCount) {
            plain.innerHTML = '<svg viewBox="0 0 390 700"><line x1="80" y1="220" x2="300" y2="120" stroke="#12251f" stroke-width="3" stroke-linecap="round"/><circle cx="80" cy="220" r="8" fill="#fff" stroke="#12251f" stroke-width="3"/><circle cx="300" cy="120" r="8" fill="#1f6f62" stroke="#fff" stroke-width="3"/></svg>';
          }
        }
        const line = document.getElementById("map-key");
        if (line) {
          line.hidden = false;
          line.textContent = "The map key does not allow this address yet. Add https://" + location.hostname + "/* to it.";
        }
        if (window.LongWayRepaint) window.LongWayRepaint();
        resolve(false);
      };
      const loader = function (g) {
        var h, a, k, p = "The Google Maps JavaScript API", c = "google", l = "importLibrary", q = "__ib__", m = document, b = window;
        b = b[c] || (b[c] = {});
        var d = b.maps || (b.maps = {}), r = new Set(), e = new URLSearchParams();
        var u = () => h || (h = new Promise(async function (f, n) {
          await (a = m.createElement("script"));
          e.set("libraries", [...r] + "");
          for (k in g) e.set(k.replace(/[A-Z]/g, function (t) { return "_" + t[0].toLowerCase(); }), g[k]);
          e.set("callback", c + ".maps." + q);
          a.src = "https://maps." + c + "apis.com/maps/api/js?" + e;
          d[q] = f;
          a.onerror = function () { h = n(Error(p + " could not load.")); };
          a.nonce = m.querySelector("script[nonce]") ? m.querySelector("script[nonce]").nonce : "";
          m.head.append(a);
        }));
        if (d[l]) return;
        d[l] = function (f) { r.add(f); return u().then(function () { return d[l](f); }); };
      };
      try {
        loader({ key: key, v: "weekly" });
      } catch (error) {
        failed = true;
        resolve(false);
        return;
      }
      Promise.all([
        google.maps.importLibrary("maps"),
        google.maps.importLibrary("streetView"),
      ]).then(function (libs) {
        if (failed) { resolve(false); return; }
        const Map = libs[0].Map;
        const StreetViewPanorama = libs[1].StreetViewPanorama;
        const StreetViewService = libs[1].StreetViewService;
        map = new Map(document.getElementById("gmap"), {
          center: { lat: 42.28, lng: -83.74 },
          zoom: 16,
          styles: styles,
          disableDefaultUI: true,
          clickableIcons: false,
          gestureHandling: "greedy",
          keyboardShortcuts: false,
          streetViewControl: false,
          backgroundColor: "#e7eee6",
        });
        counts.map += 1;
        ensureBoxes();
        pano = makePano(StreetViewPanorama, document.getElementById("pano"));
        panoB = makePano(StreetViewPanorama, document.getElementById("pano-b"));
        service = new StreetViewService();
        map.addListener("click", function (event) {
          if (onPick && !centerMode) onPick(event.latLng.lat(), event.latLng.lng());
        });
        map.addListener("idle", redrawLabels);
        map.addListener("zoom_changed", redrawLabels);
        map.addListener("drag", redrawLabels);
        map.addListener("dragstart", function () {
          if (!flying) riderMoved = true;
          if (onMove) onMove();
        });
        map.addListener("idle", function () { if (onIdle) onIdle(); });
        const box = document.getElementById("gmap");
        if (box) {
        box.addEventListener("touchstart", function (event) {
          if (!flying && event.touches && event.touches.length > 1) {
            riderMoved = true;
            if (onMove) onMove();
          }
        }, { passive: true });
        }
        resolve(true);
      }).catch(function () {
        failed = true;
        resolve(false);
      });
    });
    return ready;
  }

  function clear() {
    markers.forEach(function (item) { item.setMap(null); });
    lines.forEach(function (item) { item.setMap(null); });
    labels.forEach(function (item) { item.setMap(null); });
    markers = [];
    lines = [];
    labels = [];
  }

  function pin(position, kind, name) {
    const pickup = kind === "pickup";
    markers.push(new google.maps.Marker({
      map: map,
      position: position,
      clickable: false,
      icon: {
        path: google.maps.SymbolPath.CIRCLE,
        scale: pickup ? 7 : 8,
        fillColor: pickup ? "#ffffff" : GREEN,
        fillOpacity: 1,
        strokeColor: pickup ? INK : "#ffffff",
        strokeWeight: 3,
      },
      zIndex: 3,
    }));
    if (kind === "halo") return;
    const label = new Label(new google.maps.LatLng(position.lat, position.lng), name);
    label.setMap(map);
    labels.push(label);
  }

  function Label(position, name) {
    this.position = position;
    this.name = name;
  }

  let labeled = false;
  function bindLabel() {
    if (labeled || !google.maps.OverlayView) return;
    labeled = true;
    Label.prototype = new google.maps.OverlayView();
    Label.prototype.onAdd = function () {
      this.el = document.createElement("div");
      this.el.className = "pin-label";
      this.el.textContent = this.name;
      this.getPanes().overlayMouseTarget.appendChild(this.el);
    };
    Label.prototype.draw = function () {
      const proj = this.getProjection();
      const point = proj && proj.fromLatLngToContainerPixel(this.position);
      const box = map && map.getDiv();
      if (!point || !this.el || !box) return;
      if (this.el.parentNode !== box) box.appendChild(this.el);
      const width = this.el.offsetWidth;
      const height = this.el.offsetHeight;
      if (!width || !height) {
        if (!this.waiting) {
          this.waiting = true;
          const self = this;
          requestAnimationFrame(function () { self.waiting = false; self.draw(); });
        }
        return;
      }
      const mapW = box.clientWidth || 0;
      const mapH = box.clientHeight || 0;
      const spot = window.Desk && Desk.placeLabel
        ? Desk.placeLabel(point.x, point.y, width, height, mapW, mapH, 12, [])
        : { left: point.x + 18, top: point.y - height / 2 };
      this.el.style.left = spot.left + "px";
      this.el.style.top = spot.top + "px";
    };
    Label.prototype.onRemove = function () {
      if (this.el) this.el.remove();
    };
  }

  function dash(path, opacity) {
    lines.push(new google.maps.Polyline({
      map: map,
      path: path,
      strokeOpacity: 0,
      zIndex: 1,
      icons: [{
        icon: { path: "M 0,-1 0,1", strokeOpacity: opacity, strokeColor: INK, scale: 3 },
        offset: "0",
        repeat: "14px",
      }],
    }));
  }

  function dots(path, opacity, top) {
    lines.push(new google.maps.Polyline({
      map: map,
      path: path,
      strokeColor: "#ffffff",
      strokeOpacity: opacity,
      strokeWeight: 9,
      zIndex: top ? 2 : 1,
      icons: [{
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 3.2,
          fillColor: GREEN,
          fillOpacity: opacity,
          strokeWeight: 0,
        },
        offset: "0",
        repeat: "16px",
      }],
    }));
  }

  function hideViewer(viewer) {
    if (!viewer) return;
    try { viewer.setVisible(false); } catch (error) { /* already quiet */ }
  }

  function showMap() {
    if (failed) return;
    document.getElementById("gmap").hidden = false;
    ["pano", "pano-b", "map3d"].forEach(function (id) {
      const node = document.getElementById(id);
      if (!node) return;
      node.classList.remove("on");
      node.hidden = true;
    });
    hideViewer(pano);
    hideViewer(panoB);
    document.getElementById("plain").hidden = true;
    document.getElementById("photo").hidden = true;
    if (map) google.maps.event.trigger(map, "resize");
  }

  let cover = { top: 48, right: 16, bottom: 32, left: 16 };
  let motionToken = 0;
  let driverToken = 0;
  let car = null;
  let hybridTimer = 0;
  let film = null;

  function padding() {
    return { top: cover.top, right: cover.right, bottom: cover.bottom, left: cover.left };
  }

  let lastFit = { points: [], zoom: 0 };
  function redrawLabels() {
    labels.forEach(function (label) { if (label.draw) label.draw(); });
  }

  function fit(points, zoom, force) {
    lastFit = { points: points || [], zoom: zoom || 0 };
    if (!map || (riderMoved && !force)) return;
    google.maps.event.trigger(map, "resize");
    if (zoom && points[0]) {
      map.setZoom(zoom);
      map.setCenter(points[0]);
      map.panBy(0, (cover.bottom - cover.top) / 2);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    points.forEach(function (point) { if (point) bounds.extend(point); });
    if (!bounds.isEmpty()) map.fitBounds(bounds, padding());
  }

  function lockMap(on) {
    flying = !!on;
    if (map) map.setOptions({ gestureHandling: on ? "none" : "greedy", draggable: !on });
  }

  function heading(from, to) {
    const φ1 = from.lat * Math.PI / 180;
    const φ2 = to.lat * Math.PI / 180;
    const Δλ = (to.lng - from.lng) * Math.PI / 180;
    const y = Math.sin(Δλ) * Math.cos(φ2);
    const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  function turn(base) {
    const token = ++turnToken;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      pano.setPov({ heading: base, pitch: 0 });
      return;
    }
    const start = performance.now();
    function frame(now) {
      if (token !== turnToken) return;
      const t = Math.min(1, (now - start) / 6000);
      pano.setPov({ heading: base - 25 + 50 * t, pitch: 0 });
      if (t < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function stopMotion() {
    motionToken += 1;
    turnToken += 1;
    driverToken += 1;
    if (hybridTimer) { clearTimeout(hybridTimer); hybridTimer = 0; }
    if (car) { car.setMap(null); car = null; }
    parkFilm();
  }

  function roadMap() {
    if (map) map.setMapTypeId("roadmap");
  }

  function hybridMap() {
    if (!map) return;
    map.setMapTypeId("hybrid");
    let arrived = false;
    const listen = map.addListener("tilesloaded", function () { arrived = true; });
    hybridTimer = setTimeout(function () {
      google.maps.event.removeListener(listen);
      if (!arrived) roadMap();
    }, 2500);
  }

  function measurePath(path) {
    const out = [];
    let dist = 0;
    path.forEach(function (point, index) {
      if (index) dist += havMeters(path[index - 1], point);
      out.push({ point: point, dist: dist });
    });
    return out;
  }

  function havMeters(a, b) {
    const r = Math.PI / 180;
    const dLat = (b.lat - a.lat) * r;
    const dLng = (b.lng - a.lng) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function pointAt(samples, dist) {
    if (!samples.length) return null;
    if (dist <= 0) return samples[0].point;
    for (let i = 1; i < samples.length; i += 1) {
      if (samples[i].dist >= dist) {
        const prev = samples[i - 1];
        const span = samples[i].dist - prev.dist || 1;
        const t = (dist - prev.dist) / span;
        return {
          lat: prev.point.lat + (samples[i].point.lat - prev.point.lat) * t,
          lng: prev.point.lng + (samples[i].point.lng - prev.point.lng) * t,
        };
      }
    }
    return samples[samples.length - 1].point;
  }

  function sliceTo(samples, dist) {
    const out = [];
    samples.forEach(function (item) {
      if (item.dist <= dist) out.push(item.point);
    });
    const head = pointAt(samples, dist);
    if (head) out.push(head);
    return out.length > 1 ? out : samples.slice(0, 2).map(function (item) { return item.point; });
  }

  function nearestAlong(samples, place) {
    let best = 0;
    let bestDist = Infinity;
    samples.forEach(function (item) {
      const dist = havMeters(item.point, place);
      if (dist < bestDist) { best = item.dist; bestDist = dist; }
    });
    return best;
  }

  function CarOverlay() {}

  function bindCar() {
    if (bindCar.done || !google.maps.OverlayView) return;
    bindCar.done = true;
    CarOverlay.prototype = new google.maps.OverlayView();
    CarOverlay.prototype.onAdd = function () {
      this.el = document.createElement("div");
      this.el.className = "car-pin";
      this.el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15v2h2v-2H5zm12 0v2h2v-2h-2zM6.2 11l1.2-3.2A2 2 0 0 1 9.3 6.5h5.4a2 2 0 0 1 1.9 1.3L18 11v4H6v-4z" fill="#1f6f62"/></svg>';
      this.getPanes().overlayMouseTarget.appendChild(this.el);
    };
    CarOverlay.prototype.draw = function () {
      if (!this.pos || !this.el) return;
      const point = this.getProjection().fromLatLngToDivPixel(this.pos);
      if (!point) return;
      this.el.style.left = (point.x - 14) + "px";
      this.el.style.top = (point.y - 14) + "px";
    };
    CarOverlay.prototype.move = function (pos) {
      this.pos = new google.maps.LatLng(pos.lat, pos.lng);
      this.draw();
    };
    CarOverlay.prototype.onRemove = function () {
      if (this.el) this.el.remove();
    };
  }

  function placeCar(pos) {
    bindCar();
    if (!car) {
      car = new CarOverlay();
      car.setMap(map);
    }
    car.move(pos);
  }

  function dotIcon(color, scale, opacity) {
    return {
      path: google.maps.SymbolPath.CIRCLE,
      scale: scale,
      fillColor: color,
      fillOpacity: opacity,
      strokeWeight: 0,
    };
  }

  function flightMs(total, straight) {
    const ms = Math.min(14000, Math.max(8000, (total / 1000) * 3000));
    return straight ? Math.min(6000, ms) : ms;
  }

  function flightClock(samples, total, places, nominalMs) {
    const ramp = 0.18;
    const step = Math.max(8, total / 280);
    const slices = [];
    let plain = 0;
    for (let d = 0; d < total; ) {
      const next = Math.min(total, d + step);
      const mid = (d + next) / 2;
      const frac = total ? mid / total : 0;
      let ease = 1;
      if (frac < ramp) ease = Math.max(0.18, frac / ramp);
      else if (frac > 1 - ramp) ease = Math.max(0.18, (1 - frac) / ramp);
      let near = false;
      (places || []).forEach(function (place) {
        if (Math.abs(nearestAlong(samples, place) - mid) <= 150) near = true;
      });
      const weight = (next - d) / ease;
      slices.push({ d: next, weight: weight, near: near });
      plain += weight;
      d = next;
    }
    const scale = nominalMs / (plain || 1);
    const marks = [{ d: 0, t: 0 }];
    let time = 0;
    slices.forEach(function (slice) {
      time += slice.weight * scale * (slice.near ? 2 : 1);
      marks.push({ d: slice.d, t: time });
    });
    return marks;
  }

  function easedMarks(total, ms) {
    const ramp = 0.18;
    const frames = 80;
    const marks = [{ d: 0, t: 0 }];
    function trap(t) {
      if (t <= 0) return 0;
      if (t >= 1) return 1;
      const v = 1 / (1 - ramp);
      if (t < ramp) return v * t * t / (2 * ramp);
      if (t <= 1 - ramp) return v * (ramp / 2 + (t - ramp));
      const u = t - (1 - ramp);
      return v * (1 - 1.5 * ramp) + v * (u - u * u / (2 * ramp));
    }
    for (let i = 1; i <= frames; i += 1) {
      const t = i / frames;
      marks.push({ d: total * trap(t), t: ms * t });
    }
    return marks;
  }

  function distAtTime(marks, time) {
    if (!marks.length || time <= 0) return 0;
    const last = marks[marks.length - 1];
    if (time >= last.t) return last.d;
    for (let i = 1; i < marks.length; i += 1) {
      if (marks[i].t >= time) {
        const prev = marks[i - 1];
        const span = marks[i].t - prev.t || 1;
        return prev.d + (marks[i].d - prev.d) * ((time - prev.t) / span);
      }
    }
    return last.d;
  }

  function timeAtDist(marks, dist) {
    if (!marks.length || dist <= 0) return 0;
    const last = marks[marks.length - 1];
    if (dist >= last.d) return last.t;
    for (let i = 1; i < marks.length; i += 1) {
      if (marks[i].d >= dist) {
        const prev = marks[i - 1];
        const span = marks[i].d - prev.d || 1;
        return prev.t + (marks[i].t - prev.t) * ((dist - prev.d) / span);
      }
    }
    return last.t;
  }

  function Film() {}

  function bindFilm() {
    if (bindFilm.done || !google.maps.OverlayView) return;
    bindFilm.done = true;
    Film.prototype = new google.maps.OverlayView();
    Film.prototype.onAdd = function () {
      this.canvas = document.createElement("canvas");
      this.canvas.className = "route-film";
      this.getPanes().overlayLayer.appendChild(this.canvas);
    };
    Film.prototype.draw = function () { this.paint(); };
    Film.prototype.paint = function () {
      if (!this.canvas) return;
      const proj = this.getProjection();
      if (!proj || !map) return;
      const bounds = map.getBounds();
      if (!bounds) return;
      const ne = proj.fromLatLngToDivPixel(bounds.getNorthEast());
      const sw = proj.fromLatLngToDivPixel(bounds.getSouthWest());
      if (!ne || !sw) return;
      const left = Math.min(ne.x, sw.x);
      const top = Math.min(ne.y, sw.y);
      const w = Math.max(1, Math.abs(ne.x - sw.x));
      const h = Math.max(1, Math.abs(ne.y - sw.y));
      const dpr = window.devicePixelRatio || 1;
      if (this.canvas.width !== Math.floor(w * dpr) || this.canvas.height !== Math.floor(h * dpr)) {
        this.canvas.width = Math.floor(w * dpr);
        this.canvas.height = Math.floor(h * dpr);
      }
      this.canvas.style.left = left + "px";
      this.canvas.style.top = top + "px";
      this.canvas.style.width = w + "px";
      this.canvas.style.height = h + "px";
      const ctx = this.canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (this.mode === "line" && this.samples) {
        const pts = sliceTo(this.samples, this.dist || 0);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        pts.forEach(function (point, index) {
          const px = proj.fromLatLngToDivPixel(new google.maps.LatLng(point.lat, point.lng));
          if (!px) return;
          const x = px.x - left;
          const y = px.y - top;
          if (index) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        });
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 10;
        ctx.stroke();
        ctx.strokeStyle = GREEN;
        ctx.lineWidth = 6;
        ctx.stroke();
      }
      const here = this.mode === "driver" ? this.carPoint : (this.samples ? pointAt(this.samples, this.dist || 0) : null);
      if (here) placeCar({ lat: here.lat, lng: here.lng });
    };
    Film.prototype.onRemove = function () {
      if (this.canvas) this.canvas.remove();
    };
  }

  function ensureFilm() {
    bindFilm();
    if (!film) {
      film = new Film();
      film.setMap(map);
    }
    return film;
  }

  function parkFilm() {
    if (!film) return;
    film.mode = "off";
    film.samples = null;
    film.paint();
  }

  function skipped(spec) {
    return !!(spec && spec.signal && spec.signal.skip);
  }

  function driveRoute(spec) {
    if (failed || !map || !spec.path || spec.path.length < 2) return Promise.resolve(false);
    const token = ++motionToken;
    bindLabel();
    showMap();
    clear();
    roadMap();
    if (spec.pickup) pin(spec.pickup, "pickup", spec.pickupName || "");
    if (spec.destination) pin(spec.destination, "destination", spec.destinationName || "");
    (spec.places || []).forEach(function (place) {
      markers.push(new google.maps.Marker({
        map: map,
        position: place,
        clickable: false,
        icon: dotIcon(GREEN, 5, 1),
        zIndex: 2,
      }));
      if (place.name) {
        const label = new Label(new google.maps.LatLng(place.lat, place.lng), place.name);
        label.setMap(map);
        labels.push(label);
      }
    });
    const samples = measurePath(spec.path);
    const total = samples[samples.length - 1].dist || 1;
    lines.push(new google.maps.Polyline({
      map: map,
      path: spec.path,
      strokeOpacity: 0,
      icons: [{ icon: dotIcon(GREEN, 3.2, 0.55), offset: "0", repeat: "16px" }],
      zIndex: 1,
    }));
    lockMap(!!spec.intro);
    fit(spec.path, 0);
    const board = ensureFilm();
    board.samples = samples;
    board.mode = "line";
    const straight = spec.straight || !(spec.places && spec.places.length);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const marks = spec.intro
      ? flightClock(samples, total, spec.places || [], flightMs(total, straight))
      : easedMarks(total, reduced ? 0 : (spec.ms || 4000));
    const from = spec.fromDist || 0;
    return new Promise(function (resolve) {
        if (reduced || !marks[marks.length - 1].t) {
        board.dist = total;
        board.paint();
        lockMap(false);
        if (spec.onProgress) spec.onProgress(1);
        resolve(true);
        return;
      }
      const origin = timeAtDist(marks, from);
      let clock = origin;
      let last = performance.now();
      function frame(now) {
        if (token !== motionToken) { lockMap(false); resolve(false); return; }
        if (skipped(spec)) {
          lockMap(false);
          fadeOut(300).then(function () { resolve("skip"); });
          return;
        }
        const elapsed = Math.min(50, Math.max(0, now - last));
        clock += elapsed;
        last = now;
        const duration = (marks[marks.length - 1] && marks[marks.length - 1].t) || 1;
        const cap = total * (elapsed / duration);
        const dist = Math.min(distAtTime(marks, clock), (board.dist || 0) + cap);
        board.dist = dist;
        board.paint();
        if (spec.onProgress) spec.onProgress(dist / total);
        if (dist < total - 0.5) requestAnimationFrame(frame);
        else { lockMap(false); resolve(true); }
      }
      requestAnimationFrame(frame);
    });
  }

  function angDiff(a, b) {
    return Math.abs((((a - b) % 360) + 540) % 360 - 180);
  }

  function signedDiff(from, to) {
    return ((((to - from) % 360) + 540) % 360) - 180;
  }

  function holdPano() {
    return new Promise(function (resolve) {
      let statusOk = pano.getStatus && pano.getStatus() === google.maps.StreetViewStatus.OK;
      let links = (pano.getLinks() || []).length > 0;
      let finished = false;
      function finish() {
        if (finished) return;
        finished = true;
        google.maps.event.removeListener(statusListen);
        google.maps.event.removeListener(linkListen);
        setTimeout(resolve, 1500);
      }
      const statusListen = pano.addListener("status_changed", function () {
        if (pano.getStatus() === google.maps.StreetViewStatus.OK) statusOk = true;
        if (statusOk && links) finish();
      });
      const linkListen = pano.addListener("links_changed", function () {
        links = true;
        if (statusOk && links) finish();
      });
      if (statusOk && links) finish();
      setTimeout(finish, 1500);
    });
  }

  async function firstPano(point) {
    const result = await service.getPanorama({ location: point, radius: 30, sources: ["outdoor"] });
    const data = result.data || result;
    const id = data.location && data.location.pano;
    if (!id) return null;
    pano.setPano(id);
    pano.setVisible(true);
    return data;
  }

  async function driveStreet(spec) {
    if (!service || !pano || !spec.places || !spec.places.length) return false;
    const token = ++motionToken;
    document.getElementById("gmap").hidden = true;
    document.getElementById("plain").hidden = true;
    document.getElementById("photo").hidden = true;
    document.getElementById("pano").hidden = false;
    google.maps.event.trigger(pano, "resize");
    const samples = measurePath(spec.path || []);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (let placeIndex = 0; placeIndex < spec.places.length; placeIndex += 1) {
      if (token !== motionToken) return false;
      const place = spec.places[placeIndex];
      const along = samples.length ? nearestAlong(samples, place) : 0;
      const startDist = Math.max(0, along - 120);
      const start = samples.length ? pointAt(samples, startDist) : place;
      let data = null;
      try { data = await firstPano(start); } catch (error) { data = null; }
      if (!data) return placeIndex === 0 ? false : true;
      if (spec.onPlace) spec.onPlace(place, 0);
      const steps = reduced ? 1 : 10;
      for (let step = 0; step < steps; step += 1) {
        if (token !== motionToken) return false;
        const walked = startDist + (along + 80 - startDist) * (step / Math.max(1, steps - 1));
        const here = samples.length ? pointAt(samples, walked) : place;
        const ahead = samples.length ? pointAt(samples, walked + 30) : place;
        let face = heading(here, ahead);
        const toward = heading(here, place.lookAt || place);
        if (havMeters(here, place) < 80) {
          face += Math.max(-40, Math.min(40, signedDiff(face, toward)));
        }
        pano.setPov({ heading: face, pitch: 0 });
        if (spec.onPlace) spec.onPlace(place, step / steps);
        await holdPano();
        if (reduced) break;
        if (step % 4 === 3) {
          const next = samples.length ? pointAt(samples, walked + 40) : ahead;
          try { await firstPano(next); } catch (error) { break; }
        } else {
          const links = pano.getLinks() || [];
          if (!links.length) break;
          let best = links[0];
          let bestDiff = 999;
          links.forEach(function (link) {
            const diff = angDiff(link.heading || 0, face);
            if (diff < bestDiff) { best = link; bestDiff = diff; }
          });
          if (best && best.pano) pano.setPano(best.pano);
        }
      }
    }
    return true;
  }

  function notePreview(kind, reason, fps) {
    preview.kind = kind;
    if (reason) preview.reason = reason;
    if (fps != null) preview.fps = Math.round(fps * 10) / 10;
  }

  function hasWebGL() {
    try {
      const canvas = document.createElement("canvas");
      return !!(window.WebGLRenderingContext && (canvas.getContext("webgl2") || canvas.getContext("webgl")));
    } catch (error) {
      return false;
    }
  }

  function layerNodes() {
    return ["map3d", "pano", "pano-b"].map(function (id) { return document.getElementById(id); }).filter(Boolean);
  }

  function matchBox(node) {
    const gmap = document.getElementById("gmap");
    if (gmap && node) node.style.bottom = gmap.style.bottom;
  }

  function fillStreet(box, viewer) {
    if (!box) return;
    box.style.top = "0";
    box.style.right = "0";
    box.style.left = "0";
    box.style.width = "100%";
    box.style.height = "100%";
    matchBox(box);
    Array.from(box.children).forEach(function (child) {
      child.style.width = "100%";
      child.style.height = "100%";
    });
    if (viewer && google.maps && google.maps.event) google.maps.event.trigger(viewer, "resize");
  }

  function fadeOut(ms) {
    motionToken += 1;
    const nodes = layerNodes();
    nodes.forEach(function (node) {
      matchBox(node);
      node.style.transitionDuration = (ms || 300) + "ms";
      node.classList.remove("on");
    });
    return new Promise(function (resolve) {
      setTimeout(function () {
        nodes.forEach(function (node) {
          if (!node.classList.contains("on")) node.hidden = true;
        });
        const gmap = document.getElementById("gmap");
        if (gmap && !failed) gmap.hidden = false;
        resolve(true);
      }, ms || 300);
    });
  }

  function fadeIn(node, ms) {
    if (!node) return Promise.resolve();
    matchBox(node);
    node.hidden = false;
    node.style.transitionDuration = ms + "ms";
    node.classList.remove("on");
    void node.offsetWidth;
    node.classList.add("on");
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function showBase() {
    const gmap = document.getElementById("gmap");
    if (gmap) gmap.hidden = false;
    const plain = document.getElementById("plain");
    if (plain) plain.hidden = true;
    const photo = document.getElementById("photo");
    if (photo) photo.hidden = true;
    if (map) google.maps.event.trigger(map, "resize");
  }

  function waitSteady(el, ms) {
    return new Promise(function (resolve) {
      let done = false;
      function finish(ok) {
        if (done) return;
        done = true;
        el.removeEventListener("gmp-steadychange", onSteady);
        resolve(!!ok);
      }
      function onSteady(event) {
        if (event && event.isSteady) finish(true);
      }
      el.addEventListener("gmp-steadychange", onSteady);
      setTimeout(function () { finish(false); }, ms || 4000);
    });
  }

  function routeHeading(samples, dist) {
    const total = samples.length ? samples[samples.length - 1].dist : 0;
    const here = pointAt(samples, dist);
    const ahead = pointAt(samples, Math.min(total, dist + 150));
    if (here && ahead && havMeters(here, ahead) >= 12) return heading(here, ahead);
    const back = pointAt(samples, Math.max(0, dist - 80));
    if (back && here && havMeters(back, here) >= 8) return heading(back, here);
    return 0;
  }

  function nearHeading(from, to) {
    const delta = ((((to - from) % 360) + 540) % 360) - 180;
    return from + delta;
  }

  function lerpAngle(from, to, t) {
    const u = Math.max(0, Math.min(1, t));
    const delta = ((((to - from) % 360) + 540) % 360) - 180;
    return (from + delta * u + 360) % 360;
  }

  function smoothHeadings(headings, radius) {
    const r = radius == null ? 3 : radius;
    return headings.map(function (value, index) {
      let x = 0;
      let y = 0;
      for (let offset = -r; offset <= r; offset += 1) {
        const sample = headings[index + offset];
        if (sample == null) continue;
        const rad = sample * Math.PI / 180;
        x += Math.cos(rad);
        y += Math.sin(rad);
      }
      if (x === 0 && y === 0) return value;
      return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
    });
  }

  function buildGlideStations(samples, total, fallback) {
    const lookAhead = 70;
    const step = 12;
    const distances = [0];
    for (let d = step; d < total; d += step) distances.push(d);
    if (distances[distances.length - 1] < total) distances.push(total);
    const tailFrom = pointAt(samples, Math.max(0, total - lookAhead));
    const tailTo = pointAt(samples, Math.max(0, total - 20));
    const approach = tailFrom && tailTo && havMeters(tailFrom, tailTo) >= 8
      ? heading(tailFrom, tailTo)
      : fallback;
    const raw = distances.map(function (d) {
      const here = pointAt(samples, d);
      const aheadDist = Math.min(total, d + lookAhead);
      let h = fallback;
      if (aheadDist > total - 20 || !here) h = approach;
      else {
        const ahead = pointAt(samples, aheadDist);
        h = ahead && havMeters(here, ahead) >= 8 ? heading(here, ahead) : approach;
      }
      return { dist: d, point: here, heading: h };
    });
    const smoothed = smoothHeadings(raw.map(function (row) { return row.heading; }), 3);
    raw.forEach(function (row, index) { row.heading = smoothed[index] ?? row.heading; });
    return raw;
  }

  function poseOnStations(stations, dist) {
    if (!stations.length) return { centre: null, heading: 0 };
    let index = 0;
    while (index < stations.length - 2 && stations[index + 1].dist < dist) index += 1;
    const start = stations[index];
    const end = stations[Math.min(stations.length - 1, index + 1)];
    const span = end.dist - start.dist;
    const t = span < 0.001 ? 0 : Math.max(0, Math.min(1, (dist - start.dist) / span));
    if (!start.point) return { centre: null, heading: start.heading };
    if (!end.point || t === 0) return { centre: start.point, heading: start.heading };
    return {
      centre: {
        lat: start.point.lat + (end.point.lat - start.point.lat) * t,
        lng: start.point.lng + (end.point.lng - start.point.lng) * t,
      },
      heading: lerpAngle(start.heading, end.heading, t),
    };
  }

  let map3dRefused = false;
  // Kevin's cruise: range eases 500→300 m and tilt 60→67°. The camera looks at a point 16 m above the road.
  const LOOK_ALTITUDE = 16;

  function glideDuration() {
    return 20000;
  }

  function glideLook(progress) {
    const cruise = Math.sin(Math.PI * Math.max(0, Math.min(1, progress)));
    return { range: 500 - cruise * 200, tilt: 60 + cruise * 7 };
  }

  function roundRoad(path) {
    if (!path || path.length < 3) return path;
    const dense = [path[0]];
    for (let i = 0; i < path.length - 1; i += 1) {
      const pieces = Math.max(1, Math.round(havMeters(path[i], path[i + 1]) / 36));
      for (let step = 1; step <= pieces; step += 1) {
        const t = step / pieces;
        dense.push({
          lat: path[i].lat + (path[i + 1].lat - path[i].lat) * t,
          lng: path[i].lng + (path[i + 1].lng - path[i].lng) * t,
        });
      }
    }
    function knot(a, b) { return Math.sqrt(Math.max(havMeters(a, b), 0.01)); }
    function mix(a, b, ta, tb, tu) {
      const span = tb - ta;
      if (Math.abs(span) < 1e-6) return { lat: b.lat, lng: b.lng };
      const f = (tu - ta) / span;
      return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f };
    }
    function curve(p0, p1, p2, p3, t) {
      const t0 = 0;
      const t1 = knot(p0, p1);
      const t2 = t1 + knot(p1, p2);
      const t3 = t2 + knot(p2, p3);
      const tu = t1 + (t2 - t1) * Math.max(0, Math.min(1, t));
      const a1 = mix(p0, p1, t0, t1, tu);
      const a2 = mix(p1, p2, t1, t2, tu);
      const a3 = mix(p2, p3, t2, t3, tu);
      return mix(mix(a1, a2, t0, t2, tu), mix(a2, a3, t1, t3, tu), t1, t2, tu);
    }
    function nearest(point) {
      let best = path[0];
      let gap = Infinity;
      for (let i = 0; i < path.length - 1; i += 1) {
        const a = path[i];
        const b = path[i + 1];
        const cos = Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
        const ax = a.lng * cos;
        const ay = a.lat;
        const bx = b.lng * cos;
        const by = b.lat;
        const dx = bx - ax;
        const dy = by - ay;
        const len2 = dx * dx + dy * dy;
        const f = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((point.lng * cos - ax) * dx + (point.lat - ay) * dy) / len2));
        const candidate = { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f };
        const distance = havMeters(point, candidate);
        if (distance < gap) { gap = distance; best = candidate; }
      }
      return { point: best, gap: gap };
    }
    const curved = [];
    for (let i = 0; i < dense.length - 1; i += 1) {
      const p0 = dense[Math.max(0, i - 1)];
      const p1 = dense[i];
      const p2 = dense[i + 1];
      const p3 = dense[Math.min(dense.length - 1, i + 2)];
      for (let step = 0; step < 8; step += 1) {
        const raw = curve(p0, p1, p2, p3, step / 8);
        const near = nearest(raw);
        if (!isFinite(raw.lat) || !isFinite(raw.lng) || near.gap > 80) curved.push(near.point);
        else if (near.gap > 20) {
          const scale = 20 / near.gap;
          curved.push({
            lat: near.point.lat + (raw.lat - near.point.lat) * scale,
            lng: near.point.lng + (raw.lng - near.point.lng) * scale,
          });
        } else curved.push(raw);
      }
    }
    curved.push(path[path.length - 1]);
    return curved.length > 1 ? curved : path;
  }

  async function ensureMap3d(start, face) {
    if (flatForVisit) return null;
    if (!map3d) {
      if (!hasWebGL()) {
        flatForVisit = true;
        notePreview("B", "webgl", null);
        return null;
      }
      let lib = null;
      try { lib = await google.maps.importLibrary("maps3d"); }
      catch (error) { lib = null; }
      if (!lib || !lib.Map3DElement || !lib.Polyline3DElement) {
        flatForVisit = true;
        notePreview("B", "library", null);
        return null;
      }
      ensureBoxes();
      map3dBox = document.getElementById("map3d");
      try {
        map3d = new lib.Map3DElement({
          mode: "HYBRID",
          center: { lat: start.lat, lng: start.lng, altitude: LOOK_ALTITUDE },
          range: 500,
          tilt: 60,
          heading: face,
          defaultUIHidden: true,
          gestureHandling: "COOPERATIVE",
        });
      } catch (error) {
        flatForVisit = true;
        notePreview("B", "library", null);
        return null;
      }
      map3d.style.width = "100%";
      map3d.style.height = "100%";
      map3d.style.display = "block";
      map3d.addEventListener("gmp-error", function () { map3dRefused = true; });
      map3dBox.appendChild(map3d);
      map3dLib = lib;
      counts.map3d += 1;
    }
    map3d.mode = "HYBRID";
    map3d.center = { lat: start.lat, lng: start.lng, altitude: LOOK_ALTITUDE };
    map3d.range = 500;
    map3d.tilt = 60;
    map3d.heading = face;
    if (map3d.roll != null) map3d.roll = 0;
    return map3d;
  }

  function paint3d(path, places) {
    Array.from(map3d.children).forEach(function (kid) { kid.remove(); });
    const casing = new map3dLib.Polyline3DElement({
      path: path,
      strokeColor: "#ffffff",
      strokeWidth: 10,
      altitudeMode: "CLAMP_TO_GROUND",
      drawsOccludedSegments: true,
    });
    const line = new map3dLib.Polyline3DElement({
      path: path,
      strokeColor: "#1f6f62",
      strokeWidth: 6,
      altitudeMode: "CLAMP_TO_GROUND",
      drawsOccludedSegments: true,
    });
    map3d.append(casing);
    map3d.append(line);
    (places || []).forEach(function (place) {
      if (!place || place.lat == null || !place.name || !map3dLib.Marker3DElement) return;
      try {
        const marker = new map3dLib.Marker3DElement({
          position: { lat: place.lat, lng: place.lng, altitude: 0 },
          label: place.name,
          altitudeMode: "RELATIVE_TO_GROUND",
          sizePreserved: true,
          drawsWhenOccluded: true,
        });
        const pin = document.createElement("template");
        pin.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="84" height="112" viewBox="0 0 84 112"><path d="M42 108c22-26 34-42 34-62a34 34 0 1 0-68 0c0 20 12 36 34 62z" fill="#c4453a" stroke="#fff" stroke-width="5"/><circle cx="42" cy="46" r="12" fill="#fff"/></svg>';
        marker.append(pin);
        map3d.append(marker);
      } catch (error) { /* the glide still runs if a pin cannot be drawn */ }
    });
  }

  async function flyRoute(spec) {
    if (flightForce === "2d" || (flatForVisit && flightForce !== "3d") || failed || !spec.path || spec.path.length < 2) return false;
    map3dRefused = false;
    const road = roundRoad(spec.path);
    const samples = measurePath(road);
    const total = samples[samples.length - 1].dist || 1;
    const straight = !!spec.straight;
    const face = routeHeading(samples, 0);
    let el = null;
    try { el = await ensureMap3d(samples[0].point, face); }
    catch (error) { el = null; }
    if (!el) return false;
    if (skipped(spec)) return "skip";
    paint3d(road, straight ? [] : (spec.places || []));
    showBase();
    const token = ++motionToken;
    lockMap(true);
    fadeIn(map3dBox, 500);
    const steady = await waitSteady(el, 4000);
    if (token !== motionToken) { lockMap(false); return false; }
    if (skipped(spec)) { lockMap(false); await fadeOut(300); return "skip"; }
    if (map3dRefused) {
      lockMap(false);
      notePreview("B", "refused", null);
      await fadeOut(500);
      return driveRoute(Object.assign({}, spec, { intro: true, fromDist: 0 }));
    }
    if (!steady) notePreview("B", "steady", null);
    ["pano", "pano-b"].forEach(function (id) {
      const node = document.getElementById(id);
      if (!node) return;
      node.classList.remove("on");
      node.hidden = true;
    });
    if (map3dBox) map3dBox.style.zIndex = "8";
    const duration = glideDuration();
    const marks = [{ d: 0, t: 0 }, { d: total, t: duration }];
    const stations = buildGlideStations(samples, total, face);
    const hopMs = 200;
    let nextFly = 0;
    const flyStart = performance.now();
    function flyTo(toDist, ms) {
      const pose = poseOnStations(stations, toDist);
      if (!pose.centre) return;
      const look = glideLook(total ? toDist / total : 0);
      const endCamera = {
        center: { lat: pose.centre.lat, lng: pose.centre.lng, altitude: LOOK_ALTITUDE },
        range: look.range,
        tilt: look.tilt,
        heading: pose.heading,
        roll: 0,
        altitudeMode: "RELATIVE_TO_GROUND",
      };
      if (typeof el.flyCameraTo === "function") {
        try {
          el.flyCameraTo({ endCamera: endCamera, durationMillis: Math.max(0, Math.round(ms)) });
          return;
        } catch (error) { /* set the camera directly */ }
      }
      el.center = endCamera.center;
      el.heading = endCamera.heading;
      el.tilt = endCamera.tilt;
      el.range = endCamera.range;
    }
    flyTo(0, 0);
    nextFly = performance.now() + hopMs;
    let fpsFrames = 0;
    let fpsBucket = flyStart;
    let fpsValue = null;
    let opened = false;
    const outcome = await new Promise(function (resolve) {
      let settled = false;
      function finish(kind) { if (!settled) { settled = true; resolve(kind); } }
      function frame(now) {
        if (settled) return;
        if (token !== motionToken) { finish("dead"); return; }
        if (skipped(spec)) { finish("skip"); return; }
        if (map3dRefused) { finish("refused"); return; }
        fpsFrames += 1;
        const flown = now - flyStart;
        if (!opened && flown >= 2000) {
          fpsValue = fpsFrames / (flown / 1000);
          opened = true;
          fpsFrames = 0;
          fpsBucket = now;
        } else if (opened && now - fpsBucket >= 1000) {
          fpsValue = fpsFrames / ((now - fpsBucket) / 1000);
          fpsFrames = 0;
          fpsBucket = now;
        }
        const dist = distAtTime(marks, now - flyStart);
        if (now >= nextFly) {
          const aheadTime = Math.min(marks[marks.length - 1].t, (now - flyStart) + hopMs);
          flyTo(distAtTime(marks, aheadTime), hopMs);
          nextFly = now + hopMs;
        }
        if (spec.onProgress) spec.onProgress(dist / total);
        if (dist >= total - 0.5) finish("done");
        else requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
    lockMap(false);
    if (outcome === "done") {
      if (!preview.kind) notePreview("A", "ok", fpsValue);
      else if (fpsValue != null && preview.fps == null) notePreview(preview.kind, preview.reason, fpsValue);
      return true;
    }
    if (outcome === "skip") { await fadeOut(300); return "skip"; }
    if (outcome === "dead") return false;
    notePreview("B", "refused", fpsValue);
    const distNow = distAtTime(marks, Math.max(0, performance.now() - flyStart));
    const running = driveRoute(Object.assign({}, spec, { intro: true, fromDist: distNow }));
    if (map3dBox) {
      map3dBox.style.transitionDuration = "500ms";
      map3dBox.classList.remove("on");
      setTimeout(function () {
        if (map3dBox && !map3dBox.classList.contains("on")) map3dBox.hidden = true;
      }, 500);
    }
    return running;
  }

  function ease01(t) {
    const u = Math.max(0, Math.min(1, t));
    return u * u * (3 - 2 * u);
  }

  function panoReady(viewer, motion) {
    if (!viewer || !motion || !google.maps.StreetViewStatus) return false;
    const status = viewer.getStatus && viewer.getStatus();
    return status === google.maps.StreetViewStatus.OK && (performance.now() - motion.loadedAt) >= 900;
  }

  async function lookupPano(point, lastId) {
    try {
      const result = await service.getPanorama({ location: point, radius: 30, sources: ["outdoor"] });
      const data = result.data || result;
      const id = data.location && data.location.pano;
      if (!id || id === lastId) return null;
      const where = data.location.latLng;
      return {
        id: id,
        at: {
          lat: where && typeof where.lat === "function" ? where.lat() : point.lat,
          lng: where && typeof where.lng === "function" ? where.lng() : point.lng,
        },
      };
    } catch (error) {
      return null;
    }
  }

  function mountPano(viewer, box, info, place, samples) {
    const along = nearestAlong(samples, info.at);
    const routeH = routeHeading(samples, along);
    const aim = (place && place.lookAt) || place || info.at;
    let turn = signedDiff(routeH, heading(info.at, aim));
    if (turn > 50) turn = 50;
    if (turn < -50) turn = -50;
    viewer.setPano(info.id);
    viewer.setVisible(true);
    viewer.setZoom(0);
    viewer.setPov({ heading: routeH, pitch: 0 });
    matchBox(box);
    box.hidden = false;
    fillStreet(box, viewer);
    box.classList.remove("on");
    return {
      viewer: viewer,
      box: box,
      info: info,
      heading: routeH,
      turn: turn,
      started: performance.now(),
      loadedAt: performance.now(),
    };
  }

  let handUntil = 0;
  function watchHands(box) {
    if (!box || box.dataset.hands) return;
    box.dataset.hands = "1";
    box.addEventListener("pointerdown", function () { handUntil = Infinity; });
    function lift() { if (handUntil === Infinity) handUntil = performance.now() + 2000; }
    box.addEventListener("pointerup", lift);
    box.addEventListener("pointercancel", lift);
  }

  function posePano(motion, now) {
    if (now < handUntil) return;
    const elapsed = now - motion.started;
    const u = ease01(Math.min(1, elapsed / 3500));
    let offset = motion.turn * u;
    if (offset > 50) offset = 50;
    if (offset < -50) offset = -50;
    const zoom = 0.35 * u;
    motion.viewer.setPov({ heading: motion.heading + offset, pitch: 0 });
    motion.viewer.setZoom(zoom);
  }

  async function glideStreet(spec) {
    if (!service || !pano || !panoB || !spec.places || !spec.places.length) return false;
    const samples = measurePath(spec.path || []);
    if (samples.length < 2) return false;
    const total = samples[samples.length - 1].dist || 1;
    const queue = [];
    spec.places.forEach(function (place) {
      const along = nearestAlong(samples, place);
      [Math.max(0, along - 100), along, Math.min(total, along + 100)].forEach(function (dist) {
        queue.push({ point: pointAt(samples, dist), place: place, dist: dist });
      });
    });
    const token = ++motionToken;
    gliding = true;
    const viewers = [pano, panoB];
    const boxes = [document.getElementById("pano"), document.getElementById("pano-b")];
    let front = 0;
    let lastId = "";
    let cursor = 0;
    const budgetAt = performance.now() + (spec.budgetMs || 20000);
    const motions = [];
    function alive() { return token === motionToken; }
    function poser() {
      if (!gliding || !alive()) return;
      const now = performance.now();
      motions.forEach(function (motion) {
        if (motion.box && motion.box.hidden) return;
        posePano(motion, now);
      });
      requestAnimationFrame(poser);
    }
    requestAnimationFrame(poser);
    async function takeNext() {
      while (cursor < queue.length) {
        const view = queue[cursor];
        cursor += 1;
        const info = await lookupPano(view.point, lastId);
        if (!alive()) return null;
        if (!info) continue;
        info.dist = view.dist;
        info.place = view.place;
        return info;
      }
      return null;
    }
    const first = await takeNext();
    if (!first || !alive()) return false;
    boxes.forEach(watchHands);
    let current = mountPano(viewers[front], boxes[front], first, first.place, samples);
    current.dist = first.dist;
    motions.push(current);
    lastId = first.id;
    boxes[front].style.zIndex = "6";
    if (spec.onView) spec.onView(first.place);
    streetBox = boxes[front];
    streetUp = true;
    while (alive() && performance.now() < budgetAt && !panoReady(current.viewer, current)) {
      await new Promise(function (resolve) { setTimeout(resolve, 50); });
    }
    if (!alive()) return false;
    if (!panoReady(current.viewer, current)) return false;
    await fadeIn(boxes[front], 500);
    fillStreet(boxes[front], current.viewer);
    await new Promise(function (resolve) {
      requestAnimationFrame(function () { requestAnimationFrame(resolve); });
    });
    fillStreet(boxes[front], current.viewer);
    if (spec.hold) {
      gliding = false;
      return "hold";
    }
    if (!alive()) return false;
    if (skipped(spec)) { await fadeOut(300); return "skip"; }
    const covered = document.getElementById("map3d");
    if (covered && boxes[front].classList.contains("on")) covered.hidden = true;
    let shownAt = performance.now();
    let fromDist = 0;
    let pending = null;
    let loading = false;
    while (alive() && performance.now() < budgetAt) {
      if (skipped(spec)) { await fadeOut(300); return "skip"; }
      const elapsed = performance.now() - shownAt;
      const u = ease01(Math.min(1, elapsed / 3500));
      if (spec.onProgress) spec.onProgress((fromDist + (current.dist - fromDist) * u) / total);
      if (!pending && !loading && elapsed >= 2600 && cursor < queue.length) {
        loading = true;
        takeNext().then(function (next) {
          loading = false;
          if (!alive() || !next || pending) return;
          const back = 1 - front;
          pending = mountPano(viewers[back], boxes[back], next, next.place, samples);
          pending.dist = next.dist;
          motions.push(pending);
        });
      }
      if (elapsed >= 3500 && pending && panoReady(pending.viewer, pending)) {
        const incoming = boxes[1 - front];
        const outgoing = boxes[front];
        incoming.style.transitionDuration = "700ms";
        outgoing.style.transitionDuration = "700ms";
        incoming.style.zIndex = "4";
        incoming.classList.add("on");
        outgoing.classList.remove("on");
        fillStreet(incoming, pending.viewer);
        await new Promise(function (resolve) { setTimeout(resolve, 700); });
        if (!alive()) return false;
        const old = current;
        motions.splice(motions.indexOf(old), 1);
        lastId = pending.info.id;
        fromDist = current.dist;
        front = 1 - front;
        current = pending;
        pending = null;
        shownAt = performance.now();
        if (spec.onView && current.info && current.info.place) spec.onView(current.info.place);
        continue;
      }
      if (elapsed >= 3500 && !pending && !loading && cursor >= queue.length) break;
      await new Promise(function (resolve) { setTimeout(resolve, 40); });
    }
    gliding = false;
    if (spec.onProgress) spec.onProgress(1);
    await fadeOut(500);
    hideViewer(pano);
    hideViewer(panoB);
    return true;
  }

  function approach(path, ms) {
    if (!map || !path || path.length < 2) return;
    const token = ++approachToken;
    approachLive = true;
    const samples = measurePath(path);
    const total = samples[samples.length - 1].dist || 1;
    const started = performance.now();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const span = reduced ? 0 : (ms || 30000);
    function frame(now) {
      if (token !== approachToken) return;
      const t = span ? Math.min(1, (now - started) / span) : 1;
      const pos = pointAt(samples, total * t);
      if (pos) placeCar(pos);
      if (t < 1) requestAnimationFrame(frame);
      else approachLive = false;
    }
    requestAnimationFrame(frame);
  }

  let streetUp = false;
  let streetBox = null;
  function swapView() {
    if (!streetBox) return;
    streetUp = !streetUp;
    const viewer = streetBox.id === "pano-b" ? panoB : pano;
    const gmap = document.getElementById("gmap");
    if (streetUp) {
      if (gmap) gmap.hidden = true;
      streetBox.hidden = false;
      streetBox.classList.add("on");
      if (viewer) viewer.setVisible(true);
    } else {
      streetBox.classList.remove("on");
      streetBox.hidden = true;
      hideViewer(viewer);
      if (gmap) gmap.hidden = false;
      if (map) google.maps.event.trigger(map, "resize");
      fit(lastFit.points, 0, true);
    }
  }

  let driverFrom = null;
  function moveDriver(pos, name) {
    if (!map || !pos) return;
    driverToken += 1;
    const token = driverToken;
    const board = ensureFilm();
    const from = driverFrom || { lat: pos.lat, lng: pos.lng };
    driverFrom = { lat: pos.lat, lng: pos.lng };
    if (name) {
      const label = new Label(new google.maps.LatLng(pos.lat, pos.lng), name);
      label.setMap(map);
      labels.push(label);
    }
    const started = performance.now();
    function frame(now) {
      if (token !== driverToken) return;
      const t = Math.min(1, (now - started) / 700);
      const ramp = 0.18;
      const v = 1 / (1 - ramp);
      let e = t;
      if (t <= 0) e = 0;
      else if (t >= 1) e = 1;
      else if (t < ramp) e = v * t * t / (2 * ramp);
      else if (t <= 1 - ramp) e = v * (ramp / 2 + (t - ramp));
      else {
        const u = t - (1 - ramp);
        e = v * (1 - 1.5 * ramp) + v * (u - u * u / (2 * ramp));
      }
      board.mode = "driver";
      board.carPoint = {
        lat: from.lat + (pos.lat - from.lat) * e,
        lng: from.lng + (pos.lng - from.lng) * e,
      };
      board.paint();
      if (t < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  let drawnKey = "";
  window.LongMap = {
    counts: counts,
    failed: function () { return failed || !map; },
    load: boot,
    listen: function (fn) { onPick = fn; },
    drag: function (on) {
      if (map) map.setOptions({ gestureHandling: on ? "greedy" : "none", draggable: !!on });
    },
    noteStep: function (key) {
      if (key !== stepKey) { stepKey = key; riderMoved = false; }
    },
    refit: function () {
      riderMoved = false;
      fit(lastFit.points, lastFit.zoom, true);
    },
    center: function () {
      if (!map) return null;
      const point = map.getCenter();
      return point ? { lat: point.lat(), lng: point.lng() } : null;
    },
    onIdle: function (fn) { onIdle = fn; },
    onMove: function (fn) { onMove = fn; },
    aiming: function (on) { centerMode = !!on; },
    approach: approach,
    swapView: swapView,
    showMap: showMap,
    draw: function (spec) {
      if (failed || !map) return false;
      const signature = JSON.stringify({
        pickup: spec.pickup && spec.pickup.lat,
        destination: spec.destination && spec.destination.lat,
        routes: (spec.routes || []).map(function (route) {
          const path = route.path || [];
          const last = path[path.length - 1] || {};
          let south = 90;
          path.forEach(function (point) {
            if (point && point.lat < south) south = point.lat;
          });
          return [route.style, route.selected ? 1 : 0, path.length, last.lat, last.lng, south];
        }),
      });
      if (signature === drawnKey && markers.length) return true;
      drawnKey = signature;
      if (map.getTilt && map.getTilt()) map.setTilt(0);
      if (map.getHeading && map.getHeading()) map.setHeading(0);
      parkFilm();
      bindLabel();
      showMap();
      clear();
      (spec.routes || []).forEach(function (route) {
        if (!route.path || route.path.length < 2) return;
        if (route.style === "direct") dash(route.path, 0.6);
        else dots(route.path, route.selected ? 1 : 0.4, !!route.selected);
      });
      if (spec.halo && spec.pickup) {
        markers.push(new google.maps.Marker({
          map: map,
          position: spec.pickup,
          clickable: false,
          zIndex: 1,
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 24,
            fillColor: GREEN,
            fillOpacity: 0.18,
            strokeWeight: 0,
          },
        }));
      }
      if (car) { car.setMap(null); car = null; }
      if (spec.pickup) pin(spec.pickup, "pickup", spec.pickupName || "");
      if (spec.destination) pin(spec.destination, "destination", spec.destinationName || "");
      if (spec.driver && !approachLive) placeCar(spec.driver);
      const points = [spec.pickup, spec.destination].filter(Boolean);
      if (spec.driver && !approachLive) points.push(spec.driver);
      (spec.routes || []).forEach(function (route) { (route.path || []).forEach(function (point) { points.push(point); }); });
      fit(spec.zoom ? [spec.pickup] : points, spec.zoom || 0);
      return true;
    },
    showPlace: function (place) {
      document.getElementById("plain").hidden = true;
      document.getElementById("photo").hidden = true;
      if (!service || !pano || !place) return Promise.resolve(false);
      document.getElementById("gmap").hidden = true;
      document.getElementById("pano").hidden = false;
      google.maps.event.trigger(pano, "resize");
      return service.getPanorama({
        location: { lat: place.lat, lng: place.lng },
        radius: 60,
        sources: ["outdoor"],
      }).then(function (result) {
        const data = result.data || result;
        const id = data.location && data.location.pano;
        if (!id) return false;
        pano.setPano(id);
        pano.setVisible(true);
        google.maps.event.trigger(pano, "resize");
        const where = data.location.latLng;
        const from = { lat: typeof where.lat === "function" ? where.lat() : place.lat, lng: typeof where.lng === "function" ? where.lng() : place.lng };
        const aim = place.lookAt || place;
        return new Promise(function (resolve) {
          let settled = false;
          function go() {
            if (settled) return;
            settled = true;
            turn(heading(from, aim));
            resolve(true);
          }
          const once = pano.addListener("pano_changed", function () {
            google.maps.event.removeListener(once);
            go();
          });
          setTimeout(go, 800);
        });
      }).catch(function () { return false; });
    },
    stopTurn: stopMotion,
    cover: function () {
      cover.bottom = 32;
      if (map) google.maps.event.trigger(map, "resize");
      if (pano) google.maps.event.trigger(pano, "resize");
      redrawLabels();
    },
    road: roadMap,
    driveRoute: driveRoute,
    driveStreet: driveStreet,
    flyRoute: flyRoute,
    glideStreet: glideStreet,
    showScenic: function (place, heading) {
      const card = document.getElementById("pass-photo");
      const box = document.getElementById("pass-view");
      if (!card || !box || !service || !place || place.lat == null) return Promise.resolve(false);
      card.hidden = false;
      const face = heading || 0;
      function paint(id) {
        if (!id || !passPano) return;
        passPano.setPano(id);
        passPano.setPov({ heading: face, pitch: 8 });
        passPano.setVisible(true);
        google.maps.event.trigger(passPano, "resize");
      }
      const ready = passPano ? Promise.resolve() : google.maps.importLibrary("streetView").then(function (lib) {
        passPano = new lib.StreetViewPanorama(box, {
          visible: true,
          addressControl: false,
          linksControl: false,
          panControl: false,
          zoomControl: false,
          fullscreenControl: false,
          motionTracking: false,
          motionTrackingControl: false,
          clickToGo: false,
          scrollwheel: false,
          disableDefaultUI: true,
          showRoadLabels: false,
          enableCloseButton: false,
          pov: { heading: face, pitch: 8 },
        });
      });
      return ready.then(function () {
        return service.getPanorama({ location: { lat: place.lat, lng: place.lng }, radius: 80, sources: ["outdoor"] });
      }).then(function (result) {
        const data = result && (result.data || result);
        const id = data && data.location && data.location.pano;
        if (!id) return false;
        paint(id);
        requestAnimationFrame(function () { paint(id); });
        return true;
      }).catch(function () { return false; });
    },
    fadeOut: fadeOut,
    preferFlat: function () { return flatForVisit; },
  };
})();
