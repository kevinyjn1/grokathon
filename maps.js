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
    document.getElementById("gmap").hidden = false;
    document.getElementById("pano").hidden = true;
    document.getElementById("plain").hidden = true;
    document.getElementById("photo").hidden = true;
    if (map) google.maps.event.trigger(map, "resize");
  }

  function fit(points, zoom) {
    if (!map) return;
    google.maps.event.trigger(map, "resize");
    if (zoom) {
      map.setZoom(zoom);
      if (points[0]) map.setCenter(points[0]);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    points.forEach(function (point) { if (point) bounds.extend(point); });
    if (!bounds.isEmpty()) map.fitBounds(bounds, 18);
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
      if (!map) return false;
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
    stopTurn: function () { turnToken += 1; },
  };
})();
