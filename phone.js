/* The iPhone shell: three tabs, one address. A hidden tab does not poll. */
(function () {
  let tab = "rider";
  let crewOrigin = "";
  let crewWaiting = null;
  let grokBusy = false;
  let shownRide = null;

  function allows(name) {
    return tab === name;
  }

  function rideId() {
    return window.LongWayRideId || new URLSearchParams(location.search).get("ride") || "";
  }

  function runOpen(ride) {
    return !!(ride && ["planning", "asking", "dispatching", "boarded"].includes(ride.status));
  }

  function crewWaits(ride) {
    if (crewWaiting != null) return crewWaiting;
    return !!(ride && ["assigned", "accepted", "started"].includes(ride.status));
  }

  function paintDots(ride) {
    const grok = document.getElementById("dot-grok");
    const crew = document.getElementById("dot-crew");
    if (grok) grok.hidden = !runOpen(ride);
    if (crew) crew.hidden = !crewWaits(ride);
  }

  function ev(ride, name) {
    const found = (ride.events || []).find((item) => item.name === name);
    return found ? found.seconds : null;
  }

  function has(ride, name) {
    return ev(ride, name) != null;
  }

  function duration(start, end) {
    if (start == null || end == null) return null;
    return Math.max(0, end - start);
  }

  function metaLine(ride, kind, seconds) {
    const run = Desk.runId(kind === "intake" ? ride.intakeRunId : ride.dispatchRunId);
    const bits = [];
    if (kind === "intake" && (ride.checked || []).length) {
      const count = ride.checked.length;
      bits.push(count === 1 ? "1 fact looked up" : count + " facts looked up");
    }
    if (seconds != null && seconds !== "") bits.push(Desk.age(seconds));
    if (run) bits.push("run " + run);
    return bits.join(", ");
  }

  function card(kind) {
    return document.getElementById(kind === "intake" ? "card-intake" : "card-dispatch");
  }

  function ensureCard(kind) {
    const node = card(kind);
    if (!node || node.dataset.ready) return node;
    node.dataset.ready = "1";
    const number = kind === "intake" ? "1" : "2";
    const name = kind === "intake" ? "Plan the ride" : "Dispatch";
    const idle = kind === "intake"
      ? "Starts when the rider asks for routes. Grok looks up what is true tonight, lays out the options and recommends one."
      : "Starts when the rider has chosen a route. Grok weighs the roster and picks the driver and the pickup time.";
    node.innerHTML = `
      <div data-idle><div class="flow-head"><span class="num">${number}</span><span class="name">${name}</span></div><p class="t13 muted">${idle}</p></div>
      <div data-work hidden>
        <div class="flow-head"><span class="num"><i class="work-dot"></i></span><span class="name">${name}</span><span class="secs" data-live></span></div>
        <p class="t17" data-work-title></p>
        <div data-notes></div>
        <p class="t12 muted" data-meta></p>
      </div>
      <div data-done hidden>
        <div class="flow-head"><span class="num">${number}</span><span class="name">${name}</span></div>
        <div data-body></div>
        <p class="t12 muted" data-meta></p>
      </div>`;
    return node;
  }

  function modeOf(ride, kind) {
    if (!ride) return "idle";
    if (kind === "intake") {
      if (ride.status === "planning" || ride.status === "asking") return "work";
      return "done";
    }
    if (["planning", "asking", "choosing"].includes(ride.status)) return "idle";
    if (ride.status === "boarded" || ride.status === "dispatching") return "work";
    return "done";
  }

  function paintCard(ride, kind) {
    const node = ensureCard(kind);
    if (!node) return;
    const mode = modeOf(ride, kind);
    node.classList.toggle("idle", mode === "idle");
    node.classList.toggle("working", mode === "work");
    node.classList.toggle("done", mode === "done");
    node.querySelector("[data-idle]").hidden = mode !== "idle";
    node.querySelector("[data-work]").hidden = mode !== "work";
    node.querySelector("[data-done]").hidden = mode !== "done";
    if (mode === "work" && ride) {
      node.querySelector("[data-live]").textContent = Desk.age(ride.seconds || 0);
      const title = node.querySelector("[data-work-title]");
      const notes = node.querySelector("[data-notes]");
      if (ride.status === "asking") {
        title.textContent = "Asked the rider one question";
        notes.innerHTML = `<p class="t13">${Desk.clean(ride.question || "")}</p>`;
      } else {
        title.textContent = "Grok is looking things up";
        notes.innerHTML = (ride.notes || []).map((text) => `<p class="t13">• ${Desk.clean(text)}</p>`).join("");
      }
      node.querySelector("[data-work] [data-meta]").textContent = metaLine(ride, kind, ride.seconds || 0);
    }
    if (mode === "done" && ride) {
      const body = node.querySelector("[data-body]");
      const start = ev(ride, kind === "intake" ? "Intake run started" : "Dispatch run started");
      const end = ev(ride, kind === "intake" ? "Job on the board" : "Driver and pickup");
      const frozen = duration(start, end);
      if (kind === "intake") {
        const chosen = ride.chosen;
        const suggested = ride.recommend;
        if (chosen) {
          const same = !suggested || suggested === chosen;
          const spoken = String(chosen).startsWith("The ") ? "the" + String(chosen).slice(3) : chosen;
          const hinted = String(suggested || "").startsWith("The ") ? "the" + String(suggested).slice(3) : suggested;
          body.innerHTML = `<p class="t17">The rider chose ${Desk.clean(spoken)}</p><p class="t13">${same ? "Grok suggested it." : "Grok suggested " + Desk.clean(hinted) + "."}</p>`;
        } else {
          const rows = (ride.checked || []).map((item) => `<p class="t13">• ${Desk.clean(item.fact || "")}</p>`).join("");
          body.innerHTML = `${rows}<p class="t17">Suggested ${Desk.clean(suggested || "")}</p><p class="t13">${Desk.clean(ride.reason || "")}</p>`;
        }
      } else if (ride.status === "holding") {
        body.innerHTML = `<p class="t17">Waiting for a driver</p><p class="t13">${Desk.clean(ride.riderLine || "")}</p>`;
      } else {
        const who = ride.driverName ? `Sent ${ride.driverName}, pickup at ${ride.pickupTime || ""}` : "Waiting for a driver";
        body.innerHTML = `<p class="t17">${Desk.clean(who)}</p><p class="office-quote">${Desk.clean(ride.dispatchReason || "")}</p><p class="t12">Posted the assignment and the brief to the crew app</p>`;
      }
      node.querySelector("[data-done] [data-meta]").textContent = metaLine(ride, kind, frozen);
    }
  }

  function paintGrok(ride) {
    shownRide = ride;
    const pill = document.getElementById("pg-pill");
    if (pill) {
      const open = runOpen(ride);
      const finished = ride && (ride.status === "completed" || ride.status === "cancelled");
      pill.textContent = open ? "Working" : finished ? "Finished" : "Idle";
      pill.className = open ? "pill working" : "pill idle";
    }
    ["booking", "drive", "roster", "pickup"].forEach((name) => {
      const arrow = document.querySelector(`#pg-diagram [data-arrow="${name}"]`);
      if (!arrow) return;
      let on = false;
      if (ride) {
        if (name === "booking") on = has(ride, "Intake run started") || !!ride.intakeRunId;
        if (name === "drive") on = ride.status === "choosing" || ride.status === "asking" || !!ride.chosen || has(ride, "Job on the board");
        if (name === "roster") on = has(ride, "Dispatch run started") || !!ride.dispatchRunId;
        if (name === "pickup") on = has(ride, "Driver and pickup") || ["assigned", "accepted", "started", "completed"].includes(ride.status);
      }
      arrow.classList.toggle("on", on);
    });
    paintCard(ride, "intake");
    paintCard(ride, "dispatch");
    paintDots(ride);
  }

  function note(ride) {
    paintDots(ride);
    if (tab === "grok") paintGrok(ride);
    else shownRide = ride;
  }

  async function grokPoll() {
    if (grokBusy || !allows("grok")) return;
    const id = rideId();
    if (!id) {
      paintGrok(null);
      return;
    }
    grokBusy = true;
    try {
      const response = await fetch("/api/rides/" + encodeURIComponent(id));
      if (!response.ok) return;
      paintGrok(await response.json());
    } catch (error) {
      return;
    } finally {
      grokBusy = false;
    }
  }

  function resetCrew() {
    try { sessionStorage.setItem("longway-reset-crew", "1"); } catch (error) { /* the next load still tells the driver */ }
    const frame = document.getElementById("crew-frame");
    if (!frame || !frame.contentWindow || !crewOrigin) return;
    frame.contentWindow.postMessage({ type: "longway-reset" }, crewOrigin);
    crewWaiting = false;
    paintDots(shownRide);
  }

  function tellCrew() {
    const frame = document.getElementById("crew-frame");
    if (!frame || !frame.contentWindow || !crewOrigin) return;
    frame.contentWindow.postMessage(
      { type: "longway-visible", visible: allows("crew") },
      crewOrigin
    );
    let wipe = false;
    try { wipe = sessionStorage.getItem("longway-reset-crew") === "1"; } catch (error) { wipe = false; }
    if (!wipe) return;
    frame.contentWindow.postMessage({ type: "longway-reset" }, crewOrigin);
    try { sessionStorage.removeItem("longway-reset-crew"); } catch (error) { /* already clear */ }
    crewWaiting = false;
    paintDots(shownRide);
  }

  function show(next) {
    if (next === tab) return;
    tab = next;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const panels = document.querySelectorAll(".tab-panel");
    panels.forEach((panel) => {
      const on = panel.dataset.tab === next;
      if (reduced) {
        panel.classList.toggle("is-on", on);
        panel.hidden = !on;
        return;
      }
      if (on) {
        panel.hidden = false;
        panel.classList.add("is-on");
        panel.style.transition = "none";
        panel.style.opacity = "0";
      } else {
        panel.classList.remove("is-on");
      }
    });
    if (!reduced) {
      panels.forEach((panel) => {
        if (!panel.classList.contains("is-on")) return;
        void panel.offsetWidth;
        panel.style.transition = "";
        panel.style.opacity = "";
      });
      setTimeout(() => {
        panels.forEach((panel) => {
          panel.hidden = !panel.classList.contains("is-on");
          panel.style.transition = "";
          panel.style.opacity = "";
        });
      }, 160);
    }
    document.querySelectorAll(".tabbar .tab").forEach((button) => {
      button.classList.toggle("on", button.dataset.tab === next);
    });
    history.replaceState(null, "", location.pathname + location.search);
    tellCrew();
    if (next === "grok") {
      if (shownRide) paintGrok(shownRide);
      grokPoll();
    }
    if (next === "rider" && window.LongWayPoll) window.LongWayPoll();
  }

  window.LongWayPhone = { allows: allows, note: note, resetCrew: resetCrew };

  document.getElementById("tabbar").addEventListener("click", (event) => {
    const button = event.target.closest(".tab");
    if (!button) return;
    show(button.dataset.tab);
  });

  window.addEventListener("message", (event) => {
    if (!crewOrigin || event.origin !== crewOrigin) return;
    if (!event.data || event.data.type !== "longway-crew") return;
    crewWaiting = !!event.data.waiting;
    paintDots(shownRide);
  });

  function placeKeyboard() {
    const vv = window.visualViewport;
    const shell = document.querySelector(".iphone");
    const sheet = document.getElementById("sheet");
    if (!vv || !shell) return;
    const overlap = Math.round(window.innerHeight - vv.height - vv.offsetTop);
    const up = overlap > 80;
    document.body.classList.toggle("keyboard", up);
    if (up) {
      shell.style.top = vv.offsetTop + "px";
      shell.style.height = vv.height + "px";
      if (sheet) sheet.style.bottom = "8px";
    } else {
      shell.style.top = "";
      shell.style.height = "";
      if (sheet) sheet.style.bottom = "";
    }
  }

  if (window.visualViewport) {
    visualViewport.addEventListener("resize", placeKeyboard);
    visualViewport.addEventListener("scroll", placeKeyboard);
  }

  document.addEventListener("focusout", (event) => {
    if (!event.target.matches("input, textarea")) return;
    setTimeout(() => {
      const active = document.activeElement;
      if (active && active.matches && active.matches("input, textarea")) return;
      document.body.classList.remove("keyboard");
      const shell = document.querySelector(".iphone");
      const sheet = document.getElementById("sheet");
      if (shell) { shell.style.top = ""; shell.style.height = ""; }
      if (sheet) sheet.style.bottom = "";
      window.scrollTo(0, 0);
    }, 60);
  });

  let woke = false;
  function askWake() {
    if (!navigator.wakeLock) return;
    navigator.wakeLock.request("screen").catch(() => {});
  }
  document.addEventListener("pointerdown", () => {
    woke = true;
    askWake();
  }, { once: true });

  document.addEventListener("visibilitychange", () => {
    tellCrew();
    if (document.visibilityState === "visible" && woke) askWake();
    if (document.hidden) return;
    if (tab === "grok") grokPoll();
    if (tab === "rider" && window.LongWayPoll) window.LongWayPoll();
  });

  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(() => {}, () => {}, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 60000,
    });
  }

  ensureCard("intake");
  ensureCard("dispatch");
  setInterval(grokPoll, 1000);

  fetch("/api/health").then((response) => response.json()).then((health) => {
    if (!health.crew) return;
    crewOrigin = new URL(health.crew).origin;
    const frame = document.getElementById("crew-frame");
    frame.src = health.crew.replace(/\/$/, "") + "/?phone=1";
    frame.addEventListener("load", tellCrew);
  }).catch(() => {});
})();
