/* One Map and one StreetViewPanorama for the whole ride. Nothing from Google is stored. */
(function () {
  const counts = { map: 0, panorama: 0 };
  window.__longwayMaps = counts;
  const INK = "#12251f";
  const GREEN = "#1f6f62";
  let map = null;
  let pano = null;
  let service = null;
  let ready = null;
  let failed = false;
  let markers = [];
  let labels = [];
  let lines = [];
  let turnToken = 0;
  let onPick = null;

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
          gestureHandling: "none",
          keyboardShortcuts: false,
          streetViewControl: false,
          backgroundColor: "#e7eee6",
        });
        counts.map += 1;
        pano = new StreetViewPanorama(document.getElementById("pano"), {
          visible: false,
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
        service = new StreetViewService();
        map.addListener("click", function (event) {
          if (onPick) onPick(event.latLng.lat(), event.latLng.lng());
        });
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
      const point = this.getProjection().fromLatLngToDivPixel(this.position);
      if (!point || !this.el) return;
      const width = this.el.offsetWidth || 60;
      const height = this.el.offsetHeight || 18;
      const box = map.getDiv().getBoundingClientRect();
      let left = point.x + 14;
      let top = point.y - 14;
      if (left + width > box.width - 8) left = Math.max(8, point.x - width - 8);
      if (top < 8) top = 8;
      if (top + height > box.height - 8) top = Math.max(8, box.height - height - 8);
      this.el.style.left = left + "px";
      this.el.style.top = top + "px";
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

  function showMap() {
    if (failed) return;
    document.getElementById("gmap").hidden = false;
    document.getElementById("pano").hidden = true;
    document.getElementById("plain").hidden = true;
    document.getElementById("photo").hidden = true;
    if (map) google.maps.event.trigger(map, "resize");
  }

  let cover = { top: 48, right: 16, bottom: 32, left: 16 };
  let motionToken = 0;
  let car = null;
  let hybridTimer = 0;

  function padding() {
    return { top: cover.top, right: cover.right, bottom: cover.bottom, left: cover.left };
  }

  function fit(points, zoom) {
    if (!map) return;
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
    if (hybridTimer) { clearTimeout(hybridTimer); hybridTimer = 0; }
    if (car) { car.setMap(null); car = null; }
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

  function driveRoute(spec) {
    if (failed || !map || !spec.path || spec.path.length < 2) return Promise.resolve(false);
    const token = ++motionToken;
    showMap();
    clear();
    if (spec.hybrid) hybridMap();
    else roadMap();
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
      icons: [{ icon: dotIcon("#ffffff", 3.2, spec.hybrid ? 0.7 : 0.45), offset: "0", repeat: "16px" }],
      zIndex: 1,
    }));
    const driven = new google.maps.Polyline({
      map: map,
      path: [spec.path[0]],
      strokeColor: "#ffffff",
      strokeOpacity: 1,
      strokeWeight: 9,
      icons: [{ icon: dotIcon(GREEN, 3.2, 1), offset: "0", repeat: "16px" }],
      zIndex: 2,
    });
    lines.push(driven);
    fit(spec.path, 0);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ms = reduced ? 0 : (spec.ms || 4000);
    return new Promise(function (resolve) {
      if (!ms) {
        driven.setPath(spec.path);
        placeCar(spec.path[spec.path.length - 1]);
        resolve(true);
        return;
      }
      const started = performance.now();
      function frame(now) {
        if (token !== motionToken) { resolve(false); return; }
        const t = Math.min(1, (now - started) / ms);
        const dist = total * t;
        driven.setPath(sliceTo(samples, dist));
        placeCar(pointAt(samples, dist));
        if (t < 1) requestAnimationFrame(frame);
        else resolve(true);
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

  window.LongMap = {
    counts: counts,
    failed: function () { return failed || !map; },
    load: boot,
    listen: function (fn) { onPick = fn; },
    drag: function (on) {
      if (map) map.setOptions({ gestureHandling: on ? "auto" : "none", draggable: !!on });
    },
    showMap: showMap,
    draw: function (spec) {
      if (failed || !map) return false;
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
      if (spec.pickup) pin(spec.pickup, "pickup", spec.pickupName || "");
      if (spec.destination) pin(spec.destination, "destination", spec.destinationName || "");
      if (spec.driver) pin(spec.driver, "pickup", spec.driverName || "");
      const points = [spec.pickup, spec.destination, spec.driver].filter(Boolean);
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
    },
    road: roadMap,
    driveRoute: driveRoute,
    driveStreet: driveStreet,
  };
})();
