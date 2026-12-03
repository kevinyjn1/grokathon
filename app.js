const params = new URLSearchParams(location.search);
const demoAt = params.get("at");
let rideId = params.get("ride") || "";
let script = {};
let config = {};
let pickup = null;
let destination = null;
let quoteBody = null;
let lost = false;
let located = false;
let phase = "where";
let current = "";
let fact = "";
let ride = null;
let selected = "";
let results = [];
let introToken = 0;
let skipIntro = null;
let startedIntro = false;
let mapsOn = false;
let searching = false;
let editing = "dest";
let placing = "";
let centerPick = false;
let mapMoved = false;
let centerNamed = null;
let movingMap = false;
let sheetLow = false;
let sheetDrag = false;
let booking = false;
let approachFor = "";
let drove = false;
let quoting = false;
let plainToken = 0;

const say = document.getElementById("say");
const replies = document.getElementById("replies");
const startSay = document.getElementById("start-say");
const destSay = document.getElementById("dest-say");
const HEAR_LINE = "I couldn't hear you. Type it, or use the microphone on the keyboard.";

let voiceOn = true;
let voiceMode = "";
let unlocked = false;
let announced = "";
let pendingSpeak = "";
let pendingQueue = [];
const saidLines = new Set();
let speakToken = 0;
let liveUtter = "";
let speaking = false;
let currentPlayback = null;
let cancelledAt = 0;
let handsFree = false;
let fromVoice = false;
let hearing = false;
let sessionOpen = false;
let recognition = null;
let liveMic = null;
let heardFinal = "";
let heardInterim = "";
let sendTimer = null;
let silenceTimer = null;
let listenTimer = null;
let sendOnEnd = false;
let dropOnEnd = false;
let failedHear = false;
let queuedLine = "";
let keepSheet = false;
let searchGen = 0;

try { voiceOn = localStorage.getItem("longway-voice") !== "off"; } catch (error) { voiceOn = true; }

function isSafari() {
  const ua = navigator.userAgent || "";
  return /Safari/.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Android/.test(ua);
}

function norm(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
}

function storeVoice(on) {
  try { localStorage.setItem("longway-voice", on ? "on" : "off"); } catch (error) { /* keep the choice for this visit */ }
}

function paintSpeaker() {
  const button = document.getElementById("speaker");
  if (!button) return;
  button.classList.toggle("off", !voiceOn);
  button.setAttribute("aria-pressed", voiceOn ? "true" : "false");
}

function ensureVoiceMark() {
  const who = document.getElementById("who");
  if (!who || document.getElementById("voice-mark")) return;
  const mark = document.createElement("span");
  mark.id = "voice-mark";
  mark.className = "voice-mark";
  mark.hidden = true;
  const bars = document.createElement("span");
  bars.className = "bars";
  bars.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 5; i += 1) bars.appendChild(document.createElement("i"));
  const word = document.createElement("span");
  word.id = "voice-word";
  word.className = "t12";
  mark.append(bars, word);
  who.appendChild(mark);
}

function paintVoice(mode) {
  voiceMode = mode || "";
  ensureVoiceMark();
  const mark = document.getElementById("voice-mark");
  const who = document.getElementById("who");
  if (!mark || !who) return;
  mark.hidden = !voiceMode;
  mark.classList.toggle("is-listening", voiceMode === "listening");
  const word = document.getElementById("voice-word");
  if (word) word.textContent = voiceMode === "listening" ? "Listening" : voiceMode === "speaking" ? "Speaking" : "";
  const intro = phase === "intro";
  who.hidden = intro && !voiceMode;
  const name = who.querySelector(".who-name");
  if (name) name.hidden = intro;
  if (intro) {
    document.getElementById("work-dot").hidden = true;
    document.getElementById("secs").hidden = true;
  }
  requestAnimationFrame(sizeSheet);
}

function asks() {
  if (searching) return true;
  return phase === "where" || phase === "time" || phase === "mood" || phase === "talk" || phase === "ask" || phase === "intro" || phase === "choose";
}

function scheduleListen() {
  clearTimeout(listenTimer);
  if (!handsFree || !voiceOn || speaking || hearing || !asks()) return;
  listenTimer = setTimeout(function () {
    if (!handsFree || !voiceOn || speaking || hearing || sessionOpen || !asks()) return;
    const field = activeField();
    const button = field === startSay ? document.getElementById("start-mic") : field === destSay ? document.getElementById("dest-mic") : document.querySelector(".answer .mic");
    startHearing(field, button);
  }, 250);
}

function stopSpoken() {
  const playback = currentPlayback;
  currentPlayback = null;
  if (playback) playback.stop();
}

function haltSpeech() {
  speakToken += 1;
  speechBusy = false;
  queuedLine = "";
  liveUtter = "";
  speaking = false;
  clearTimeout(listenTimer);
  stopSpoken();
  cancelledAt = Date.now();
  paintVoice(hearing ? "listening" : "");
}

function quietLine(text) {
  speaking = false;
  if (liveUtter === text) liveUtter = "";
  paintVoice(hearing ? "listening" : "");
}

function releaseSpeech(text) {
  quietLine(text);
  speechBusy = false;
  if (!voiceOn) return;
  if (pendingQueue.length) {
    const next = pendingQueue.shift();
    setTimeout(function () { startUtterance(next); }, 250);
    return;
  }
  if (!hearing) scheduleListen();
}

async function playParts(parts, index, token, text) {
  if (token !== speakToken || !voiceOn) {
    if (token === speakToken) quietLine(text);
    return;
  }
  if (index >= parts.length) {
    releaseSpeech(text);
    return;
  }
  if (parts[index + 1]) Desk.fetchClip(parts[index + 1]).catch(function () { /* the spoken part falls back on its own */ });
  let playback = null;
  try {
    const blob = await Promise.race([
      Desk.fetchClip(parts[index]),
      new Promise(function (_, reject) { setTimeout(function () { reject(new Error("slow")); }, 1500); }),
    ]);
    if (token !== speakToken || !voiceOn) {
      if (token === speakToken) releaseSpeech(text);
      return;
    }
    playback = await Desk.playBlob(blob);
  } catch (error) {
    if (token !== speakToken || !voiceOn) {
      if (token === speakToken) releaseSpeech(text);
      return;
    }
    playback = Desk.fallbackUtterance(parts[index]);
  }
  if (token !== speakToken || !voiceOn) {
    if (playback) playback.stop();
    if (token === speakToken) releaseSpeech(text);
    return;
  }
  currentPlayback = playback;
  speaking = true;
  playback.start();
  const heard = playback.began ? await playback.began : true;
  if (token !== speakToken || !voiceOn) {
    playback.stop();
    return;
  }
  if (!heard) {
    if (currentPlayback === playback) currentPlayback = null;
    releaseSpeech(text);
    return;
  }
  paintVoice("speaking");
  const reason = await playback.done;
  if (currentPlayback === playback) currentPlayback = null;
  if (token !== speakToken || !voiceOn || reason !== "ended") {
    if (token === speakToken) releaseSpeech(text);
    return;
  }
  setTimeout(function () { playParts(parts, index + 1, token, text); }, 250);
}

let speechBusy = false;
let tappedButton = null;
document.addEventListener("pointerdown", function (event) {
  const button = event.target && event.target.closest ? event.target.closest("button") : null;
  tappedButton = button || null;
}, true);

function startUtterance(text) {
  if (!text || !voiceOn) {
    if (liveUtter === text) liveUtter = "";
    speechBusy = false;
    return;
  }
  if (speechBusy) {
    pendingQueue.push(text);
    return;
  }
  speechBusy = true;
  const token = ++speakToken;
  liveUtter = text;
  const parts = Desk.speechParts(text);
  const wait = Math.max(0, 100 - (Date.now() - cancelledAt));
  const run = function () {
    if (token !== speakToken || !voiceOn) {
      if (liveUtter === text) liveUtter = "";
      return;
    }
    if (!parts.length) {
      releaseSpeech(text);
      return;
    }
    playParts(parts, 0, token, text);
  };
  if (wait) setTimeout(run, wait);
  else run();
}

function speakNow(text) {
  clearTimeout(listenTimer);
  if (!voiceOn) {
    liveUtter = "";
    return;
  }
  if (hearing || sessionOpen) {
    queuedLine = text;
    liveUtter = text;
    dropOnEnd = true;
    if (!isSafari() && recognition) {
      try { recognition.stop(); } catch (error) { /* the end event still speaks the next line */ }
    }
    return;
  }
  if (speaking || currentPlayback) {
    pendingQueue.push(text);
    return;
  }
  startUtterance(text);
}

function considerSpeech(text) {
  const next = String(text || "").trim();
  if (!next || next === script.lost || saidLines.has(next)) return;
  saidLines.add(next);
  announced = next;
  if (!unlocked || !voiceOn) {
    pendingQueue.push(next);
    pendingSpeak = next;
    return;
  }
  pendingSpeak = "";
  speakNow(next);
}

const voiceAsked = new Set();
const voiceFailed = new Map();

function warmVoice(extra) {
  if (!window.Desk || !Desk.fetchClip) return;
  (extra || []).forEach(function (line) {
    if (!line) return;
    Desk.speechParts(line).forEach(function (part) {
      if (!part || voiceAsked.has(part)) return;
      const failed = voiceFailed.get(part);
      if (failed && Date.now() - failed < 60000) return;
      voiceAsked.add(part);
      Desk.fetchClip(part).catch(function () {
        voiceAsked.delete(part);
        voiceFailed.set(part, Date.now());
      });
    });
  });
}

function prime(silent) {
  Desk.unlockAudio();
  if (unlocked) return;
  unlocked = true;
  const queued = pendingQueue.slice();
  pendingQueue = [];
  pendingSpeak = "";
  if (silent || !voiceOn) return;
  queued.forEach(function (line) { speakNow(line); });
}

function waitPitch(text, token) {
  const line = String(text || "").trim();
  return new Promise(function (resolve) {
    const started = Date.now();
    function check() {
      if (token !== introToken || !line || !voiceOn || liveUtter !== line) { resolve(); return; }
      if (Date.now() - started > 20000) { resolve(); return; }
      setTimeout(check, 80);
    }
    check();
  });
}

function heardBox(field) {
  let box = field.parentElement.querySelector(".heard");
  if (!box) {
    box = document.createElement("span");
    box.className = "heard";
    box.hidden = true;
    field.insertAdjacentElement("afterend", box);
  }
  return box;
}

function paintHeard(field) {
  const box = heardBox(field);
  box.hidden = false;
  box.replaceChildren();
  const solid = document.createElement("span");
  solid.className = "settled";
  solid.textContent = heardFinal;
  const soft = document.createElement("span");
  soft.className = "arriving";
  if (heardFinal && heardInterim) soft.textContent = " " + heardInterim;
  else soft.textContent = heardInterim;
  box.append(solid, soft);
  field.value = (heardFinal + " " + heardInterim).trim();
  field.classList.add("is-hearing");
}

function hideHeard(field) {
  if (!field) return;
  const box = field.parentElement.querySelector(".heard");
  if (box) box.hidden = true;
  field.classList.remove("is-hearing");
}

function markMic(button, on) {
  document.querySelectorAll(".mic").forEach(function (node) {
    node.classList.toggle("listening", !!(on && node === button));
  });
}

function activeField() {
  if (!document.getElementById("search").hidden) return editing === "start" ? startSay : destSay;
  return say;
}

function controlFor(text) {
  const want = norm(text);
  if (!want) return null;
  if ((phase === "choose" || phase === "intro") && selected && (want === "watch" || want === "watch again" || want === "show me again")) {
    return { click: function () { replay(selected); } };
  }
  const root = document.getElementById("search").hidden ? document.getElementById("sheet") : document.getElementById("search");
  const nodes = root.querySelectorAll("button.chip, button.main-btn, button.watch-btn, button.list-row, .from-row button");
  for (let i = 0; i < nodes.length; i += 1) {
    const button = nodes[i];
    if (button.hidden || button.closest("[hidden]")) continue;
    const named = button.querySelector("b");
    const label = button.classList.contains("list-row") && named ? named.textContent : button.textContent;
    if (norm(label) === want) return button;
  }
  return null;
}

function hearFail() {
  if (failedHear) return;
  failedHear = true;
  hearing = false;
  clearTimeout(silenceTimer);
  clearTimeout(sendTimer);
  sendTimer = null;
  fact = HEAR_LINE;
  const node = document.getElementById("fact");
  if (node) node.textContent = fact;
  markMic(null, false);
  hideHeard(activeField());
  paintVoice(speaking ? "speaking" : "");
  const field = activeField();
  keepSheet = true;
  if (field) field.focus();
  keepSheet = false;
  if (!isSafari() && recognition && sessionOpen) {
    try { recognition.abort(); } catch (error) { /* the session is already closing */ }
  }
}

function deliver(field, text) {
  const words = String(text || "").trim();
  if (!words || !field) return;
  clearTimeout(sendTimer);
  sendTimer = null;
  field.value = words;
  fromVoice = true;
  if (field !== say) {
    editing = field === startSay ? "start" : "dest";
    paintEnds();
    const hit = controlFor(words);
    fromVoice = false;
    if (hit) { hit.click(); return; }
    commitSearch(words);
    return;
  }
  const hit = controlFor(words);
  if (hit) { say.value = ""; fromVoice = false; hit.click(); return; }
  if (!rideId && phase === "where") {
    fromVoice = false;
    showSearch("dest");
    destSay.value = words;
    editing = "dest";
    commitSearch(words);
    return;
  }
  onSend({ preventDefault: function () {} });
}

function startHearing(field, button) {
  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Ctor) { hearFail(); return; }
  if (sessionOpen && isSafari()) return;
  if (speaking || liveUtter) haltSpeech();
  clearTimeout(sendTimer);
  sendTimer = null;
  clearTimeout(listenTimer);
  failedHear = false;
  sendOnEnd = false;
  dropOnEnd = false;
  queuedLine = "";
  heardFinal = "";
  heardInterim = "";
  liveMic = button;
  let session;
  try { session = new Ctor(); }
  catch (error) { hearFail(); return; }
  recognition = session;
  session.lang = "en-US";
  session.interimResults = true;
  session.continuous = false;
  session.onstart = function () {
    if (recognition !== session) return;
    sessionOpen = true;
    hearing = true;
    handsFree = true;
    markMic(button, true);
    paintVoice("listening");
    paintHeard(field);
  };
  session.onresult = function (event) {
    if (recognition !== session || failedHear || dropOnEnd) return;
    heardFinal = "";
    heardInterim = "";
    for (let i = 0; i < event.results.length; i += 1) {
      const piece = event.results[i][0] ? event.results[i][0].transcript : "";
      if (event.results[i].isFinal) heardFinal = (heardFinal + " " + piece).trim();
      else heardInterim = (heardInterim + " " + piece).trim();
    }
    if (heardFinal || heardInterim) clearTimeout(silenceTimer);
    paintHeard(field);
  };
  session.onerror = function () {
    if (recognition !== session || dropOnEnd) return;
    hearFail();
  };
  session.onend = function () {
    if (recognition !== session) return;
    const text = (heardFinal + " " + heardInterim).trim();
    sessionOpen = false;
    hearing = false;
    clearTimeout(silenceTimer);
    markMic(null, false);
    hideHeard(field);
    const sendNow = sendOnEnd;
    const dropped = dropOnEnd;
    sendOnEnd = false;
    dropOnEnd = false;
    if (!dropped && !failedHear) field.value = text;
    paintVoice(speaking ? "speaking" : "");
    if (dropped) {
      failedHear = false;
      const next = queuedLine;
      queuedLine = "";
      if (next) startUtterance(next);
      return;
    }
    if (failedHear) return;
    if (!text) {
      if (!sendNow) hearFail();
      return;
    }
    sendTimer = setTimeout(function () { deliver(field, field.value.trim() || text); }, sendNow ? 0 : 1000);
  };
  silenceTimer = setTimeout(function () {
    if (recognition !== session || dropOnEnd) return;
    if (!heardFinal && !heardInterim) hearFail();
  }, 8000);
  try { session.start(); }
  catch (error) { hearFail(); }
}

function onMic(event, field, button) {
  event.preventDefault();
  event.stopPropagation();
  if (sessionOpen && liveMic === button) {
    if (isSafari()) return;
    sendOnEnd = true;
    dropOnEnd = false;
    queuedLine = "";
    try { recognition.stop(); }
    catch (error) { hearFail(); }
    return;
  }
  if (sessionOpen && isSafari()) return;
  if (speaking || liveUtter) haltSpeech();
  startHearing(field, button);
}

async function commitSearch(text) {
  const token = ++searchGen;
  clearTimeout(window._search);
  const words = String(text || "").trim();
  const field = editing === "start" ? startSay : destSay;
  field.value = words;
  let found = [];
  if (words) {
    try {
      const body = await api("/api/places/search?q=" + encodeURIComponent(words));
      found = blendResults(words, body.places || []);
    } catch (error) {
      found = blendResults(words, []);
    }
  }
  if (token !== searchGen) return;
  results = found;
  paintResults();
  const want = norm(words);
  const rows = document.querySelectorAll("#search-results .list-row");
  for (let i = 0; i < rows.length; i += 1) {
    const named = rows[i].querySelector("b");
    if (named && norm(named.textContent) === want) { rows[i].click(); return; }
  }
  if (results[0]) pickEnd(results[0]);
}

function riderKey() {
  const key = localStorage.getItem("longway-rider");
  if (key) return key;
  const made = "rider-" + Math.random().toString(36).slice(2);
  localStorage.setItem("longway-rider", made);
  return made;
}

function fill(text, values) {
  return String(text || "").replace(/\{(\w+)\}/g, function (_, name) {
    return values[name] == null ? "" : values[name];
  });
}

async function api(path, options) {
  const response = await fetch(path, options);
  const body = await response.json().catch(function () { return {}; });
  if (!response.ok) {
    const error = new Error(body.error || "The office did not answer.");
    error.body = body;
    throw error;
  }
  return body;
}

let actionBusy = false;
let retryAction = null;

async function once(work) {
  if (actionBusy) return;
  actionBusy = true;
  const focused = document.activeElement && document.activeElement.closest
    ? document.activeElement.closest("button")
    : null;
  const node = tappedButton || focused;
  if (node) {
    node.disabled = true;
    node.classList.add("is-loading");
  }
  try {
    await work();
    retryAction = null;
    if (current === script.failed && rideId) {
      try {
        ride = await api("/api/rides/" + rideId);
        phaseFromRide();
      } catch (error) { /* the next poll shows the ride */ }
      render();
    }
  } catch (error) {
    retryAction = work;
    quoting = false;
    booking = false;
    current = script.failed;
    if (node) {
      node.disabled = false;
      node.classList.remove("is-loading");
    }
    render();
  } finally {
    actionBusy = false;
  }
}

function address() {
  const url = new URL(location.href);
  if (demoAt) url.searchParams.set("at", demoAt);
  if (rideId) url.searchParams.set("ride", rideId);
  else url.searchParams.delete("ride");
  history.replaceState(null, "", url);
  window.LongWayRideId = rideId || "";
  if (document.body.classList.contains("phone-app") && rideId) localStorage.setItem("longway-ride", rideId);
  if (window.parent !== window) window.parent.postMessage({ type: "longway", rideId: rideId }, location.origin);
}

function remember() {
  if (!rideId) return;
  sessionStorage.setItem("longway-step-" + rideId, JSON.stringify({
    phase: phase, current: current, fact: fact, selected: selected, startedIntro: startedIntro,
  }));
}

function restore(id) {
  const raw = sessionStorage.getItem("longway-step-" + id);
  if (!raw) return false;
  try {
    const saved = JSON.parse(raw);
    phase = saved.phase || phase;
    current = saved.current || "";
    fact = saved.fact || "";
    selected = saved.selected || "";
    startedIntro = !!saved.startedIntro;
    return true;
  } catch (error) {
    return false;
  }
}

function hav(a, b) {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function shortFor(sentence) {
  if (sentence === "Ross School of Business") return "Ross";
  const bare = String(sentence || "").replace(/^near /, "");
  const place = (config.popular || []).find(function (item) {
    return item.title === bare || item.title === sentence || item.name === bare;
  });
  return place ? place.name : (sentence || "");
}

function inSentence(name) {
  const text = String(name || "");
  return text.indexOf("The ") === 0 ? "the" + text.slice(3) : text;
}

function helloPlace() {
  const name = pickup && pickup.name ? String(pickup.name) : "";
  if (!name || name === "on this street") return "";
  if (/^(near |at |on )/i.test(name)) return name;
  return "at " + name;
}

function helloLine() {
  const place = helloPlace();
  if (!place) return script.whereBare || "Hi. Where to?";
  return fill(script.where, { place: place });
}

function goingLine(name) {
  const text = String(name || "");
  if (/^straight there$/i.test(text)) return "You're going straight there.";
  return fill(script.started, { route: inSentence(text) });
}

function shownText(value) {
  return String(value || "").replace(/<[^>]*>/g, "");
}

function sentenceName(place) {
  return (place && (place.title || place.name)) || "";
}

function sameSpot(a, b) {
  return !!(a && b && a.lat != null && b.lat != null && hav(a, b) < 30);
}

function unnamedStart(name) {
  const text = String(name || "").trim();
  return !text || text === "on this street" || text === "a pinned place";
}

function startLabel(point) {
  return unnamedStart(point && point.name) ? "Your location" : String(point.name);
}

function startPin(point) {
  if (!point || unnamedStart(point.name) || point.pin === "this street" || point.pin === "Pickup") return "Your location";
  return point.pin || shortFor(point.name);
}

function heardPlace(body) {
  const phrase = body && body.name && body.name !== "a pinned place" ? body.name : "";
  if (unnamedStart(phrase)) return { name: "", pin: "Your location" };
  if (phrase.indexOf("near ") === 0) return { name: phrase, pin: phrase.slice(5) };
  if (phrase.indexOf("on ") === 0) return { name: phrase, pin: phrase.slice(3) };
  return { name: phrase, pin: shortFor(phrase) };
}

function inBox(point) {
  const box = config.box || {};
  return point && point.lat >= box.south && point.lat <= box.north && point.lng >= box.west && point.lng <= box.east;
}

function pinIcon() {
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s6-6.2 6-10a6 6 0 1 0-12 0c0 3.8 6 10 6 10z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="11" r="1.6" fill="currentColor"/></svg>';
}

function mapIcon() {
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7l5-2 6 2 5-2v12l-5 2-6-2-5 2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 5v12M15 7v12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
}

function googleUp() {
  return !!(mapsOn && window.LongMap && !LongMap.failed());
}

function sheetFoot() {
  let foot = document.getElementById("sheet-foot");
  if (foot) return foot;
  foot = document.createElement("div");
  foot.id = "sheet-foot";
  const bar = document.getElementById("answer");
  if (bar && bar.parentNode) bar.parentNode.insertBefore(foot, bar);
  return foot;
}

function sizeSheet() {
  const sheet = document.getElementById("sheet");
  const body = document.getElementById("sheet-body");
  const bar = document.getElementById("answer");
  const foot = sheetFoot();
  if (searching || !sheet || sheet.hidden) return;
  const grab = 44;
  const pad = 12;
  const barH = bar.hidden ? 0 : 12 + bar.offsetHeight;
  const footH = foot ? foot.offsetHeight : 0;
  const wanted = grab + body.scrollHeight + footH + barH + pad;
  const open = Math.min(440, wanted);
  const next = !sheetDrag && sheetLow ? Math.min(132, open) : open;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  sheet.style.transition = reducedMotion || sheetDrag ? "none" : "height 240ms ease";
  sheet.style.height = next + "px";
  body.style.maxHeight = Math.max(80, next - grab - footH - barH - pad) + "px";
  const lift = (next + 28) + "px";
  document.getElementById("locate").style.bottom = lift;
  document.getElementById("minimap").style.bottom = (next + 12) + "px";
  document.getElementById("place-chip").style.bottom = lift;
  ["gmap", "pano", "pano-b", "plain", "map3d"].forEach(function (id) {
    const node = document.getElementById(id);
    if (node) node.style.bottom = next + "px";
  });
  const pin = document.getElementById("center-pin");
  const view = document.getElementById("view");
  if (pin && view) {
    const visible = Math.max(0, view.clientHeight - next);
    pin.style.left = "50%";
    pin.style.top = (visible / 2) + "px";
  }
  if (window.LongMap && LongMap.cover) LongMap.cover();
}

function viewChips(left, place) {
  const route = document.getElementById("view-chip");
  const name = document.getElementById("place-chip");
  route.hidden = !left;
  route.textContent = left || "";
  name.hidden = !place;
  name.textContent = place || "";
}

function hidePassPhoto() {
  const node = document.getElementById("pass-photo");
  if (node) node.hidden = true;
}

function roadHeading(path, place) {
  const along = metersAlong(path, place);
  let walked = 0;
  for (let i = 1; i < path.length; i += 1) {
    const span = hav(path[i - 1], path[i]);
    if (walked + span >= along || i === path.length - 1) {
      const a = path[i - 1];
      const b = path[Math.min(path.length - 1, i)];
      const y = Math.sin((b.lng - a.lng) * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180);
      const x = Math.cos(a.lat * Math.PI / 180) * Math.sin(b.lat * Math.PI / 180) - Math.sin(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.cos((b.lng - a.lng) * Math.PI / 180);
      return Math.round((Math.atan2(y, x) * 180 / Math.PI + 360) % 360);
    }
    walked += span;
  }
  return 0;
}

function holidayEnding(option) {
  const via = (option && option.via) || [];
  const name = String((option && option.name) || "").toLowerCase();
  if (via.indexOf("main-street") >= 0 || (name.indexOf("main street") >= 0 && via.indexOf("kerrytown") < 0)) {
    return [
      { kind: "image", src: "photos/main-google.jpg" },
      { kind: "image", src: "photos/main-packard.jpg" },
      { kind: "video", src: "photos/main-drive.mp4" },
    ];
  }
  if (via.indexOf("kerrytown") >= 0 || name.indexOf("kerry") >= 0) {
    return [{ kind: "image", src: "photos/kerry-fire.jpg" }];
  }
  return null;
}

function holidayShots(option) {
  const ending = holidayEnding(option);
  if (!ending) return null;
  const stills = ending.filter(function (item) { return item.kind === "image"; });
  return stills.length ? stills.map(function (item) { return item.src; }) : null;
}

function playHolidayEnd(option) {
  const frames = holidayEnding(option);
  const layer = document.getElementById("holiday-end");
  const img = layer && layer.querySelector("img");
  const video = layer && layer.querySelector("video");
  if (!frames || !layer || !img) return Promise.resolve(false);
  function show(item) {
    if (item.kind === "video" && video) {
      video.hidden = false;
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      video.setAttribute("playsinline", "");
      video.loop = true;
      if (video.getAttribute("src") !== item.src) video.src = item.src;
      const started = video.play();
      if (started && started.then) {
        started.then(function () { img.hidden = true; }).catch(function () { img.hidden = false; });
      } else img.hidden = true;
      return;
    }
    if (video) video.hidden = true;
    img.hidden = false;
    img.alt = option.name || "";
    img.src = item.src;
  }
  let frame = 0;
  const prev = galleryButton("gallery-prev", "Previous", "prev");
  const next = galleryButton("gallery-next", "Next", "next");
  layer.appendChild(prev);
  layer.appendChild(next);
  function paintNav() {
    prev.hidden = frame <= 0;
    next.hidden = frame >= frames.length - 1;
  }
  function step(by) {
    const nextFrame = frame + by;
    if (nextFrame < 0 || nextFrame >= frames.length) return;
    frame = nextFrame;
    show(frames[frame]);
    paintNav();
  }
  prev.onclick = function (event) {
    event.stopPropagation();
    step(-1);
  };
  next.onclick = function (event) {
    event.stopPropagation();
    step(1);
  };
  show(frames[0]);
  paintNav();
  layer.hidden = false;
  showStreetTitle(option);
  const backPromise = streetBack();
  function onClick(event) {
    if (event.target && event.target.closest && event.target.closest("#street-back, .gallery-nav")) return;
    step(1);
  }
  layer.addEventListener("click", onClick);
  return backPromise.then(function () {
    layer.removeEventListener("click", onClick);
    layer.hidden = true;
    prev.hidden = true;
    next.hidden = true;
    if (video) video.pause();
    const btn = document.getElementById("street-back");
    if (btn) btn.hidden = true;
    const sheet = document.getElementById("sheet");
    if (sheet) sheet.hidden = false;
    return "routes";
  });
}

function galleryButton(id, label, side) {
  let btn = document.getElementById(id);
  if (!btn) {
    btn = document.createElement("button");
    btn.id = id;
    btn.type = "button";
    btn.className = "gallery-nav " + side;
    btn.setAttribute("aria-label", label);
    btn.textContent = side === "prev" ? "‹" : "›";
  }
  return btn;
}

function streetBack() {
  const sheet = document.getElementById("sheet");
  const view = document.getElementById("view");
  if (sheet) sheet.hidden = true;
  ["gmap", "pano", "pano-b", "map3d"].forEach(function (id) {
    const node = document.getElementById(id);
    if (node) node.style.bottom = "0";
  });
  const layer = document.getElementById("holiday-end") || view;
  return new Promise(function (resolve) {
    let btn = document.getElementById("street-back");
    if (!btn) {
      btn = document.createElement("button");
      btn.id = "street-back";
      btn.type = "button";
      btn.className = "street-back";
    }
    layer.appendChild(btn);
    if (!btn) { resolve("routes"); return; }
    btn.textContent = script.backRoutes || "Back to the routes";
    btn.hidden = false;
    btn.onclick = function () {
      btn.hidden = true;
      if (sheet) sheet.hidden = false;
      resolve("routes");
    };
  });
}
function hideTour() {
  const node = document.getElementById("tour-caption");
  if (!node) return;
  node.hidden = true;
  node.classList.remove("street");
  hidePassPhoto();
  const holiday = document.getElementById("holiday-end");
  if (holiday) holiday.hidden = true;
}

function showStreetTitle(option, place) {
  const node = document.getElementById("tour-caption");
  const words = tourWords(option);
  if (!node || !words.name) return;
  const title = node.querySelector("b");
  const body = node.querySelector("span");
  if (title) title.textContent = words.name;
  if (body) body.textContent = (place && place.name) || words.reason;
  node.classList.add("street");
  node.hidden = false;
}

function tourWords(option) {
  const name = String((option && option.name) || "").trim();
  const reason = String((option && option.pitch) || (ride && ride.reason) || "").trim();
  const line = [name, reason].filter(Boolean).join(". ").replace(/\.\s*\./g, ".");
  return { name: name, reason: reason, line: line };
}

function showTour(option, place) {
  const node = document.getElementById("tour-caption");
  const words = tourWords(option);
  if (!node || (!words.name && !words.reason)) return;
  const title = node.querySelector("b");
  const body = node.querySelector("span");
  if (title) title.textContent = words.name;
  if (body) body.textContent = words.reason;
  node.hidden = false;
  viewChips(words.name, place && place.name);
  if (!words.line || speaking || currentPlayback) return;
  speakNow(words.line);
}

function metersAlong(path, point) {
  if (!path || path.length < 2 || !point) return 0;
  let best = 0;
  let bestGap = Infinity;
  let walked = 0;
  for (let i = 1; i < path.length; i += 1) {
    const span = hav(path[i - 1], path[i]);
    const atStart = hav(point, path[i - 1]);
    const atEnd = hav(point, path[i]);
    if (atStart < bestGap) { bestGap = atStart; best = walked; }
    if (atEnd < bestGap) { bestGap = atEnd; best = walked + span; }
    walked += span;
  }
  return best;
}

function setSentence(text, nextFact) {
  const changed = text !== current && !!text;
  current = text;
  fact = nextFact || "";
  if (changed) {
    sheetLow = false;
    sentenceRise = true;
  }
}
let sentenceRise = false;

function spot(id) {
  return ((ride && ride.spots) || []).find(function (item) { return item.id === id; });
}

function optionNamed(name) {
  return ((ride && ride.options) || []).find(function (item) { return item.name === name; });
}

function scenicOptions() {
  return ((ride && ride.options) || []).filter(function (item) { return item.via && item.via.length; });
}

function directOption() {
  return ((ride && ride.options) || []).find(function (item) { return !item.via || !item.via.length; });
}

function checkedLine(items) {
  const blob = (items || []).map(function (item) { return item.source || ""; }).join(" ");
  const words = [];
  if (blob.indexOf("weather.gov") >= 0) words.push("the weather");
  if (blob.indexOf("sunrise-sunset") >= 0) words.push("the light");
  if (blob.indexOf("a2gov") >= 0 || blob.indexOf("wcroads") >= 0) words.push("the roads");
  if (blob.indexOf("mgoblue") >= 0) words.push("the game");
  if (!words.length) return "";
  if (words.length === 1) return "Checked " + words[0] + ".";
  return "Checked " + words.slice(0, -1).join(", ") + " and " + words[words.length - 1] + ".";
}

function suggestions() {
  return (config.popular || []).filter(function (place) {
    return pickup && hav(pickup, place) > 80;
  }).sort(function (a, b) {
    return hav(pickup, a) - hav(pickup, b);
  }).slice(0, 3);
}

function listName(place) {
  return String(sentenceName(place) || (place && place.name) || "").replace(/^the\s+/i, "");
}

function placeKey(place) {
  return norm(sentenceName(place) || (place && place.name) || "").replace(/^the /, "");
}

function looseKey(place) {
  return placeKey(place).replace(/ market$/, "");
}

function dedupePlaces(list) {
  const kept = [];
  list.forEach(function (place) {
    const key = looseKey(place);
    if (!key) return;
    if (kept.some(function (item) { return looseKey(item) === key; })) return;
    kept.push(place);
  });
  return kept;
}

function blendResults(text, places) {
  const q = norm(text);
  const list = (places || []).slice();
  const full = "ross school of business";
  const wantsRoss = q && (full.indexOf(q) === 0 || q.indexOf("ross") === 0);
  const already = list.some(function (place) {
    const blob = placeKey(place);
    return blob === "ross" || blob.indexOf("ross ") === 0 || blob.indexOf("ross school") === 0;
  });
  if (wantsRoss && !already) {
    const demo = (config.demoPickups || []).find(function (item) { return item.id === "ross"; });
    if (demo) {
      list.unshift({
        id: "ross",
        name: "Ross School of Business",
        title: "Ross School of Business",
        detail: "701 Tappan",
        lat: demo.lat,
        lng: demo.lng,
      });
    }
  }
  return dedupePlaces(list).slice(0, 5);
}

function listRow(name, detail, onClick, icon) {
  const row = document.createElement("button");
  row.type = "button";
  row.className = "list-row";
  row.innerHTML = '<span class="mark">' + (icon || pinIcon()) + '</span><span><b></b><small></small></span>';
  row.querySelector("b").textContent = name;
  row.querySelector("small").textContent = detail || "";
  row.addEventListener("click", onClick);
  return row;
}

function chips(labels, onPick) {
  const box = document.createElement("div");
  box.className = "chips";
  labels.forEach(function (label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip";
    button.textContent = label;
    button.addEventListener("click", function () { onPick(label); });
    box.appendChild(button);
  });
  replies.appendChild(box);
}

function notes(list) {
  const box = document.createElement("div");
  box.className = "notes";
  (list || []).forEach(function (text, index) {
    const row = document.createElement("p");
    row.className = index === list.length - 1 ? "note-row newest" : "note-row";
    row.textContent = text;
    box.appendChild(row);
  });
  replies.appendChild(box);
}

function mainButton(label, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "main-btn";
  button.textContent = label;
  button.addEventListener("click", onClick);
  const foot = sheetFoot();
  if (foot) foot.appendChild(button);
  else replies.appendChild(button);
}

function showSearch(which) {
  if (rideId) return;
  searching = true;
  editing = which;
  placing = "";
  const screen = document.getElementById("search");
  screen.hidden = false;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion) screen.classList.add("open");
  else requestAnimationFrame(function () { screen.classList.add("open"); });
  document.getElementById("sheet").hidden = true;
  document.getElementById("search-title").textContent = script.planTitle;
  startSay.value = pickup ? pickup.name : "";
  destSay.value = destination ? destination.name : (which === "dest" ? say.value : "");
  paintEnds();
  (which === "start" ? startSay : destSay).focus();
  searchNow();
}

function hideSearch() {
  const screen = document.getElementById("search");
  if (!screen || screen.hidden) return;
  screen.classList.remove("open");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  setTimeout(function () {
    if (!screen.classList.contains("open")) screen.hidden = true;
  }, reducedMotion ? 0 : 200);
}

function closeSearch() {
  searching = false;
  hideSearch();
  document.getElementById("sheet").hidden = false;
  render();
}

function paintEnds() {
  document.getElementById("end-start").classList.toggle("on", editing === "start");
  document.getElementById("end-dest").classList.toggle("on", editing === "dest");
  document.getElementById("start-mic").hidden = editing !== "start";
  document.getElementById("dest-mic").hidden = editing !== "dest";
}

function searchNow() {
  const field = editing === "start" ? startSay : destSay;
  const token = ++searchGen;
  clearTimeout(window._search);
  window._search = setTimeout(async function () {
    const text = field.value.trim();
    if (token !== searchGen) return;
    if (!text) { results = []; paintResults(); return; }
    try {
      const body = await api("/api/places/search?q=" + encodeURIComponent(text));
      if (token !== searchGen) return;
      results = blendResults(text, body.places || []);
    } catch (error) {
      if (token !== searchGen) return;
      results = blendResults(text, []);
    }
    paintResults();
  }, 300);
}

function paintResults() {
  const box = document.getElementById("search-results");
  box.replaceChildren();
  if (editing === "start") {
    box.appendChild(listRow(script.useLocation, script.useLocationDetail, function () { useMyLocation(); }));
  }
  results.forEach(function (place) {
    box.appendChild(listRow(sentenceName(place), place.detail || "", function () { pickEnd(place); }));
  });
  box.appendChild(listRow(script.setOnMap, script.setOnMapDetail, function () { armMap(); }, mapIcon()));
}

function aimCopy() {
  return placing === "start" ? script.movePickup : script.moveDest;
}

function armMap() {
  placing = editing;
  centerPick = true;
  mapMoved = false;
  centerNamed = null;
  movingMap = true;
  searching = false;
  hideSearch();
  document.getElementById("sheet").hidden = false;
  setSentence(aimCopy(), "");
  const pin = document.getElementById("center-pin");
  if (pin) pin.hidden = false;
  if (window.LongMap && LongMap.aiming) LongMap.aiming(true);
  render();
}

function stopAiming() {
  centerPick = false;
  movingMap = false;
  centerNamed = null;
  const pin = document.getElementById("center-pin");
  if (pin) pin.hidden = true;
  if (window.LongMap && LongMap.aiming) LongMap.aiming(false);
}

function confirmCenter() {
  if (!centerNamed) return;
  const named = centerNamed;
  const other = placing === "start" ? destination : pickup;
  if (sameSpot(named, other)) { fact = script.samePlace; render(); return; }
  if (placing === "start") pickup = named;
  else destination = named;
  stopAiming();
  placing = "";
  if (pickup && destination) once(function () { return quoteBoth(); });
  else {
    setSentence(helloLine(), "");
    render();
  }
}

function cancelAim() {
  const which = placing || editing;
  stopAiming();
  placing = "";
  showSearch(which === "start" ? "start" : "dest");
}

async function pickEnd(place) {
  const named = {
    lat: place.lat, lng: place.lng,
    name: sentenceName(place),
    pin: place.name || sentenceName(place),
    picked: true,
  };
  if (!inBox(named)) { fact = script.outside; closeSearch(); return; }
  const other = editing === "start" ? destination : pickup;
  if (sameSpot(named, other)) {
    fact = script.samePlace;
    closeSearch();
    return;
  }
  if (editing === "start") pickup = named;
  else destination = named;
  if (pickup && destination) {
    await once(function () { return quoteBoth(); });
    return;
  }
  setSentence(helloLine(), "");
  closeSearch();
}

async function quoteBoth() {
  if (centerPick) stopAiming();
  if (sameSpot(pickup, destination)) {
    searching = false;
    placing = "";
    hideSearch();
    document.getElementById("sheet").hidden = false;
    fact = script.samePlace;
    render();
    return;
  }
  searching = false;
  placing = "";
  hideSearch();
  document.getElementById("sheet").hidden = false;
  quoting = true;
  render();
  try {
    quoteBody = await api("/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pickup: { lat: pickup.lat, lng: pickup.lng, name: pickup.name },
        destination: { lat: destination.lat, lng: destination.lng, name: destination.name },
      }),
    });
  } catch (error) {
    quoting = false;
    if ((error.message || "").indexOf("Ann Arbor") >= 0) {
      fact = script.outside;
      render();
      return;
    }
    throw error;
  }
  pickup.lat = quoteBody.pickup.lat;
  pickup.lng = quoteBody.pickup.lng;
  destination.lat = quoteBody.destination.lat;
  destination.lng = quoteBody.destination.lng;
  quoting = false;
  phase = "time";
  setSentence(fill(script.time, { minutes: Desk.duration(quoteBody.minutes) }), "");
  render();
}

function mapSpec(mode) {
  const routes = [];
  if (mode === "quote" || mode === "direct") {
    routes.push({ style: "direct", path: (quoteBody && quoteBody.path) || (ride && ride.directPath) || [] });
  }
  if (mode === "choose" || mode === "chosen") {
    let options = (ride && ride.options) || [];
    if (mode === "chosen") {
      const name = (ride && ride.chosen) || selected;
      options = options.filter(function (item) { return item.name === name; });
    }
    const ordered = options.filter(function (item) { return item.name !== selected; }).concat(options.filter(function (item) { return item.name === selected; }));
    ordered.forEach(function (item) {
      routes.push({
        style: item.via && item.via.length ? "scenic" : "direct",
        path: item.path || [],
        selected: item.name === selected || item.name === (ride && ride.chosen),
      });
    });
  }
  const driver = mode === "chosen" && ride && ride.driver && ride.driver.lat != null ? ride.driver : null;
  return {
    pickup: (ride && ride.pickupPoint) || pickup,
    destination: (ride && ride.destinationPoint) || destination,
    pickupName: mode === "where" ? (located ? script.youAreHere : startPin(pickup)) : startPin(pickup),
    destinationName: (destination && destination.pin) || shortFor((ride && ride.destination) || (destination && destination.name)),
    routes: routes,
    driver: driver,
    halo: mode === "where",
    zoom: mode === "where" ? 16 : 0,
    chip: mode === "choose" ? ((ride.options || []).length + " routes") : "",
  };
}

function drawMap(mode) {
  const spec = mapSpec(mode);
  viewChips(spec.chip, "");
  if (window.LongMap && LongMap.noteStep) LongMap.noteStep(phase + ":" + mode);
  if (googleUp() && LongMap.draw(spec)) return;
  plainDraw(spec);
}

const SVGNS = "http://www.w3.org/2000/svg";

function slicePath(path, t) {
  if (!path || path.length < 2) return path || [];
  if (t >= 1) return path.slice();
  const samples = [];
  let dist = 0;
  path.forEach(function (point, index) {
    if (index) dist += hav(path[index - 1], point);
    samples.push({ point: point, dist: dist });
  });
  const total = samples[samples.length - 1].dist || 1;
  const target = total * Math.max(0, t);
  const out = [samples[0].point];
  for (let i = 1; i < samples.length; i += 1) {
    if (samples[i].dist < target) { out.push(samples[i].point); continue; }
    const prev = samples[i - 1];
    const span = samples[i].dist - prev.dist || 1;
    const u = (target - prev.dist) / span;
    out.push({
      lat: prev.point.lat + (samples[i].point.lat - prev.point.lat) * u,
      lng: prev.point.lng + (samples[i].point.lng - prev.point.lng) * u,
    });
    break;
  }
  return out;
}

function plainFrame(spec) {
  const pts = [];
  function add(point) { if (point && point.lat != null && point.lng != null) pts.push(point); }
  add(spec.pickup);
  add(spec.destination);
  add(spec.driver);
  (spec.places || []).forEach(add);
  (spec.routes || []).forEach(function (route) { (route.path || []).forEach(add); });
  if (spec.zoom && spec.pickup) {
    const cos = Math.cos(spec.pickup.lat * Math.PI / 180) || 1;
    const half = 0.0045;
    return {
      south: spec.pickup.lat - half,
      north: spec.pickup.lat + half,
      west: spec.pickup.lng - half / cos,
      east: spec.pickup.lng + half / cos,
    };
  }
  if (!pts.length) {
    const box = config.box || { south: 42.225, north: 42.325, west: -83.8, east: -83.665 };
    return { south: box.south, north: box.north, west: box.west, east: box.east };
  }
  let south = pts[0].lat, north = pts[0].lat, west = pts[0].lng, east = pts[0].lng;
  pts.forEach(function (point) {
    south = Math.min(south, point.lat);
    north = Math.max(north, point.lat);
    west = Math.min(west, point.lng);
    east = Math.max(east, point.lng);
  });
  const padLat = Math.max((north - south) * 0.18, 0.0015);
  const padLng = Math.max((east - west) * 0.18, 0.0015);
  return { south: south - padLat, north: north + padLat, west: west - padLng, east: east + padLng };
}

function plainProjector(frame, w, h) {
  const latSpan = (frame.north - frame.south) || 0.001;
  const lngSpan = (frame.east - frame.west) || 0.001;
  const mid = (frame.north + frame.south) / 2;
  const cos = Math.cos(mid * Math.PI / 180) || 1;
  const pad = 36;
  const scale = Math.min(Math.max(10, w - pad * 2) / (lngSpan * cos), Math.max(10, h - pad * 2) / latSpan);
  const usedW = lngSpan * cos * scale;
  const usedH = latSpan * scale;
  const ox = (w - usedW) / 2;
  const oy = (h - usedH) / 2;
  return {
    xy: function (point) {
      return [ox + (point.lng - frame.west) * cos * scale, oy + (frame.north - point.lat) * scale];
    },
    ll: function (x, y) {
      return {
        lng: frame.west + (x - ox) / (cos * scale),
        lat: frame.north - (y - oy) / scale,
      };
    },
  };
}

function svgEl(name) {
  return document.createElementNS(SVGNS, name);
}

function plainPath(points) {
  return points.map(function (pair, index) {
    return (index ? "L" : "M") + pair[0].toFixed(1) + " " + pair[1].toFixed(1);
  }).join(" ");
}

function addPlainLine(svg, pairs, kind, bright) {
  if (pairs.length < 2) return;
  const d = plainPath(pairs);
  if (kind === "direct") {
    const path = svgEl("path");
    path.setAttribute("d", d);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "#12251f");
    path.setAttribute("stroke-opacity", "1");
    path.setAttribute("stroke-width", "3");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-dasharray", "7 9");
    svg.appendChild(path);
    return;
  }
  const under = svgEl("path");
  under.setAttribute("d", d);
  under.setAttribute("fill", "none");
  under.setAttribute("stroke", "#ffffff");
  under.setAttribute("stroke-opacity", bright ? "0.95" : "0.55");
  under.setAttribute("stroke-width", "9");
  under.setAttribute("stroke-linecap", "round");
  svg.appendChild(under);
  const dots = svgEl("path");
  dots.setAttribute("d", d);
  dots.setAttribute("fill", "none");
  dots.setAttribute("stroke", "#1f6f62");
  dots.setAttribute("stroke-opacity", bright ? "1" : "0.4");
  dots.setAttribute("stroke-width", "6");
  dots.setAttribute("stroke-linecap", "round");
  dots.setAttribute("stroke-dasharray", "0.1 16");
  svg.appendChild(dots);
}

function addPlainPin(svg, x, y, filled) {
  const dot = svgEl("circle");
  dot.setAttribute("cx", x.toFixed(1));
  dot.setAttribute("cy", y.toFixed(1));
  dot.setAttribute("r", filled === "place" ? "5" : "8");
  dot.setAttribute("fill", filled ? "#1f6f62" : "#ffffff");
  dot.setAttribute("stroke", filled && filled !== "place" ? "#ffffff" : "#12251f");
  dot.setAttribute("stroke-width", filled === "place" ? "0" : "3");
  svg.appendChild(dot);
}

function labelBlocks(host) {
  const origin = host.getBoundingClientRect();
  const blocks = [];
  ["speaker", "locate", "view-chip", "place-chip"].forEach(function (id) {
    const node = document.getElementById(id);
    if (!node || node.hidden) return;
    const box = node.getBoundingClientRect();
    if (!box.width || !box.height) return;
    blocks.push({
      left: box.left - origin.left,
      top: box.top - origin.top,
      right: box.right - origin.left,
      bottom: box.bottom - origin.top,
    });
  });
  return blocks;
}

function addPlainLabel(svg, x, y, text, w, h, pinR) {
  if (!text) return;
  const group = svgEl("g");
  const label = svgEl("text");
  label.textContent = text;
  label.setAttribute("font-size", "12");
  label.setAttribute("font-weight", "600");
  label.setAttribute("fill", "#12251f");
  label.setAttribute("font-family", "Avenir Next, Helvetica Neue, Arial, sans-serif");
  group.appendChild(label);
  svg.appendChild(group);
  const box = label.getBBox();
  const lw = box.width + 12;
  const lh = box.height + 6;
  const host = svg.parentNode || svg;
  const spot = window.Desk && Desk.placeLabel
    ? Desk.placeLabel(x, y, lw, lh, w, h, pinR || 8, labelBlocks(host))
    : { left: x + (pinR || 8) + 6, top: y - lh / 2 };
  const left = spot.left;
  const top = spot.top;
  const rect = svgEl("rect");
  rect.setAttribute("x", left.toFixed(1));
  rect.setAttribute("y", top.toFixed(1));
  rect.setAttribute("width", lw.toFixed(1));
  rect.setAttribute("height", lh.toFixed(1));
  rect.setAttribute("rx", "8");
  rect.setAttribute("fill", "#ffffff");
  label.setAttribute("x", (left + 6).toFixed(1));
  label.setAttribute("y", (top + box.height).toFixed(1));
  group.insertBefore(rect, label);
}

function addPlainCar(svg, x, y) {
  const group = svgEl("g");
  group.setAttribute("transform", "translate(" + x.toFixed(1) + " " + y.toFixed(1) + ")");
  const circle = svgEl("circle");
  circle.setAttribute("r", "14");
  circle.setAttribute("fill", "#ffffff");
  circle.setAttribute("stroke", "#1f6f62");
  circle.setAttribute("stroke-width", "2");
  const icon = svgEl("path");
  icon.setAttribute("d", "M-7 2l1.2-3.2A1.6 1.6 0 0 1-4.3-2.4h8.6a1.6 1.6 0 0 1 1.5 1.2L7 2v3.2h-14z");
  icon.setAttribute("fill", "#1f6f62");
  group.appendChild(circle);
  group.appendChild(icon);
  svg.appendChild(group);
}

function paintPlain(spec, partial) {
  document.getElementById("gmap").hidden = true;
  document.getElementById("pano").hidden = true;
  document.getElementById("photo").hidden = true;
  const plain = document.getElementById("plain");
  plain.hidden = false;
  const rect = plain.getBoundingClientRect();
  const w = Math.max(200, Math.round(rect.width || 390));
  const h = Math.max(200, Math.round(rect.height || 520));
  const frame = plainFrame(spec);
  const project = plainProjector(frame, w, h);
  plain.innerHTML = "";
  const svg = svgEl("svg");
  svg.setAttribute("viewBox", "0 0 " + w + " " + h);
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", "100%");
  plain.appendChild(svg);
  if (spec.halo && spec.pickup) {
    const at = project.xy(spec.pickup);
    const halo = svgEl("circle");
    halo.setAttribute("cx", at[0].toFixed(1));
    halo.setAttribute("cy", at[1].toFixed(1));
    halo.setAttribute("r", "24");
    halo.setAttribute("fill", "#1f6f62");
    halo.setAttribute("fill-opacity", "0.18");
    svg.appendChild(halo);
  }
  if (partial && partial.path && partial.path.length > 1) {
    const grown = slicePath(partial.path, partial.t).map(project.xy);
    addPlainLine(svg, grown, partial.style === "direct" ? "direct" : "scenic", true);
    const head = grown[grown.length - 1];
    if (head) addPlainCar(svg, head[0], head[1]);
  } else {
    const routes = (spec.routes || []).slice().sort(function (a, b) {
      return (a.selected ? 1 : 0) - (b.selected ? 1 : 0);
    });
    routes.forEach(function (route) {
      if (!route.path || route.path.length < 2) return;
      addPlainLine(svg, route.path.map(project.xy), route.style === "direct" ? "direct" : "scenic", !!route.selected);
    });
  }
  (spec.places || []).forEach(function (place) {
    const at = project.xy(place);
    addPlainPin(svg, at[0], at[1], "place");
    addPlainLabel(svg, at[0], at[1], place.name || "", w, h, 5);
  });
  if (spec.pickup) {
    const at = project.xy(spec.pickup);
    addPlainPin(svg, at[0], at[1], false);
    addPlainLabel(svg, at[0], at[1], spec.pickupName || "", w, h, 11);
  }
  if (spec.destination) {
    const at = project.xy(spec.destination);
    addPlainPin(svg, at[0], at[1], true);
    addPlainLabel(svg, at[0], at[1], spec.destinationName || "", w, h, 11);
  }
  if (!partial && spec.driver) {
    const at = project.xy(spec.driver);
    addPlainCar(svg, at[0], at[1]);
  }
  svg.addEventListener("click", function (event) {
    const box = svg.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const x = (event.clientX - box.left) / box.width * w;
    const y = (event.clientY - box.top) / box.height * h;
    const point = project.ll(x, y);
    onMap(point.lat, point.lng);
  });
}

function plainDraw(spec) {
  plainToken += 1;
  paintPlain(spec, null);
}

function easeTravel(t) {
  const ramp = 0.18;
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const v = 1 / (1 - ramp);
  if (t < ramp) return v * t * t / (2 * ramp);
  if (t <= 1 - ramp) return v * (ramp / 2 + (t - ramp));
  const u = t - (1 - ramp);
  return v * (1 - 1.5 * ramp) + v * (u - u * u / (2 * ramp));
}

function previewMs(path, straight) {
  let dist = 0;
  for (let i = 1; i < path.length; i += 1) dist += hav(path[i - 1], path[i]);
  const ms = Math.min(14000, Math.max(8000, (dist / 1000) * 3000));
  return straight ? Math.min(6000, ms) : ms;
}

function plainDrive(drive) {
  const token = ++plainToken;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ms = reduced ? 0 : (drive.ms || 4000);
  const spec = {
    pickup: drive.pickup,
    destination: drive.destination,
    pickupName: drive.pickupName,
    destinationName: drive.destinationName,
    places: drive.places || [],
    driver: drive.driver || null,
    routes: [{ style: drive.style || "scenic", path: drive.path || [], selected: true }],
    halo: false,
    zoom: 0,
  };
  return new Promise(function (resolve) {
    let settled = false;
    function finish(ok) {
      if (settled) return;
      settled = true;
      resolve(ok);
    }
    let clock = 0;
    let last = performance.now();
    function frame(now) {
      if (token !== plainToken) { finish(false); return; }
      if (drive.signal && drive.signal.skip) { finish("skip"); return; }
      const elapsed = Math.min(50, Math.max(0, now - last));
      clock += elapsed;
      last = now;
      const t = ms ? Math.min(1, clock / ms) : 1;
      const eased = ms ? easeTravel(t) : 1;
      paintPlain(spec, { path: drive.path || [], t: eased, style: drive.style || "scenic" });
      if (drive.onProgress) drive.onProgress(eased);
      if (t < 1) requestAnimationFrame(frame);
      else finish(true);
    }
    requestAnimationFrame(frame);
  });
}

function tripHead() {
  const trip = document.getElementById("trip");
  const show = destination && phase !== "where" && phase !== "choose" && phase !== "intro" && !placing;
  trip.hidden = !show;
  if (!show) return;
  document.getElementById("trip-name").textContent = startLabel(pickup) + " to " + (destination.name || "");
  const chosen = ride && ride.chosen ? (optionNamed(ride.chosen) || {}) : null;
  if (chosen) {
    document.getElementById("trip-meta").textContent = Desk.duration(chosen.minutes || ride.scenicMinutes) + " on " + inSentence(ride.chosen);
  } else {
    const minutes = (quoteBody && quoteBody.minutes) || (ride && ride.directMinutes) || "";
    document.getElementById("trip-meta").textContent = minutes === "" ? "" : Desk.duration(minutes) + " straight";
  }
  trip.disabled = !!rideId;
}

function paintWho(working) {
  const who = document.getElementById("who");
  const intro = phase === "intro";
  who.hidden = intro && !voiceMode;
  const name = who.querySelector(".who-name");
  if (name) name.hidden = intro;
  document.getElementById("intro-title").hidden = !intro;
  document.getElementById("sentence").hidden = intro;
  document.getElementById("work-dot").hidden = intro || !working;
  const secs = document.getElementById("secs");
  secs.hidden = intro;
  const waited = ride ? Math.max(0, Math.round(Number(ride.seconds) || 0)) : 0;
  const stepped = waited < 10 ? "" : (waited - (waited % 5)) + " seconds";
  secs.textContent = !intro && working && ride ? stepped : "";
  const node = document.getElementById("sentence");
  node.textContent = shownText(current);
  if (sentenceRise) {
    sentenceRise = false;
    node.classList.remove("rise");
    void node.offsetWidth;
    node.classList.add("rise");
  }
  node.classList.toggle("plain", phase === "choose");
  document.getElementById("fact").textContent = shownText(fact || "");
  const bar = document.getElementById("answer");
  const quietBar = ["finding", "holding", "assigned", "accepted", "started", "done", "cancelled"].indexOf(phase) >= 0;
  bar.hidden = quietBar;
  if (phase === "where" && !placing) say.placeholder = script.placeholderWhere;
  else if (phase === "choose") say.placeholder = script.placeholderRoute;
  else say.placeholder = script.placeholderSay;
  considerSpeech(current);
}

function render() {
  replies.replaceChildren();
  const foot = sheetFoot();
  if (foot) foot.replaceChildren();
  document.getElementById("progress").hidden = phase !== "intro";
  if (phase !== "intro") {
    document.getElementById("minimap").hidden = true;
    document.getElementById("photo").hidden = true;
  }
  tripHead();
  const working = quoting || phase === "looking" || phase === "finding";
  paintWho(working);
  let mode = destination ? "quote" : "where";
  if (quoting) {
    mode = destination ? "quote" : "where";
  } else if (centerPick) {
    mode = placing === "dest" && destination ? "quote" : (destination ? "quote" : "where");
    if (mapMoved && centerNamed && !movingMap) {
      mainButton(placing === "start" ? script.setPickup : script.setDest, confirmCenter);
    }
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "text-btn";
    cancel.textContent = script.cancel;
    cancel.addEventListener("click", cancelAim);
    replies.appendChild(cancel);
  } else if (placing) {
    mode = destination ? "quote" : "where";
  } else if (phase === "where") {
    mode = "where";
    const row = document.createElement("div");
    row.className = "from-row";
    row.innerHTML = "<i></i><span>From </span><b></b>";
    row.querySelector("b").textContent = startLabel(pickup);
    const change = document.createElement("button");
    change.type = "button";
    change.textContent = script.change;
    change.addEventListener("click", function () { showSearch("start"); });
    row.appendChild(change);
    replies.appendChild(row);
    suggestions().forEach(function (place) {
      replies.appendChild(listRow(listName(place), place.detail || "", function () {
        destination = { lat: place.lat, lng: place.lng, name: sentenceName(place), pin: place.name, picked: true };
        once(function () { return quoteBoth(); });
      }));
    });
  } else if (phase === "time") {
    mode = "quote";
    chips(script.timeChips, function (label) { answerTime(label, false); });
  } else if (phase === "mood") {
    mode = "quote";
    chips(script.moodChips, function (label) { answerMood(label, false); });
  } else if (phase === "looking" || phase === "finding") {
    mode = phase === "finding" ? "chosen" : "quote";
    if (current !== script.another) {
      notes((ride && ride.notes) || []);
      const refused = ride && ride.error === "The office is sorting out your ride.";
      if (!retryAction && ride && ride.canRetry && (ride.timedOut || refused || (ride.seconds || 0) >= 120)) {
        chips([script.tryAgain], function () { once(function () { return retryRide(); }); });
      }
    }
  } else if (phase === "ask") {
    mode = "quote";
    chips((ride && ride.replies) || [], function (label) { once(function () { return sendReply(label); }); });
  } else if (phase === "choose") {
    mode = "choose";
    chooser();
  } else if (phase === "assigned" || phase === "accepted" || phase === "started" || phase === "done" || phase === "holding") {
    mode = "chosen";
    if (phase !== "holding" && phase !== "done") driverCard();
    if (phase === "done") {
      mainButton(script.newRide, function () { fresh(); });
    }
  }
  if (retryAction) {
    chips([script.tryAgain], function () {
      const again = retryAction;
      retryAction = null;
      once(again);
    });
  }
  if (["looking", "ask", "choose", "finding", "holding", "assigned", "accepted"].indexOf(phase) >= 0 && rideId) cancelControl();
  resetControl();
  remember();
  sizeSheet();
  if (phase !== "intro") drawMap(mode);
  settleRouteRows();
  settleChoose();
}

function chooser() {
  const card = document.createElement("div");
  card.className = "route-card";
  const options = (ride.options || []).slice().sort(function (a, b) {
    if (a.name === ride.recommend) return -1;
    if (b.name === ride.recommend) return 1;
    return 0;
  });
  options.forEach(function (item) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "route-row" + (item.name === selected ? " on" : "");
    row.setAttribute("aria-pressed", item.name === selected ? "true" : "false");
    const scenic = item.via && item.via.length;
    const mins = Math.max(0, Math.round(Number(item.minutes) || 0));
    const extra = Math.max(0, Math.round(Number(item.extraMinutes) || 0));
    const minutes = !scenic ? mins + " min" : (extra ? mins + " min, " + extra + " more" : mins + " min, no extra");
    row.innerHTML = '<span class="sample"></span><span class="route-copy"><span class="route-name"><b></b></span><small><span class="mins"></span></small></span><b class="price"></b>';
    const shots = holidayShots(item);
    if (shots) {
      const thumb = document.createElement("img");
      thumb.className = "route-thumb";
      thumb.alt = "";
      thumb.src = shots[0];
      row.querySelector(".sample").replaceWith(thumb);
    } else row.querySelector(".sample").classList.add(scenic ? "dots" : "dash");
    row.querySelector(".route-name b").textContent = item.name;
    row.querySelector(".mins").textContent = minutes;
    row.querySelector(".price").textContent = "$" + item.price;
    const onlyDirect = options.every(function (option) { return !option.via || !option.via.length; });
    if (item.name === ride.recommend && !onlyDirect) {
      const pill = document.createElement("span");
      pill.className = "suggest";
      pill.textContent = script.suggests;
      row.querySelector(".route-name").appendChild(pill);
    }
    row.addEventListener("click", function () {
      if (item.name === selected) return;
      selected = item.name;
      if (item.path) drawMini(item.path, 1);
      render();
    });
    card.appendChild(row);
  });
  replies.appendChild(card);
  const shown = options.find(function (option) { return option.name === selected; });
  if (shown && shown.path) drawMini(shown.path, 1);
  if (selected) chooseActions();
}

function chooseActions() {
  const row = document.createElement("div");
  row.className = "choose-row";
  const watch = document.createElement("button");
  watch.type = "button";
  watch.className = "watch-btn";
  watch.innerHTML = '<svg viewBox="0 0 10 12" aria-hidden="true"><path d="M1.2 0.8 9 6 1.2 11.2Z" fill="currentColor"/></svg><span></span>';
  watch.querySelector("span").textContent = script.watch;
  watch.addEventListener("click", function () { replay(selected); });
  const choose = document.createElement("button");
  choose.type = "button";
  choose.className = "main-btn";
  choose.textContent = fill(script.choose, { name: inSentence(selected) });
  choose.disabled = booking;
  choose.classList.toggle("is-loading", booking);
  choose.addEventListener("click", function () { once(function () { return book(selected); }); });
  row.append(watch, choose);
  const foot = sheetFoot();
  if (foot) foot.appendChild(row);
  else replies.appendChild(row);
}

function settleChoose() {
  const button = document.querySelector(".choose-row .main-btn");
  if (!button || !selected) return;
  button.textContent = fill(script.choose, { name: inSentence(selected) });
  if (button.clientWidth > 0 && button.scrollWidth > button.clientWidth + 1) button.textContent = script.chooseThis;
}

function settleRouteRows() {
  document.querySelectorAll(".route-row").forEach(function (row) {
    const nameLine = row.querySelector(".route-name");
    const title = nameLine && nameLine.querySelector("b");
    const pill = row.querySelector(".suggest");
    const minutes = row.querySelector(".mins");
    if (!nameLine || !title || !pill || !minutes || nameLine.clientWidth < 20) return;
    if (pill.parentNode !== nameLine) nameLine.appendChild(pill);
    title.style.flex = "none";
    title.style.overflow = "visible";
    const titleW = title.scrollWidth;
    const pillW = pill.offsetWidth;
    const room = nameLine.clientWidth;
    title.style.flex = "";
    title.style.overflow = "";
    if (titleW + 8 + pillW > room + 1) minutes.parentNode.insertBefore(pill, minutes);
  });
}

function carLine(driver) {
  let car = String((driver && driver.car) || "").replace(/^a /i, "");
  if (car) car = car.charAt(0).toUpperCase() + car.slice(1);
  const style = { Silence: script.driveSilence, "A little": script.driveLittle, "Talk to me": script.driveTalk }[driver && driver.talk] || "";
  return [car, style].filter(Boolean).join(", ");
}

function driverCard() {
  const driver = ride.driver || { name: ride.driverName || "" };
  const card = document.createElement("div");
  card.className = "driver-card";
  card.innerHTML = '<span class="avatar"></span><span class="driver-copy"><b></b><span></span></span><span class="when"><b></b><span>pickup</span></span>';
  card.querySelector(".avatar").textContent = (driver.name || "?").slice(0, 1);
  card.querySelector("b").textContent = driver.name || "";
  card.querySelector(".driver-copy span").textContent = carLine(driver);
  card.querySelector(".when b").textContent = ride.pickupTime || "";
  replies.appendChild(card);
  const meta = document.createElement("p");
  meta.className = "ride-meta";
  const chosen = optionNamed(ride.chosen) || {};
  meta.textContent = (ride.chosen || "") + ", " + Desk.duration(chosen.minutes || ride.scenicMinutes || 0) + ", $" + (ride.price || "");
  replies.appendChild(meta);
  const steps = document.createElement("ol");
  steps.className = "steps";
  (script.steps || []).forEach(function (label, index) {
    const item = document.createElement("li");
    item.textContent = label;
    const now = { assigned: 2, accepted: 3, started: 3, done: 4 }[phase];
    if (index <= now) item.className = index === now ? "now" : "done";
    steps.appendChild(item);
  });
  replies.appendChild(steps);
}

function answerTime(label, typed) {
  quoteBody.saidTime = typed ? label : "";
  quoteBody.spareMinutes = typed ? null : (label === "None" ? 0 : parseInt(label, 10));
  setSentence(script.mood, "");
  phase = "mood";
  say.value = "";
  render();
}

function empathyLine(feeling) {
  const key = String(feeling || "").trim().toLowerCase();
  const lines = {
    tired: script.empathyTired,
    calm: script.empathyCalm,
    glad: script.empathyGlad,
    restless: script.empathyRestless,
    quiet: script.empathyQuiet,
  };
  return lines[key] || script.empathyElse || "I hear you. I'll shape the ride around that.";
}

function whenSpoken(line) {
  return new Promise(function (resolve) {
    const started = Date.now();
    let heard = false;
    function tick() {
      const active = speaking || !!currentPlayback || liveUtter === line || speechBusy;
      if (active) heard = true;
      const elapsed = Date.now() - started;
      if (heard && !active) resolve();
      else if (!voiceOn && elapsed > 700) resolve();
      else if (!heard && elapsed > 1500) resolve();
      else if (elapsed > 5000) resolve();
      else setTimeout(tick, 120);
    }
    setTimeout(tick, 200);
  });
}

function answerMood(label, typed) {
  if (quoteBody.mood || quoteBody.saidMood) return;
  quoteBody.mood = typed ? "" : label;
  quoteBody.saidMood = typed ? label : "";
  quoteBody.talk = "Silence";
  quoteBody.saidTalk = "";
  const line = empathyLine(label);
  setSentence(line, "");
  phase = "looking";
  say.value = "";
  render();
  whenSpoken(line).then(function () {
    if (rideId) return;
    setSentence(script.looking, "");
    fact = "";
    phase = "looking";
    once(function () { return bookRide(); });
  });
}

async function bookRide() {
  const said = {};
  if (quoteBody.saidTime) said.time = quoteBody.saidTime;
  if (quoteBody.saidMood) said.mood = quoteBody.saidMood;
  if (quoteBody.saidTalk) said.talk = quoteBody.saidTalk;
  const answers = { note: "", spareMinutes: quoteBody.spareMinutes == null ? 0 : quoteBody.spareMinutes };
  if (quoteBody.mood) answers.mood = quoteBody.mood;
  if (quoteBody.talk) answers.talk = quoteBody.talk;
  const body = await api("/api/rides", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      pickup: { lat: pickup.lat, lng: pickup.lng, name: pickup.name },
      destination: { lat: destination.lat, lng: destination.lng, name: destination.name },
      answers: answers,
      said: said,
      riderKey: riderKey(),
    }),
  });
  ride = body;
  rideId = body.id;
  address();
  render();
  followRide = true;
  const id = rideId;
  try {
    while (pollOn && rideId === id) {
      if (!pollBusy) await poll();
      if (ride && ride.id === id && ride.status !== "planning" && ride.status !== "asking") break;
      await pause(1000);
    }
  } finally {
    followRide = false;
  }
}

async function sendReply(text) {
  setSentence(script.looking, "");
  phase = "looking";
  startedIntro = false;
  say.value = "";
  await api("/api/rides/" + rideId + "/reply", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: text }),
  });
  render();
}

function cancelControl() {
  if (cancelAsk) {
    const ask = document.createElement("p");
    ask.className = "t15";
    ask.textContent = script.cancelAsk;
    replies.appendChild(ask);
    const yes = document.createElement("button");
    yes.type = "button";
    yes.className = "text-btn";
    yes.textContent = script.yesCancel;
    yes.addEventListener("click", function () { once(function () { return doCancel(); }); });
    const keep = document.createElement("button");
    keep.type = "button";
    keep.className = "text-btn";
    keep.textContent = script.keepRide;
    keep.addEventListener("click", function () { cancelAsk = false; render(); });
    replies.append(yes, keep);
    return;
  }
  const button = document.createElement("button");
  button.type = "button";
  button.className = "cancel-ride";
  button.textContent = script.cancelRide;
  button.addEventListener("click", function () { cancelAsk = true; render(); });
  const foot = sheetFoot();
  if (foot) foot.appendChild(button);
  else replies.appendChild(button);
}

async function doCancel() {
  if (!rideId) return;
  await api("/api/rides/" + rideId + "/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  pollOn = false;
  rideId = "";
  ride = null;
  phase = "where";
  cancelAsk = false;
  address();
  current = helloLine();
  render();
}

async function retryRide() {
  await api("/api/rides/" + rideId + "/retry", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
}

async function book(name) {
  if (booking) return;
  booking = true;
  const live = document.querySelector(".choose-row .main-btn");
  if (live) { live.disabled = true; live.classList.add("is-loading"); }
  introToken += 1;
  try {
  if (window.LongMap && LongMap.fadeOut) await LongMap.fadeOut(300);
  else if (window.LongMap) LongMap.stopTurn();
  await api("/api/rides/" + rideId + "/choose", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: name }),
  });
  setSentence(script.booked, "");
  phase = "finding";
  viewChips("", "");
  } finally {
    booking = false;
  }
  render();
}

function fresh() {
  introToken += 1;
  haltSpeech();
  followRide = false;
  pollOn = true;
  cancelAsk = false;
  searching = false;
  placing = "";
  centerPick = false;
  rideId = "";
  ride = null;
  destination = null;
  quoteBody = null;
  pickup = null;
  phase = "where";
  current = "";
  announced = "";
  pendingSpeak = "";
  fact = "";
  results = [];
  selected = "";
  startedIntro = false;
  drove = false;
  approachFor = "";
  try { localStorage.removeItem("longway-ride"); } catch (error) { /* the next load starts clean */ }
  hideTour();
  const screen = document.getElementById("search");
  if (screen) { screen.classList.remove("open"); screen.hidden = true; }
  const sheet = document.getElementById("sheet");
  if (sheet) sheet.hidden = false;
  address();
  pickup = { lat: 42.27274, lng: -83.73754, name: "Ross School of Business", pin: "Ross" };
  current = helloLine();
  render();
  locate().then(function () {
    current = helloLine();
    render();
  });
}

let resetting = false;
async function resetDemo() {
  if (resetting) return;
  resetting = true;
  const id = rideId;
  introToken += 1;
  haltSpeech();
  followRide = false;
  pollOn = false;
  rideId = "";
  ride = null;
  try { localStorage.removeItem("longway-ride"); } catch (error) { /* a new visit */ }
  try { if (id) sessionStorage.removeItem("longway-step-" + id); } catch (error) { /* a new ride */ }
  try { sessionStorage.setItem("longway-fresh", "1"); } catch (error) { /* the next load still drops the ride */ }
  try {
    await api("/api/demo/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  } catch (error) { /* the screen still starts over */ }
  if (window.LongWayPhone && window.LongWayPhone.resetCrew) window.LongWayPhone.resetCrew();
  const url = new URL(location.href);
  url.searchParams.delete("ride");
  location.replace(url.pathname + url.search);
}

function resetControl() {
  if (!document.body.classList.contains("phone-app")) return;
  if (document.getElementById("demo-reset")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.id = "demo-reset";
  button.className = "demo-reset";
  button.textContent = (script && script.reset) || "Reset";
  button.addEventListener("click", function (event) {
    event.preventDefault();
    event.stopPropagation();
    resetDemo();
  });
  document.body.appendChild(button);
}

let introSignal = null;

function hold(ms) {
  return new Promise(function (resolve) {
    const started = performance.now();
    function tick() {
      if (introSignal && introSignal.skip) { resolve("skip"); return; }
      if (performance.now() - started >= ms) { resolve(); return; }
      setTimeout(tick, 40);
    }
    tick();
  });
}

function introSheet(option, countLabel, again) {
  phase = "intro";
  const foot = sheetFoot();
  if (foot) foot.replaceChildren();
  tripHead();
  const who = document.getElementById("who");
  const name = who.querySelector(".who-name");
  if (name) name.hidden = true;
  who.hidden = !voiceMode;
  document.getElementById("route-name").textContent = option.name || "";
  document.getElementById("route-price").textContent = option.price != null ? "$" + option.price : "";
  const scenic = option.via && option.via.length;
  fact = scenic
    ? (option.extraMinutes
      ? fill(script.moreFact, { minutes: Desk.duration(option.minutes), extra: Desk.extraTime(option.extraMinutes) })
      : Desk.duration(option.minutes) + ", " + Desk.extraTime(0))
    : "";
  current = option.pitch || option.name || "";
  document.getElementById("intro-title").hidden = false;
  document.getElementById("sentence").hidden = true;
  document.getElementById("fact").textContent = shownText(fact || "");
  const pitch = document.createElement("p");
  pitch.className = "pitch";
  pitch.textContent = shownText(current);
  replies.replaceChildren(pitch);
  const labels = again ? [script.take, script.backRoutes] : [script.take, script.next, script.seeAll];
  chips(labels, function (label) {
    if (label === script.take) once(function () { return book(option.name); });
    else if (label === script.seeAll || label === script.backRoutes) { introToken += 1; finishIntro(); }
    else if (skipIntro) skipIntro();
  });
  viewChips(countLabel, "");
  sizeSheet();
  considerSpeech(current);
}

function pointAlong(path, fraction) {
  const sliced = slicePath(path, Math.max(0, Math.min(1, fraction || 0)));
  return sliced.length ? sliced[sliced.length - 1] : null;
}

let miniKey = "";
function drawMini(path, at) {
  const svg = document.getElementById("minimap");
  const pts = path || [];
  if (pts.length < 2) { svg.hidden = true; return; }
  svg.removeAttribute("hidden");
  svg.style.display = "block";
  svg.style.width = "88px";
  svg.style.height = "88px";
  svg.style.zIndex = "7";
  const fraction = typeof at === "number" ? Math.max(0, Math.min(1, at > 1 ? 1 : at)) : 0;
  let minLat = pts[0].lat, maxLat = pts[0].lat, minLng = pts[0].lng, maxLng = pts[0].lng;
  pts.forEach(function (point) {
    minLat = Math.min(minLat, point.lat); maxLat = Math.max(maxLat, point.lat);
    minLng = Math.min(minLng, point.lng); maxLng = Math.max(maxLng, point.lng);
  });
  const dx = maxLng - minLng || 0.001;
  const dy = maxLat - minLat || 0.001;
  function xy(point) {
    return [(point.lng - minLng) / dx * 64 + 12, (maxLat - point.lat) / dy * 64 + 12];
  }
  const key = pts.length + ":" + pts[0].lat.toFixed(5) + ":" + pts[0].lng.toFixed(5) + ":" + pts[pts.length - 1].lat.toFixed(5) + ":" + pts[pts.length - 1].lng.toFixed(5) + ":" + pts[Math.floor(pts.length / 2)].lat.toFixed(4);
  if (miniKey !== key || !svg.querySelector("circle")) {
    miniKey = key;
    const d = pts.map(function (point, index) {
      const pair = xy(point);
      return (index ? "L" : "M") + pair[0].toFixed(1) + " " + pair[1].toFixed(1);
    }).join(" ");
    svg.innerHTML = '<path d="' + d + '" fill="none" stroke="#1f6f62" stroke-width="3" stroke-linecap="round"/><circle r="4" fill="#1f6f62"/>';
  }
  const pos = pointAlong(pts, fraction) || pts[0];
  const dot = xy(pos);
  const circle = svg.querySelector("circle");
  if (!circle) return;
  circle.setAttribute("cx", dot[0].toFixed(1));
  circle.setAttribute("cy", dot[1].toFixed(1));
}

async function showPhoto(place) {
  const img = document.getElementById("photo");
  document.getElementById("pano").hidden = true;
  document.getElementById("gmap").hidden = true;
  if (place && place.photo) {
    img.hidden = false;
    img.src = place.photo;
    img.alt = place.name || "";
    img.classList.toggle("drift", !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    viewChips(document.getElementById("view-chip").textContent, place.name);
    return true;
  }
  img.hidden = true;
  return false;
}

async function playIntro(onlyName) {
  const token = ++introToken;
  startedIntro = true;
  phase = "intro";
  introSignal = { skip: false };
  skipIntro = function () { if (introSignal) introSignal.skip = true; };
  if (window.LongMap && LongMap.road) LongMap.road();
  if (!onlyName && ride.remembered) {
    phase = "looking";
    setSentence(ride.remembered, "");
    render();
    const held = await hold(3000);
    if (token !== introToken) return;
    if (held === "skip") introSignal.skip = false;
    phase = "intro";
  }
  const list = onlyName ? [optionNamed(onlyName)].filter(Boolean) : scenicOptions();
  const count = scenicOptions().length + (directOption() ? 1 : 0);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (let index = 0; index < list.length; index += 1) {
    if (token !== introToken) return;
    if (introSignal && introSignal.skip) introSignal.skip = false;
    const option = list[index];
    const places = (option.via || []).map(spot).filter(Boolean);
    introSheet(option, fill(script.routeCount, { index: index + 1, count: count }), !!onlyName);
    const outcome = await playRoutePicture(option, places, token, reduced, false);
    if (outcome === "routes" || token !== introToken) return;
    if (outcome === "skip") continue;
    await waitPitch(option.pitch || "", token);
    if (token !== introToken) return;
  }
  if (token !== introToken) return;
  if (!onlyName) {
    const straight = directOption();
    const minutes = straight ? straight.minutes : (ride.directMinutes || "");
    const alone = scenicOptions().length === 0;
    const line = alone
      ? (script.directOnly || "I can only offer the direct drive right now.")
      : fill(script.straight, { minutes: Desk.duration(minutes) });
    phase = "intro";
    setSentence(line, "");
    document.getElementById("route-name").textContent = straight ? straight.name : "";
    document.getElementById("route-price").textContent = "";
    document.getElementById("intro-title").hidden = false;
    document.getElementById("sentence").hidden = true;
    document.getElementById("fact").textContent = "";
    replies.replaceChildren();
    const pitch = document.createElement("p");
    pitch.className = "pitch";
    pitch.textContent = shownText(line);
    replies.appendChild(pitch);
    const labels = alone ? [script.take, script.seeAll] : [script.take, script.next, script.seeAll];
    chips(labels, function (label) {
      if (label === script.take) once(function () { return book(straight ? straight.name : ""); });
      else if (label === script.seeAll) { introToken += 1; finishIntro(300); }
      else if (skipIntro) skipIntro();
    });
    tripHead();
    viewChips("", "");
    sizeSheet();
    considerSpeech(line);
    if (introSignal && introSignal.skip) introSignal.skip = false;
    const outcome = await playRoutePicture(straight || { path: [], via: [] }, [], token, reduced, true);
    if (token !== introToken) return;
    if (outcome !== "skip") await waitPitch(current, token);
  }
  if (token !== introToken) return;
  finishIntro();
}

function routeSpec(option, places, straight) {
  return {
    path: (option && option.path) || [],
    places: places || [],
    straight: straight || !(places && places.length),
    pickup: ride.pickupPoint,
    destination: ride.destinationPoint,
    pickupName: shortFor(ride.pickupName),
    destinationName: shortFor(ride.destination),
    intro: true,
    signal: introSignal,
  };
}

function paintProgress(path, fraction) {
  const bar = document.getElementById("progress");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (bar && reducedMotion) {
    bar.hidden = false;
    bar.style.transition = "none";
    bar.style.width = (Math.max(0, Math.min(1, fraction || 0)) * 100) + "%";
  }
  drawMini(path, fraction || 0);
}

function runProgress(ms) {
  const bar = document.getElementById("progress");
  if (!bar) return;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  bar.hidden = false;
  if (reducedMotion) return;
  bar.style.transition = "none";
  bar.style.width = "0%";
  void bar.offsetWidth;
  bar.style.transition = "width " + Math.max(400, ms) + "ms linear";
  bar.style.width = "100%";
}

async function showRouteStill(spec) {
  const styled = {
    pickup: spec.pickup,
    destination: spec.destination,
    pickupName: spec.pickupName,
    destinationName: spec.destinationName,
    places: spec.places || [],
    routes: [{ path: spec.path, style: spec.straight ? "direct" : "scenic", selected: true }],
    halo: false,
    zoom: 0,
  };
  if (!(googleUp() && LongMap.draw(styled))) plainDraw(styled);
  paintProgress(spec.path, 1);
}

async function playRoutePicture(option, places, token, reduced, straight) {
  const spec = routeSpec(option, places, straight);
  const path = spec.path;
  drawMini(path, 0);
  document.getElementById("progress").hidden = false;
  runProgress(previewMs(path, spec.straight) + (spec.straight ? 0 : 8000));
  hideTour();
  const stops = (!spec.straight ? places : []).map(function (place) {
    return { place: place, along: metersAlong(path, place), said: false };
  }).sort(function (a, b) { return a.along - b.along; });
  if (path.length < 2) {
    await showRouteStill(spec);
    await hold(reduced ? 3000 : 800);
    return introSignal && introSignal.skip ? "skip" : true;
  }
  if (reduced) {
    await showRouteStill(spec);
    if (stops.length) showTour(option, stops[0].place);
    const held = await hold(3000);
    hideTour();
    return held === "skip" ? "skip" : true;
  }
  const started = performance.now();
  const flightShare = spec.straight ? 1 : 0.62;
  let walked = 0;
  for (let i = 1; i < path.length; i += 1) walked += hav(path[i - 1], path[i]);
  function onFlight(fraction) {
    if (token !== introToken) return;
    paintProgress(path, fraction * flightShare);
    const here = Math.max(0, fraction) * walked;
    const glideMs = 20000;
    const lead = walked * (3000 / glideMs);
    stops.forEach(function (stop) {
      if (stop.said || here + lead < stop.along) return;
      stop.said = true;
      showTour(option, stop.place);
    });
  }
  let played = false;
  const forceFlight = params.get("flight");
  if (forceFlight !== "2d" && googleUp() && LongMap.flyRoute && (forceFlight === "3d" || !LongMap.preferFlat())) {
    played = await LongMap.flyRoute(Object.assign({ onProgress: onFlight }, spec));
  }
  if (token !== introToken) return false;
  if (played === "skip") return "skip";
  if (!played) {
    const ms = previewMs(path, spec.straight);
    if (googleUp()) {
      played = await LongMap.driveRoute(Object.assign({ onProgress: onFlight, ms: ms }, spec));
    } else {
      played = await plainDrive(Object.assign({
        style: spec.straight ? "direct" : "scenic",
        ms: ms,
        onProgress: onFlight,
        signal: introSignal,
      }, spec));
    }
  }
  if (token !== introToken) return false;
  if (played === "skip") return "skip";
  if (!spec.straight && holidayShots(option)) {
    const end = await playHolidayEnd(option);
    if (token !== introToken) return false;
    if (end === "routes") {
      finishIntro(0);
      return "routes";
    }
  } else if (!spec.straight && places.length && googleUp() && LongMap.glideStreet) {
    hidePassPhoto();
    showStreetTitle(option, places[0]);
    const street = await LongMap.glideStreet(Object.assign({
      hold: true,
      budgetMs: 8000,
      onView: function (place) { showStreetTitle(option, place); },
    }, spec));
    if (token !== introToken) return false;
    if (street === "skip") return "skip";
    if (street === "hold") {
      const back = await streetBack();
      hideTour();
      if (window.LongMap && LongMap.fadeOut) await LongMap.fadeOut(300);
      if (back === "routes") {
        finishIntro(0);
        return "routes";
      }
    }
  }
  paintProgress(path, 1);
  return true;
}

function finishIntro(ms) {
  const fadeMs = ms == null ? 500 : ms;
  phase = "choose";
  selected = selected || ride.recommend || (directOption() && directOption().name) || "";
  setSentence(ride.reason || ride.riderLine || "", checkedLine(ride.checked));
  const done = function () {
    document.getElementById("progress").hidden = true;
    hideTour();
    miniKey = "";
    if (mapsOn && LongMap.road) LongMap.road();
    render();
  };
  if (fadeMs && window.LongMap && LongMap.fadeOut) LongMap.fadeOut(fadeMs).then(done);
  else {
    if (window.LongMap) LongMap.stopTurn();
    done();
  }
}

function replay(name) {
  playIntro(name);
}

let pollBusy = false;
let pollFails = 0;
let pollOn = true;
let followRide = false;
let cancelAsk = false;
let autoRetried = false;
function pause(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}
async function poll() {
  if (!pollOn || pollBusy) return;
  if (!followRide && window.LongWayPhone && !window.LongWayPhone.allows("rider")) return;
  if (!rideId) return;
  pollBusy = true;
  const id = rideId;
  try {
    let next;
    try {
      next = await api("/api/rides/" + id);
    } catch (error) {
      pollFails += 1;
      if (pollFails >= 2 && current !== script.failed) {
        current = script.offline;
        fact = "";
        const node = document.getElementById("sentence");
        if (node) node.textContent = current;
      }
      return;
    }
    if (id !== rideId || !next) return;
    ride = next;
    if (ride.status === "choosing" && phase === "choose") drawMap("choose");
    if (pollFails || current === script.offline) {
      const wasOffline = current === script.offline;
      pollFails = 0;
      if (wasOffline) {
        phaseFromRide();
        render();
        return;
      }
    }
  const status = ride.status;
  if (status === "asking" && phase !== "ask") {
    current = ride.question || "";
    fact = "";
    phase = "ask";
    render();
  } else if (status === "choosing" && !startedIntro && phase !== "choose" && phase !== "intro") {
    warmVoice([ride.reason, ride.riderLine].concat((ride.options || []).map(function (item) { return item.pitch; })));
    playIntro(false);
  } else if ((status === "boarded" || status === "dispatching") && phase !== "finding" && phase !== "intro" && phase !== "choose") {
    phase = "finding";
    if (current !== script.booked) setSentence(script.booked, "");
    render();
  } else if (status === "holding") {
    phase = "holding";
    current = ride.riderLine || script.booked;
    fact = script.holdingFact;
    render();
  } else if (status === "assigned" && phase !== "assigned") {
    phase = "assigned";
    current = ride.riderLine || "";
    fact = "";
    render();
  } else if (status === "accepted" && phase !== "accepted") {
    phase = "accepted";
    current = fill(script.accepted, { driver: ride.driverName });
    render();
  } else if (status === "started") {
    if (phase !== "started") {
      phase = "started";
      current = goingLine(ride.chosen);
      render();
    }
    const chosen = optionNamed(ride.chosen);
    if (!drove && chosen && chosen.path && chosen.path.length > 1) {
      drove = true;
      const lineSpec = {
        path: chosen.path,
        pickup: ride.pickupPoint,
        destination: ride.destinationPoint,
        pickupName: shortFor(ride.pickupName),
        destinationName: shortFor(ride.destination),
        hybrid: false,
        ms: 40000,
      };
      if (googleUp()) {
        LongMap.driveRoute(lineSpec).then(function (ok) {
          if (!ok) plainDrive(Object.assign({ style: chosen.via && chosen.via.length ? "scenic" : "direct" }, lineSpec));
        });
      } else {
        plainDrive(Object.assign({ style: chosen.via && chosen.via.length ? "scenic" : "direct" }, lineSpec));
      }
    }
  } else if (status === "completed" && phase !== "done") {
    phase = "done";
    const chosen = optionNamed(ride.chosen) || {};
    setSentence(fill(script.arrived, { price: ride.price }), fill(script.arrivedFact, { route: ride.chosen || "", minutes: Desk.duration(chosen.minutes || ride.scenicMinutes || 0) }));
    render();
  } else if (phase === "looking" || phase === "finding") {
    const late = status === "planning" || status === "asking" ? 120 : 90;
    const limit = status === "planning" || status === "asking" ? 60 : 45;
    const refused = ride.error === "The office is sorting out your ride.";
    if (refused) {
      if (!autoRetried) {
        autoRetried = true;
        current = script.another;
        fact = "";
        once(function () { return retryRide(); });
      } else {
        current = script.directOnly;
        fact = "";
      }
    } else if ((ride.seconds || 0) >= late) {
      current = script.silent;
      fact = "";
    } else if ((ride.seconds || 0) >= limit) fact = script.slow;
    render();
  }
    if (status === "completed" || status === "cancelled") pollOn = false;
    if (window.LongWayPhone && ride) window.LongWayPhone.note(ride);
    syncApproach();
  } finally {
    pollBusy = false;
  }
}

function syncApproach() {
  if (!ride || !ride.driver || ride.driver.lat == null) return;
  if (phase !== "assigned" && phase !== "accepted") return;
  const key = ride.id + ":" + (ride.driver.name || "");
  if (approachFor === key) return;
  approachFor = key;
  const path = ride.approachPath;
  if (googleUp() && path && path.length > 1 && LongMap.approach) LongMap.approach(path, 30000);
}

async function nameCenter() {
  if (!centerPick || !window.LongMap || !LongMap.center) return;
  const point = LongMap.center();
  if (!point) return;
  movingMap = false;
  if (!inBox(point)) { fact = script.outside; centerNamed = null; render(); return; }
  const near = await api("/api/places/near?lat=" + point.lat + "&lng=" + point.lng).catch(function () { return {}; });
  if (!centerPick) return;
  const heard = heardPlace(near);
  centerNamed = { lat: point.lat, lng: point.lng, name: heard.name, pin: heard.pin, picked: true };
  setSentence(heard.name, "");
  render();
}

function bindSheet() {
  const sheet = document.getElementById("sheet");
  const grab = sheet && sheet.querySelector(".grabber");
  if (!sheet || !grab || grab.dataset.bound) return;
  grab.dataset.bound = "1";
  let startY = 0;
  let startH = 0;
  let lastY = 0;
  let lastT = 0;
  let vel = 0;
  let moved = false;
  let pointer = null;
  let fromGrab = false;
  function inTop(event) {
    const top = sheet.getBoundingClientRect().top;
    return event.clientY - top <= 56;
  }
  function down(event) {
    if (event.button != null && event.button !== 0) return;
    fromGrab = event.target === grab || (grab.contains && grab.contains(event.target));
    if (!fromGrab && !inTop(event)) return;
    if (event.cancelable) event.preventDefault();
    pointer = event.pointerId;
    startY = lastY = event.clientY;
    startH = sheet.getBoundingClientRect().height;
    lastT = performance.now();
    vel = 0;
    moved = false;
    sheetDrag = true;
    sheet.style.transition = "none";
    if (sheet.setPointerCapture) sheet.setPointerCapture(pointer);
  }
  function move(event) {
    if (pointer == null || event.pointerId !== pointer) return;
    if (Math.abs(event.clientY - startY) > 4) moved = true;
    const now = performance.now();
    const delta = lastY - event.clientY;
    vel = delta / Math.max(1, now - lastT);
    lastY = event.clientY;
    lastT = now;
    const current = sheet.getBoundingClientRect().height;
    const next = Math.max(132, Math.min(440, current + delta));
    sheet.style.height = next + "px";
  }
  function up(event) {
    if (pointer == null || event.pointerId !== pointer) return;
    pointer = null;
    sheetDrag = false;
    if (!moved && fromGrab) { sheetLow = !sheetLow; sizeSheet(); return; }
    if (!moved) { sizeSheet(); return; }
    const height = sheet.getBoundingClientRect().height;
    const open = Math.min(440, (document.getElementById("sheet-body").scrollHeight || 0) + 160);
    if (vel > 0.4) sheetLow = false;
    else if (vel < -0.4) sheetLow = true;
    else sheetLow = Math.abs(height - 132) <= Math.abs(height - open);
    sizeSheet();
  }
  sheet.addEventListener("pointerdown", down);
  sheet.addEventListener("pointermove", move);
  sheet.addEventListener("pointerup", up);
  sheet.addEventListener("pointercancel", up);
}

function onSend(event) {
  event.preventDefault();
  const text = say.value.trim();
  if (!text) return;
  if (!fromVoice) handsFree = false;
  fromVoice = false;
  const hit = controlFor(text);
  if (hit) { say.value = ""; hit.click(); return; }
  if (phase === "time") answerTime(text, true);
  else if (phase === "mood") answerMood(text, true);
  else if (phase === "ask") once(function () { return sendReply(text); });
  else if (phase === "choose") {
    const found = (ride.options || []).find(function (item) { return norm(item.name) === norm(text); });
    if (found) { selected = found.name; say.value = ""; render(); }
  }
}

async function useMyLocation() {
  const point = await readPosition();
  if (!point || !inBox(point)) { fact = script.outside; closeSearch(); return; }
  const near = await api("/api/places/near?lat=" + point.lat + "&lng=" + point.lng).catch(function () { return {}; });
  const heard = heardPlace(near);
  pickup = { lat: point.lat, lng: point.lng, name: heard.name, pin: heard.pin };
  lost = false;
  if (destination) await once(function () { return quoteBoth(); });
  else {
    setSentence(helloLine(), "");
    closeSearch();
  }
}

function readPosition() {
  return new Promise(function (resolve) {
    if (!navigator.geolocation) { resolve(null); return; }
    navigator.geolocation.getCurrentPosition(
      function (pos) { resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }); },
      function () { resolve(null); },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });
}

async function locate() {
  if (demoAt === "ross" || demoAt === "union") {
    const demo = (config.demoPickups || []).find(function (item) { return item.id === demoAt; });
    pickup = demo || { lat: 42.27274, lng: -83.73754, name: "Ross" };
    pickup.name = demoAt === "ross" ? "Ross School of Business" : "the Michigan Union";
    pickup.pin = demoAt === "ross" ? "Ross" : "Union";
    lost = false;
    located = false;
    return;
  }
  const point = await readPosition();
  if (!inBox(point)) {
    lost = true;
    located = false;
    const ross = (config.demoPickups || []).find(function (item) { return item.id === "ross"; }) || { lat: 42.27274, lng: -83.73754 };
    pickup = { lat: ross.lat, lng: ross.lng, name: "Ross School of Business", pin: "Ross" };
    return;
  }
  const near = await api("/api/places/near?lat=" + point.lat + "&lng=" + point.lng).catch(function () { return {}; });
  const heard = heardPlace(near);
  pickup = { lat: point.lat, lng: point.lng, name: heard.name, pin: heard.pin };
  lost = false;
  located = true;
}

async function onMap(lat, lng) {
  if (!placing || centerPick) return;
  const point = { lat: lat, lng: lng };
  if (!inBox(point)) { fact = script.outside; render(); return; }
  const near = await api("/api/places/near?lat=" + lat + "&lng=" + lng).catch(function () { return {}; });
  const heard = heardPlace(near);
  const named = { lat: lat, lng: lng, name: heard.name, pin: heard.pin, picked: true };
  const other = placing === "start" ? destination : pickup;
  if (sameSpot(named, other)) { fact = script.samePlace; render(); return; }
  if (placing === "start") pickup = named;
  else destination = named;
  placing = "";
  fact = "";
  if (pickup && destination && !rideId) await once(function () { return quoteBoth(); });
  else {
    current = helloLine();
    render();
  }
}

function phaseFromRide() {
  const status = ride.status;
  if (status === "planning") { phase = "looking"; current = script.looking; }
  else if (status === "asking") { phase = "ask"; current = ride.question || ""; }
  else if (status === "choosing") { phase = "choose"; startedIntro = true; selected = ride.recommend || ""; current = ride.reason || ride.riderLine || ""; fact = checkedLine(ride.checked); }
  else if (status === "boarded" || status === "dispatching") { phase = "finding"; current = script.booked; }
  else if (status === "holding") { phase = "holding"; current = ride.riderLine || ""; fact = script.holdingFact; }
  else if (status === "assigned") { phase = "assigned"; current = ride.riderLine || ""; }
  else if (status === "accepted") { phase = "accepted"; current = fill(script.accepted, { driver: ride.driverName }); }
  else if (status === "started") { phase = "started"; current = goingLine(ride.chosen); }
  else if (status === "cancelled") {
    if ((ride.options || []).some(function (item) { return item.path && item.path.length > 1; })) {
      phase = "choose";
      startedIntro = true;
      selected = ride.recommend || ride.options[0].name || "";
      current = ride.reason || script.cancelledWatch;
      fact = checkedLine(ride.checked);
    } else {
      phase = "cancelled";
      current = script.cancelledWatch;
    }
  }
  else if (status === "completed") {
    phase = "done";
    const chosen = optionNamed(ride.chosen) || {};
    setSentence(fill(script.arrived, { price: ride.price }), fill(script.arrivedFact, { route: ride.chosen || "", minutes: Desk.duration(chosen.minutes || 0) }));
  }
}

async function boot() {
  if (window.Desk && Desk.mountLaunch) Desk.mountLaunch();
  try {
  const framed = params.get("frame");
  if (framed) document.getElementById("shell").classList.add("frame");
  let freshStart = false;
  try { freshStart = sessionStorage.getItem("longway-fresh") === "1"; } catch (error) { freshStart = false; }
  if (freshStart) {
    rideId = "";
    try { sessionStorage.removeItem("longway-fresh"); } catch (error) { /* already clear */ }
    try { localStorage.removeItem("longway-ride"); } catch (error) { /* already clear */ }
  }
  if (!rideId && document.body.classList.contains("phone-app")) {
    let stored = "";
    try { stored = localStorage.getItem("longway-ride") || ""; } catch (error) { stored = ""; }
    if (stored) {
      try {
        const saved = await api("/api/rides/" + stored);
        if (saved && saved.status !== "completed" && saved.status !== "cancelled") rideId = stored;
        else localStorage.removeItem("longway-ride");
      } catch (error) {
        try { localStorage.removeItem("longway-ride"); } catch (ignore) { /* start with no ride */ }
      }
    }
  }
  window.LongWayRideId = rideId || "";
  script = await api("/bot/script.json");
  warmVoice();
  config = await api("/api/config");
  document.getElementById("search-title").textContent = script.planTitle;
  if (!config.googleMapsKey) mapsOn = false;
  else mapsOn = await LongMap.load(config.googleMapsKey);
  LongMap.listen(onMap);
  if (rideId) {
    ride = await api("/api/rides/" + rideId);
    pickup = ride.pickupPoint || { name: ride.pickupName };
    if (pickup) {
      pickup.name = ride.pickupName || pickup.name;
      pickup.pin = unnamedStart(pickup.name) ? "Your location" : shortFor(pickup.name);
    }
    destination = ride.destinationPoint || null;
    if (destination) { destination.name = ride.destination; destination.pin = shortFor(ride.destination); }
    quoteBody = { path: ride.directPath, minutes: ride.directMinutes };
    const ranks = { planning: 4, asking: 5, choosing: 6, boarded: 7, dispatching: 7, holding: 8, assigned: 9, accepted: 10, started: 11, completed: 12, cancelled: 12 };
    const phases = { where: 0, time: 1, mood: 2, talk: 3, looking: 4, ask: 5, intro: 6, choose: 6, finding: 7, holding: 8, assigned: 9, accepted: 10, started: 11, done: 12, cancelled: 12 };
    if (!restore(rideId) || (ranks[ride.status] || 0) > (phases[phase] || 0)) phaseFromRide();
    warmVoice([ride.reason, ride.riderLine, ride.question, ride.remembered].concat((ride.options || []).map(function (item) { return item.pitch; })));
    render();
    if (ride.status === "choosing" && phase === "intro") playIntro(false);
    poll();
  } else {
    await locate();
    current = helloLine();
    render();
  }
  startSay.placeholder = script.fromPrompt;
  destSay.placeholder = script.toPrompt;
  const sentence = document.getElementById("sentence");
  if (sentence) sentence.setAttribute("aria-live", "polite");
  setInterval(poll, 1000);
  if (window.Desk && Desk.launchReady) Desk.launchReady();
  if (window.parent !== window) window.parent.postMessage({ type: "longway-ready", role: "rider" }, "*");
  } catch (error) {
    if (window.parent !== window) window.parent.postMessage({ type: "longway-ready", role: "rider", ok: false }, "*");
    if (window.Desk && Desk.launchFail) Desk.launchFail(function () { location.reload(); });
  }
}

window.LongWayPoll = poll;
window.LongWayRepaint = function () {
  drawMap(ride && ride.chosen ? "choose" : (destination ? "quote" : "where"));
};

document.getElementById("answer").addEventListener("submit", onSend);
say.addEventListener("keydown", function (event) {
  if (event.key !== "Enter") return;
  event.preventDefault();
  onSend(event);
});
say.addEventListener("focus", function () {
  if (keepSheet) return;
  if (!rideId && phase === "where") showSearch("dest");
});
say.addEventListener("input", function () {
  if (!fromVoice) handsFree = false;
  if (!rideId && phase === "where") {
    showSearch("dest");
    destSay.value = say.value;
    searchNow();
  } else if (phase === "choose" && say.value.trim()) {
    const found = (ride.options || []).find(function (item) { return norm(item.name) === norm(say.value); });
    if (found && found.name !== selected) { selected = found.name; render(); }
  }
});
document.getElementById("trip").addEventListener("click", function () {
  if (!rideId) showSearch(destination ? "dest" : "start");
});
document.getElementById("back").addEventListener("click", closeSearch);
document.getElementById("end-start").addEventListener("click", function () { editing = "start"; paintEnds(); startSay.focus(); searchNow(); });
document.getElementById("end-dest").addEventListener("click", function () { editing = "dest"; paintEnds(); destSay.focus(); searchNow(); });
startSay.addEventListener("input", function () { if (!fromVoice) handsFree = false; editing = "start"; paintEnds(); searchNow(); });
destSay.addEventListener("input", function () { if (!fromVoice) handsFree = false; editing = "dest"; paintEnds(); searchNow(); });
function searchEnter(event) {
  if (event.key !== "Enter") return;
  event.preventDefault();
  if (!fromVoice) handsFree = false;
  const hit = controlFor(event.target.value);
  if (hit) { hit.click(); return; }
  if (results[0]) pickEnd(results[0]);
}
function watchField(field) {
  field.addEventListener("pointerdown", function () {
    if (!sendTimer) return;
    clearTimeout(sendTimer);
    sendTimer = null;
  });
  field.addEventListener("keydown", function (event) {
    if (sendTimer) { clearTimeout(sendTimer); sendTimer = null; }
    if (event.key.length === 1 || event.key === "Backspace") handsFree = false;
  });
}
watchField(say);
watchField(startSay);
watchField(destSay);
startSay.addEventListener("keydown", searchEnter);
destSay.addEventListener("keydown", searchEnter);
document.querySelector(".answer .mic").addEventListener("click", function (event) { onMic(event, say, event.currentTarget); });
document.getElementById("start-mic").addEventListener("click", function (event) { onMic(event, startSay, event.currentTarget); });
document.getElementById("dest-mic").addEventListener("click", function (event) { onMic(event, destSay, event.currentTarget); });
document.getElementById("speaker").addEventListener("click", function () {
  voiceOn = !voiceOn;
  storeVoice(voiceOn);
  paintSpeaker();
  if (!voiceOn) {
    handsFree = false;
    haltSpeech();
  }
});
function armFromTap(event) {
  const mic = event.target.closest && event.target.closest(".mic");
  const speaker = event.target.closest && event.target.closest("#speaker");
  prime(!!(mic || (speaker && voiceOn)));
}
document.addEventListener("touchend", armFromTap, true);
document.addEventListener("click", armFromTap, true);
document.addEventListener("keydown", function () { prime(false); }, true);
window.addEventListener("pagehide", haltSpeech);
window.addEventListener("beforeunload", haltSpeech);
ensureVoiceMark();
paintSpeaker();
document.getElementById("locate").addEventListener("click", function () {
  if (window.LongMap && LongMap.refit) LongMap.refit();
  if (mapsOn && pickup && LongMap.draw) drawMap(destination ? "quote" : "where");
  if (!rideId && (phase === "where" || !destination) && !centerPick) useMyLocation();
});
document.getElementById("minimap").addEventListener("click", function () {
  if (window.LongMap && LongMap.swapView) LongMap.swapView();
});
if (window.LongMap && LongMap.onMove) {
  LongMap.onMove(function () {
    if (!centerPick) return;
    mapMoved = true;
    movingMap = true;
    centerNamed = null;
    setSentence(aimCopy(), "");
    const node = document.getElementById("sentence");
    if (node) node.textContent = current;
    const foot = document.getElementById("sheet-foot");
    if (foot) foot.replaceChildren();
  });
}
if (window.LongMap && LongMap.onIdle) {
  LongMap.onIdle(function () {
    if (!centerPick || !mapMoved) return;
    clearTimeout(window._aim);
    window._aim = setTimeout(nameCenter, 400);
  });
}
bindSheet();
(function bindPress() {
  const selector = ".chip, .list-row, .route-row, .map-btn, .trip, .tab, .mic, .from-row button, .text-btn, .main-btn, .btn";
  function press(event) {
    const node = event.target.closest && event.target.closest(selector);
    if (!node) return;
    node.classList.add("is-pressed");
  }
  function release() {
    document.querySelectorAll(".is-pressed").forEach(function (node) { node.classList.remove("is-pressed"); });
  }
  document.addEventListener("touchstart", press, { passive: true });
  document.addEventListener("touchend", release);
  document.addEventListener("touchcancel", release);
  document.addEventListener("pointerdown", press);
  document.addEventListener("pointerup", release);
  document.addEventListener("pointercancel", release);
})();
boot();
