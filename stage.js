let rides = [];
let follow = new URLSearchParams(location.search).get("ride") || "";
let crewBase = "";
let tickAt = 0;
let tickBase = 0;

function ev(ride, name) {
  const found = (ride.events || []).find((item) => item.name === name);
  return found ? found.seconds : null;
}

function has(ride, name) {
  return ev(ride, name) != null;
}

function current() {
  return rides.find((ride) => ride.id === follow) || null;
}

function liveSeconds(ride) {
  if (!ride) return 0;
  const live = ["planning", "asking", "dispatching", "boarded", "holding"].includes(ride.status);
  if (!live) return ride.seconds;
  return tickBase + Math.floor((Date.now() - tickAt) / 1000);
}

function duration(start, end) {
  if (start == null) return null;
  if (end != null) return Math.max(0, end - start);
  return null;
}

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^api\./, "").replace(/^www\./, ""); }
  catch (error) { return ""; }
}

function card(kind) {
  return document.getElementById(kind === "intake" ? "card-intake" : "card-dispatch");
}

function ensureCard(kind) {
  const node = card(kind);
  if (node.dataset.ready) return node;
  node.dataset.ready = "1";
  const number = kind === "intake" ? "1" : "2";
  const name = kind === "intake" ? "Plan the ride" : "Dispatch";
  const idle = kind === "intake"
    ? "Starts when the rider asks for routes. Grok looks up what is true tonight, lays out the options and recommends one."
    : "Starts when the rider has chosen a route. Grok weighs the roster and picks the driver and the pickup time.";
  node.innerHTML = `
    <div data-idle><p class="t17">${name}</p><p class="on-muted">${idle}</p></div>
    <div data-work hidden>
      <div class="flow-head"><span class="num"><i class="pulse-dot"></i></span><span class="name">${name}</span><span class="secs" data-live></span></div>
      <p class="t12 on-muted">From ${kind === "intake" ? "the customer app" : "the crew app"} <span class="run" data-run></span></p>
      <p class="t17" data-work-title>Grok is looking things up</p>
      <div data-notes></div>
      <p class="t13" data-work-mark></p>
      <button class="btn" type="button" data-retry hidden>Retry</button>
    </div>
    <div data-done hidden>
      <div class="flow-head"><span class="num">${number}</span><span class="name">${name}</span><span class="secs" data-frozen></span></div>
      <p class="t12 on-muted">From ${kind === "intake" ? "the customer app" : "the crew app"} <span class="run" data-run></span></p>
      <div data-body></div>
    </div>`;
  return node;
}

function modeOf(ride, kind) {
  if (!ride) return "idle";
  if (kind === "intake") {
    if (ride.status === "planning") return "work";
    if (ride.status === "asking") return "asked";
    return "done";
  }
  if (["planning", "asking", "choosing"].includes(ride.status)) return "idle";
  if (ride.status === "boarded" || ride.status === "dispatching") return "work";
  return "done";
}

function notesHtml(ride) {
  return (ride.notes || []).map((text) => `<p class="t13">• ${Desk.clean(text)}</p>`).join("");
}

function lookedUp(ride) {
  const rows = (ride.checked || []).map((item) => {
    const host = hostOf(item.source);
    const source = host ? `<span class="on-muted">${host}</span>` : "";
    return `<p class="t13 check-row"><span>${Desk.clean(item.fact || "")}</span>${source}</p>`;
  }).join("");
  return `<p class="t15">Looked up tonight</p>${rows}`;
}

function paintCard(ride, kind) {
  const node = ensureCard(kind);
  const mode = modeOf(ride, kind);
  node.classList.toggle("idle", mode === "idle");
  node.classList.toggle("working", mode === "work" || mode === "asked");
  node.querySelector("[data-idle]").hidden = mode !== "idle";
  node.querySelector("[data-work]").hidden = mode !== "work" && mode !== "asked";
  node.querySelector("[data-done]").hidden = mode !== "done";
  const live = liveSeconds(ride);
  if (mode === "work" || mode === "asked") {
    node.querySelector("[data-live]").textContent = Desk.age(live);
    const run = Desk.runId(kind === "intake" ? ride.intakeRunId : ride.dispatchRunId);
    node.querySelector("[data-work] [data-run]").textContent = run ? `run ${run}` : "";
    const title = node.querySelector("[data-work-title]");
    const notes = node.querySelector("[data-notes]");
    if (mode === "asked") {
      title.textContent = "Asked the rider one question";
      notes.innerHTML = `<p class="office-quote">${Desk.clean(ride.question || "")}</p>`;
    } else {
      title.textContent = "Grok is looking things up";
      notes.innerHTML = notesHtml(ride);
    }
    const mark = (ride && (ride.crewError || ride.error)) || "";
    node.querySelector("[data-work-mark]").textContent = mark;
    const retry = node.querySelector("[data-retry]");
    const can = Boolean(ride && ((kind === "intake" && ride.canRetry) || (kind === "dispatch" && ride.crewCanRetry)));
    retry.hidden = !can;
  }
  if (mode === "done" && ride) {
    const start = ev(ride, kind === "intake" ? "Intake run started" : "Dispatch run started");
    const end = ev(ride, kind === "intake" ? "Job on the board" : "Driver and pickup");
    const frozen = duration(start, end);
    node.querySelector("[data-frozen]").textContent = frozen == null ? "" : Desk.age(frozen);
    const run = Desk.runId(kind === "intake" ? ride.intakeRunId : ride.dispatchRunId);
    node.querySelector("[data-done] [data-run]").textContent = run ? `run ${run}` : "";
    const body = node.querySelector("[data-body]");
    const count = (ride.options || []).length;
    if (kind === "intake") {
      const chosen = ride.chosen;
      const suggested = ride.recommend;
      if (chosen) {
        const same = !suggested || suggested === chosen;
          const spoken = String(chosen).startsWith("The ") ? "the" + String(chosen).slice(3) : chosen;
          const hinted = String(suggested || "").startsWith("The ") ? "the" + String(suggested).slice(3) : suggested;
          body.innerHTML = `<p class="t17">The rider chose ${Desk.clean(spoken)}</p><p class="t13">${same ? "Grok suggested it." : "Grok suggested " + Desk.clean(hinted) + "."}</p>`;
      } else {
        body.innerHTML = `${lookedUp(ride)}<p class="t17">Suggested ${Desk.clean(suggested || "")}</p><p class="office-quote">${Desk.clean(ride.reason || "")}</p><p class="t12 on-muted">Sent ${count} options to the customer app</p>`;
      }
    } else if (ride.status === "holding") {
      body.innerHTML = `<p class="t17">Waiting for a driver</p><p class="office-quote">${Desk.clean(ride.riderLine || "")}</p>`;
    } else {
      const who = ride.driverName ? `Sent ${ride.driverName}, pickup at ${ride.pickupTime || ""}` : "Waiting for a driver";
      body.innerHTML = `<p class="t17">${Desk.clean(who)}</p><p class="office-quote">${Desk.clean(ride.dispatchReason || "")}</p><p class="t12 on-muted">Posted the assignment and the brief to the crew app</p>`;
    }
  }
}

function paint() {
  const ride = current();
  const title = document.getElementById("g-title");
  const pill = document.getElementById("g-pill");
  const line = document.getElementById("g-line");
  if (!ride) {
    title.textContent = "Waiting for a ride";
    pill.textContent = "Idle";
    pill.className = "pill idle";
    line.textContent = "Grok runs two workflows for every ride. Each starts when an app asks, and ends with Grok's answer.";
  } else {
    title.textContent = `Ride to ${ride.destination}`;
    const working = ["planning", "dispatching", "boarded"].includes(ride.status);
    const choosing = ride.status === "choosing" || ride.status === "asking";
    const done = ride.status === "completed";
    pill.textContent = working ? "Working" : choosing ? "Rider is choosing" : ride.status === "holding" ? "Waiting" : done ? "Done" : "Idle";
    pill.className = working || ride.status === "holding" ? "pill wait" : choosing ? "pill idle" : "pill assigned";
    const asked = (ride.events || []).find((item) => item.name === "Request received");
    line.textContent = `Asked at ${asked ? asked.time : ""}. Each workflow starts when an app asks, and ends with Grok's answer.`;
  }
  ["booking", "drive", "roster", "pickup"].forEach((name) => {
    const arrow = document.querySelector(`[data-arrow="${name}"]`);
    let on = false;
    if (ride) {
      if (name === "booking") on = has(ride, "Intake run started") || Boolean(ride.intakeRunId);
      if (name === "drive") on = ride.status === "choosing" || ride.status === "asking" || Boolean(ride.chosen) || has(ride, "Job on the board");
      if (name === "roster") on = has(ride, "Dispatch run started") || Boolean(ride.dispatchRunId);
      if (name === "pickup") on = has(ride, "Driver and pickup") || ["assigned", "accepted", "started", "completed"].includes(ride.status);
    }
    arrow.classList.toggle("on", on);
  });
  paintCard(ride, "intake");
  paintCard(ride, "dispatch");
  const foot = document.getElementById("g-foot");
  if (!ride) {
    foot.textContent = "Nothing here is decided by the apps. They ask, Grok answers, they check the answer.";
  } else if (["planning", "asking"].includes(ride.status)) {
    foot.textContent = "Grok's last eight answers took 12 to 30 seconds.";
  } else {
    const assigned = ev(ride, "Driver and pickup");
    const runs = (ride.intakeRunId ? 1 : 0) + (ride.dispatchRunId ? 1 : 0);
    const count = runs === 1 ? "1 Grok run" : `${runs} Grok runs`;
    const answer = assigned == null ? "" : `Asked to driver assigned in ${span(assigned)}. `;
    foot.textContent = `${answer}${count}`;
  }
}

function span(seconds) {
  const whole = Math.max(0, Math.round(Number(seconds) || 0));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  const minute = minutes === 1 ? "1 minute" : `${minutes} minutes`;
  const second = rest === 1 ? "1 second" : `${rest} seconds`;
  if (!minutes) return second;
  return `${minute} ${second}`;
}

async function load() {
  let ridesNow = [];
  if (follow) {
    const response = await fetch("/api/rides/" + encodeURIComponent(follow));
    if (response.ok) ridesNow = [await response.json()];
  } else {
    const key = localStorage.getItem("longway-rider") || "";
    const response = await fetch("/api/rides?riderKey=" + encodeURIComponent(key));
    if (!response.ok) return;
    ridesNow = (await response.json()).rides || [];
  }
  rides = ridesNow;
  if (follow && !rides.some((ride) => ride.id === follow)) follow = "";
  if (!follow && rides.length) {
    const open = rides.find((ride) => ride.status !== "completed");
    if (open) follow = open.id;
  }
  const ride = current();
  if (ride) {
    tickBase = ride.seconds || 0;
    tickAt = Date.now();
    const url = new URL(location.href);
    if (url.searchParams.get("ride") !== ride.id) {
      url.searchParams.set("ride", ride.id);
      history.replaceState(null, "", url);
    }
  }
  paint();
}

async function retry(kind) {
  const ride = current();
  if (!ride) return;
  const button = document.querySelector(`#card-${kind} [data-retry]`);
  if (button) button.disabled = true;
  const url = kind === "intake" ? `/api/rides/${ride.id}/retry` : `${crewBase}/api/jobs/${ride.id}/retry`;
  try {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      document.getElementById("g-line").textContent = body.error || "Retry did not go through.";
    }
  } catch (error) {
    document.getElementById("g-line").textContent = "Retry did not go through.";
  }
  if (button) button.disabled = false;
  await load();
}

document.getElementById("panel").addEventListener("click", (event) => {
  const button = event.target.closest("[data-retry]");
  if (!button) return;
  retry(button.closest("article").dataset.kind);
});

window.addEventListener("message", (event) => {
  if (event.data && event.data.type === "longway-ready") {
    if (event.data.role === "rider" && event.data.ok === false) {
      if (window.Desk && Desk.launchFail) Desk.launchFail(() => location.reload(), "The rider's phone didn't start.");
      return;
    }
    noteReady(event.data.role);
    return;
  }
  if (event.origin !== location.origin) return;
  if (!event.data || event.data.type !== "longway" || !event.data.rideId) return;
  follow = event.data.rideId;
  load();
});

function fitStage() {
  const stage = document.querySelector(".stage");
  if (!stage) return;
  const scale = Math.min(window.innerWidth / 1440, window.innerHeight / 900);
  stage.style.transformOrigin = "top left";
  stage.style.transform = `scale(${scale})`;
  stage.style.marginLeft = `${Math.max(0, (window.innerWidth - 1440 * scale) / 2)}px`;
  stage.style.marginTop = `${Math.max(0, (window.innerHeight - 900 * scale) / 2)}px`;
}

const stageReady = { rider: false, crew: false };
let launchTimer = 0;
function noteReady(role) {
  if (role === "rider" || role === "crew") stageReady[role] = true;
  if (stageReady.rider && stageReady.crew && window.Desk && Desk.launchReady) {
    clearTimeout(launchTimer);
    Desk.launchReady();
  }
}

async function boot() {
  if (window.Desk && Desk.mountLaunch) Desk.mountLaunch();
  fitStage();
  window.addEventListener("resize", fitStage);
  let health;
  try {
    health = await fetch("/api/health").then((response) => response.json());
  } catch (error) {
    if (window.Desk && Desk.launchFail) Desk.launchFail(() => location.reload());
    return;
  }
  crewBase = health.crew || "";
  if (!crewBase) {
    document.getElementById("g-line").textContent = "The crew address is missing.";
    if (window.Desk && Desk.launchFail) Desk.launchFail(() => location.reload());
    return;
  }
  const query = new URLSearchParams(location.search);
  const at = query.get("at");
  const ride = follow ? `&ride=${encodeURIComponent(follow)}` : "";
  const atQuery = at ? `&at=${encodeURIComponent(at)}` : "&at=ross";
  const flight = query.get("flight");
  const flightQuery = flight === "3d" || flight === "2d" ? `&flight=${flight}` : "";
  document.getElementById("customer-frame").src = `/?frame=1${atQuery}${flightQuery}${ride}`;
  document.getElementById("crew-frame").src = `${crewBase}/?frame=1`;
  launchTimer = setTimeout(() => {
    if (!stageReady.rider && window.Desk && Desk.launchFail) {
      Desk.launchFail(() => location.reload(), "I can't reach the office.");
    }
  }, 6000);
  ensureCard("intake");
  ensureCard("dispatch");
  await load();
  setInterval(load, 1000);
}

boot();
