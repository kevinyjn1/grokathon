const params = new URLSearchParams(location.search);
const demoAt = params.get("at");
let rideId = params.get("ride") || "";
let script = {};
let config = {};
let pickup = null;
let destination = null;
let quoteBody = null;
let lost = false;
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
let drove = false;

const say = document.getElementById("say");
const replies = document.getElementById("replies");
const startSay = document.getElementById("start-say");
const destSay = document.getElementById("dest-say");
const HEAR_LINE = "I couldn't hear you. Type it, or use the microphone on the keyboard.";

let voiceOn = true;
let voiceMode = "";
let unlocked = false;
let voicesReady = false;
let announced = "";
let pendingSpeak = "";
let speakToken = 0;
let liveUtter = "";
let speaking = false;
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

function bindVoices() {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.addEventListener("voiceschanged", function () { voicesReady = true; });
}

function applyVoice(utter) {
  utter.rate = 1;
  utter.lang = "en-US";
  if (!voicesReady || !window.speechSynthesis) return;
  const voices = window.speechSynthesis.getVoices();
  let pick = null;
  voices.forEach(function (voice) {
    if (!pick && voice.name === "Samantha") pick = voice;
  });
  voices.forEach(function (voice) {
    if (!pick && (voice.lang === "en-US" || voice.lang === "en_US")) pick = voice;
  });
  if (pick) utter.voice = pick;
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

function haltSpeech() {
  speakToken += 1;
  queuedLine = "";
  liveUtter = "";
  speaking = false;
  clearTimeout(listenTimer);
  if (window.speechSynthesis) {
    try { window.speechSynthesis.cancel(); } catch (error) { /* already quiet */ }
  }
  cancelledAt = Date.now();
  paintVoice(hearing ? "listening" : "");
}

function startUtterance(text) {
  if (!text || !voiceOn || !window.speechSynthesis || typeof SpeechSynthesisUtterance !== "function") {
    if (liveUtter === text) liveUtter = "";
    return;
  }
  const token = ++speakToken;
  liveUtter = text;
  const wait = Math.max(0, 100 - (Date.now() - cancelledAt));
  const run = function () {
    if (token !== speakToken || !voiceOn) {
      if (liveUtter === text) liveUtter = "";
      return;
    }
    const utter = new SpeechSynthesisUtterance(text);
    applyVoice(utter);
    utter.onstart = function () {
      if (token !== speakToken) return;
      speaking = true;
      paintVoice("speaking");
    };
    const done = function () {
      if (token !== speakToken) return;
      speaking = false;
      if (liveUtter === text) liveUtter = "";
      paintVoice(hearing ? "listening" : "");
      if (!hearing) scheduleListen();
    };
    utter.onend = done;
    utter.onerror = done;
    try { window.speechSynthesis.speak(utter); }
    catch (error) { done(); }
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
  if (speaking || (window.speechSynthesis && (window.speechSynthesis.speaking || window.speechSynthesis.pending))) {
    try { window.speechSynthesis.cancel(); } catch (error) { /* replaced below */ }
    cancelledAt = Date.now();
    speaking = false;
  }
  startUtterance(text);
}

function considerSpeech(text) {
  const next = String(text || "").trim();
  if (next === announced) return;
  announced = next;
  if (!next) return;
  if (!unlocked || !voiceOn) {
    pendingSpeak = next;
    return;
  }
  pendingSpeak = "";
  speakNow(next);
}

function prime(silent) {
  if (unlocked) return;
  unlocked = true;
  if (typeof SpeechSynthesisUtterance !== "function") return;
  const text = !silent && voiceOn ? pendingSpeak : "";
  pendingSpeak = "";
  if (!text) {
    new SpeechSynthesisUtterance("");
    return;
  }
  startUtterance(text);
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
  const root = document.getElementById("search").hidden ? document.getElementById("sheet") : document.getElementById("search");
  const nodes = root.querySelectorAll("button.chip, button.main-btn, button.list-row, .from-row button");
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
      found = body.places || [];
    } catch (error) {
      found = [];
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

function sentenceName(place) {
  return (place && (place.title || place.name)) || "";
}

function inBox(point) {
  const box = config.box || {};
  return point && point.lat >= box.south && point.lat <= box.north && point.lng >= box.west && point.lng <= box.east;
}

function pinIcon() {
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s6-6.2 6-10a6 6 0 1 0-12 0c0 3.8 6 10 6 10z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="11" r="1.6" fill="currentColor"/></svg>';
}

function sizeSheet() {
  const sheet = document.getElementById("sheet");
  const body = document.getElementById("sheet-body");
  const bar = document.getElementById("answer");
  if (searching || sheet.hidden) return;
  const barH = bar.hidden ? 0 : 60;
  const wanted = 20 + body.scrollHeight + barH;
  const next = Math.min(440, wanted);
  sheet.style.height = next + "px";
  body.style.maxHeight = Math.max(80, next - 20 - barH) + "px";
  const locate = document.getElementById("locate");
  locate.style.bottom = (next + 12) + "px";
  const mini = document.getElementById("minimap");
  mini.style.bottom = (next + 12) + "px";
  const place = document.getElementById("place-chip");
  place.style.bottom = (next + 16) + "px";
  if (window.LongMap && LongMap.cover) LongMap.cover(next);
}

function viewChips(left, place) {
  const route = document.getElementById("view-chip");
  const name = document.getElementById("place-chip");
  route.hidden = !left;
  route.textContent = left || "";
  name.hidden = !place;
  name.textContent = place || "";
}

function setSentence(text, nextFact) {
  current = text;
  fact = nextFact || "";
}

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

function listRow(name, detail, onClick) {
  const row = document.createElement("button");
  row.type = "button";
  row.className = "list-row";
  row.innerHTML = '<span class="mark">' + pinIcon() + '</span><span><b></b><small></small></span>';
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
  replies.appendChild(button);
}

function showSearch(which) {
  if (rideId) return;
  searching = true;
  editing = which;
  placing = "";
  document.getElementById("search").hidden = false;
  document.getElementById("sheet").hidden = true;
  document.getElementById("search-title").textContent = script.planTitle;
  startSay.value = pickup ? pickup.name : "";
  destSay.value = destination ? destination.name : (which === "dest" ? say.value : "");
  paintEnds();
  (which === "start" ? startSay : destSay).focus();
  searchNow();
}

function closeSearch() {
  searching = false;
  document.getElementById("search").hidden = true;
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
  clearTimeout(window._search);
  window._search = setTimeout(async function () {
    const text = field.value.trim();
    if (!text) { results = []; paintResults(); return; }
    try {
      const body = await api("/api/places/search?q=" + encodeURIComponent(text));
      results = body.places || [];
    } catch (error) {
      results = [];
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
  box.appendChild(listRow(script.setOnMap, script.setOnMapDetail, function () { armMap(); }));
}

function armMap() {
  placing = editing;
  searching = false;
  document.getElementById("search").hidden = true;
  document.getElementById("sheet").hidden = false;
  setSentence(placing === "start" ? script.tapPickup : script.tapDest, "");
  render();
}

async function pickEnd(place) {
  const named = {
    lat: place.lat, lng: place.lng,
    name: sentenceName(place),
    pin: place.name || sentenceName(place),
    picked: true,
  };
  if (!inBox(named)) { fact = script.outside; closeSearch(); return; }
  if (editing === "start") pickup = named;
  else destination = named;
  if (pickup && destination) await quoteBoth();
  else closeSearch();
}

async function quoteBoth() {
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
    fact = (error.message || "").indexOf("Ann Arbor") >= 0 ? script.outside : "";
    closeSearch();
    return;
  }
  pickup.lat = quoteBody.pickup.lat;
  pickup.lng = quoteBody.pickup.lng;
  destination.lat = quoteBody.destination.lat;
  destination.lng = quoteBody.destination.lng;
  fact = "";
  phase = "time";
  setSentence(fill(script.time, { minutes: quoteBody.minutes }), "");
  closeSearch();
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
    pickupName: mode === "where" ? script.youAreHere : ((pickup && pickup.pin) || shortFor((ride && ride.pickupName) || (pickup && pickup.name))),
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
  if (mapsOn && LongMap.draw(spec)) return;
  plainDraw(spec);
}

function plainDraw(spec) {
  document.getElementById("gmap").hidden = true;
  document.getElementById("pano").hidden = true;
  document.getElementById("photo").hidden = true;
  const plain = document.getElementById("plain");
  plain.hidden = false;
  plain.innerHTML = "";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 390 700");
  if (spec.destination) {
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", "80");
    line.setAttribute("y1", "220");
    line.setAttribute("x2", "300");
    line.setAttribute("y2", "120");
    line.setAttribute("stroke", "#12251f");
    line.setAttribute("stroke-width", "3");
    svg.appendChild(line);
  }
  [["80", "220", spec.pickupName], ["300", "120", spec.destination ? spec.destinationName : ""]].forEach(function (pin) {
    if (!pin[2]) return;
    const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    dot.setAttribute("cx", pin[0]);
    dot.setAttribute("cy", pin[1]);
    dot.setAttribute("r", "8");
    dot.setAttribute("fill", pin[0] === "80" ? "#fff" : "#1f6f62");
    dot.setAttribute("stroke", pin[0] === "80" ? "#12251f" : "#fff");
    dot.setAttribute("stroke-width", "3");
    svg.appendChild(dot);
  });
  plain.appendChild(svg);
}

function tripHead() {
  const trip = document.getElementById("trip");
  const show = destination && phase !== "where" && !placing;
  trip.hidden = !show;
  if (!show) return;
  document.getElementById("trip-name").textContent = (pickup.name || "") + " to " + (destination.name || "");
  const minutes = (quoteBody && quoteBody.minutes) || (ride && ride.directMinutes) || "";
  document.getElementById("trip-meta").textContent = fill(script.straightMin, { minutes: minutes });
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
  secs.textContent = !intro && working && ride ? (ride.seconds || 0) + " s" : "";
  const node = document.getElementById("sentence");
  node.textContent = current;
  node.classList.toggle("plain", phase === "choose");
  document.getElementById("fact").textContent = fact || "";
  const bar = document.getElementById("answer");
  bar.hidden = false;
  if (phase === "where" && !placing) say.placeholder = script.placeholderWhere;
  else if (phase === "choose") say.placeholder = script.placeholderRoute;
  else say.placeholder = script.placeholderSay;
  considerSpeech(current);
}

function render() {
  replies.replaceChildren();
  document.getElementById("progress").hidden = phase !== "intro";
  if (phase !== "intro") {
    document.getElementById("minimap").hidden = true;
    document.getElementById("photo").hidden = true;
  }
  tripHead();
  const working = phase === "looking" || phase === "finding";
  paintWho(working);
  if (placing) {
    drawMap(destination ? "quote" : "where");
  } else if (phase === "where") {
    drawMap("where");
    const row = document.createElement("div");
    row.className = "from-row";
    row.innerHTML = "<i></i><span>From </span><b></b>";
    row.querySelector("b").textContent = pickup ? pickup.name : "";
    const change = document.createElement("button");
    change.type = "button";
    change.textContent = script.change;
    change.addEventListener("click", function () { showSearch("start"); });
    row.appendChild(change);
    replies.appendChild(row);
    suggestions().forEach(function (place) {
      replies.appendChild(listRow(sentenceName(place), place.detail || "", function () {
        destination = { lat: place.lat, lng: place.lng, name: sentenceName(place), pin: place.name, picked: true };
        quoteBoth();
      }));
    });
  } else if (phase === "time") {
    drawMap("quote");
    chips(script.timeChips, function (label) { answerTime(label, false); });
  } else if (phase === "mood") {
    drawMap("quote");
    chips(script.moodChips, function (label) { answerMood(label, false); });
  } else if (phase === "talk") {
    drawMap("quote");
    chips(script.talkChips, function (label) { answerTalk(label, false); });
  } else if (phase === "looking" || phase === "finding") {
    drawMap(phase === "finding" ? "chosen" : "quote");
    notes((ride && ride.notes) || []);
    const refused = ride && ride.error === "The office is sorting out your ride.";
    if (ride && ride.canRetry && (ride.timedOut || refused || (ride.seconds || 0) >= 120)) {
      chips([script.tryAgain], function () { retryRide(); });
    }
  } else if (phase === "ask") {
    drawMap("quote");
    chips((ride && ride.replies) || [], function (label) { sendReply(label); });
  } else if (phase === "choose") {
    drawMap("choose");
    chooser();
  } else if (phase === "assigned" || phase === "accepted" || phase === "started" || phase === "done" || phase === "holding") {
    drawMap("chosen");
    if (phase !== "holding" && phase !== "done") driverCard();
    if (phase === "done") {
      mainButton(script.newRide, function () { fresh(); });
    }
  }
  remember();
  requestAnimationFrame(sizeSheet);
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
    const row = document.createElement("div");
    row.className = "route-row" + (item.name === selected ? " on" : "");
    const scenic = item.via && item.via.length;
    const minutes = scenic
      ? (item.minutes + " min, " + (item.extraMinutes || 0) + " more")
      : (item.minutes + " min");
    row.innerHTML = '<button type="button" class="sample"></button><span class="route-copy"><span class="route-name"><b></b></span><small></small></span><b class="price"></b>';
    row.querySelector(".sample").classList.add(scenic ? "dots" : "dash");
    row.querySelector("b").textContent = item.name;
    row.querySelector("small").textContent = minutes;
    row.querySelector(".price").textContent = "$" + item.price;
    if (item.name === ride.recommend) {
      const pill = document.createElement("span");
      pill.className = "suggest";
      pill.textContent = "Grok suggests";
      row.querySelector(".route-name").appendChild(pill);
    }
    row.addEventListener("click", function (event) {
      selected = item.name;
      if (event.target.classList.contains("sample") && item.name === selected) replay(item.name);
      render();
    });
    card.appendChild(row);
  });
  replies.appendChild(card);
  if (selected) mainButton(fill(script.choose, { name: selected }), function () { book(selected); });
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
  meta.textContent = (ride.chosen || "") + ", " + (chosen.minutes || ride.scenicMinutes || "") + " minutes, $" + (ride.price || "");
  replies.appendChild(meta);
  const steps = document.createElement("ol");
  steps.className = "steps";
  ["Asked", "Route chosen", "Driver assigned", "On the way", "Arrived"].forEach(function (label, index) {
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

function answerMood(label, typed) {
  quoteBody.mood = typed ? "" : label;
  quoteBody.saidMood = typed ? label : "";
  setSentence(script.talk, "");
  phase = "talk";
  say.value = "";
  render();
}

function answerTalk(label, typed) {
  quoteBody.talk = typed ? "" : label;
  quoteBody.saidTalk = typed ? label : "";
  setSentence(script.looking, "");
  fact = "";
  phase = "looking";
  say.value = "";
  bookRide();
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
  poll();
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

async function retryRide() {
  await api("/api/rides/" + rideId + "/retry", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
}

async function book(name) {
  introToken += 1;
  if (window.LongMap) LongMap.stopTurn();
  await api("/api/rides/" + rideId + "/choose", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: name }),
  });
  setSentence(script.booked, "");
  phase = "finding";
  viewChips("", "");
  render();
}

function fresh() {
  rideId = "";
  ride = null;
  destination = null;
  quoteBody = null;
  phase = "where";
  current = "";
  announced = "";
  pendingSpeak = "";
  fact = "";
  results = [];
  startedIntro = false;
  drove = false;
  address();
  locate().then(function () {
    current = lost ? script.lost : fill(script.where, { place: pickup.name });
    render();
  });
}

function hold(ms) {
  return new Promise(function (resolve) {
    const timer = setTimeout(resolve, ms);
    skipIntro = function () { clearTimeout(timer); resolve(); };
  });
}

function introSheet(option, countLabel) {
  phase = "intro";
  const who = document.getElementById("who");
  const name = who.querySelector(".who-name");
  if (name) name.hidden = true;
  who.hidden = !voiceMode;
  document.getElementById("route-name").textContent = option.name || "";
  document.getElementById("route-price").textContent = option.price != null ? "$" + option.price : "";
  const scenic = option.via && option.via.length;
  fact = scenic
    ? fill(script.moreFact, { minutes: option.minutes, extra: option.extraMinutes || 0 })
    : "";
  current = option.pitch || option.name || "";
  document.getElementById("sentence").hidden = true;
  const pitch = document.createElement("p");
  pitch.className = "pitch";
  pitch.textContent = current;
  replies.replaceChildren(pitch);
  chips([script.take, script.next, script.seeAll], function (label) {
    if (label === script.take) book(option.name);
    else if (label === script.seeAll) { introToken += 1; finishIntro(); }
    else if (skipIntro) skipIntro();
  });
  viewChips(countLabel, "");
  requestAnimationFrame(sizeSheet);
  considerSpeech(current);
}

function drawMini(path, at) {
  const svg = document.getElementById("minimap");
  svg.hidden = false;
  const pts = path || [];
  if (pts.length < 2) { svg.hidden = true; return; }
  let minLat = pts[0].lat, maxLat = pts[0].lat, minLng = pts[0].lng, maxLng = pts[0].lng;
  pts.forEach(function (point) {
    minLat = Math.min(minLat, point.lat); maxLat = Math.max(maxLat, point.lat);
    minLng = Math.min(minLng, point.lng); maxLng = Math.max(maxLng, point.lng);
  });
  const dx = maxLng - minLng || 0.001;
  const dy = maxLat - minLat || 0.001;
  const xy = pts.map(function (point) {
    return [(point.lng - minLng) / dx * 64 + 12, (maxLat - point.lat) / dy * 64 + 12];
  });
  const d = xy.map(function (pair, index) { return (index ? "L" : "M") + pair[0].toFixed(1) + " " + pair[1].toFixed(1); }).join(" ");
  const dot = xy[Math.min(xy.length - 1, at || 0)];
  svg.innerHTML = '<path d="' + d + '" fill="none" stroke="#1f6f62" stroke-width="3" stroke-linecap="round"/><circle cx="' + dot[0].toFixed(1) + '" cy="' + dot[1].toFixed(1) + '" r="4" fill="#1f6f62"/>';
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
  if (window.LongMap && LongMap.road) LongMap.road();
  if (!onlyName && ride.remembered) {
    phase = "looking";
    setSentence(ride.remembered, "");
    render();
    await hold(3000);
    if (token !== introToken) return;
  }
  const list = onlyName ? [optionNamed(onlyName)].filter(Boolean) : scenicOptions();
  const count = scenicOptions().length + (directOption() ? 1 : 0);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (let index = 0; index < list.length; index += 1) {
    if (token !== introToken) return;
    const option = list[index];
    const places = (option.via || []).map(spot).filter(Boolean);
    introSheet(option, "Route " + (index + 1) + " of " + count);
    const path = option.path || [];
    document.getElementById("progress").hidden = false;
    document.getElementById("progress").style.width = "8%";
    if (mapsOn && path.length > 1) {
      await LongMap.driveRoute({
        path: path,
        places: places,
        pickup: ride.pickupPoint,
        destination: ride.destinationPoint,
        pickupName: shortFor(ride.pickupName),
        destinationName: shortFor(ride.destination),
        hybrid: true,
        ms: reduced ? 0 : 4000,
      });
    } else drawMap("chosen");
    if (token !== introToken) return;
    if (!reduced) {
      for (let placeIndex = 0; placeIndex < places.length; placeIndex += 1) {
        const place = places[placeIndex];
        viewChips("Route " + (index + 1) + " of " + count, place.name);
        document.getElementById("progress").style.width = (20 + 70 * ((placeIndex + 0.2) / Math.max(1, places.length))) + "%";
        let droveStreet = false;
        if (mapsOn) {
          try {
            droveStreet = await LongMap.driveStreet({ path: path, places: [place] });
          } catch (error) {
            droveStreet = false;
          }
        }
        if (!droveStreet) {
          const shown = await showPhoto(place);
          if (shown) {
            drawMini(path, Math.round((path.length - 1) * (placeIndex + 1) / (places.length + 1)));
            await hold(6000);
          }
        } else {
          drawMini(path, Math.round(path.length * 0.7));
        }
        if (token !== introToken) return;
      }
    }
    await waitPitch(option.pitch || "", token);
    if (token !== introToken) return;
    document.getElementById("minimap").hidden = true;
    document.getElementById("photo").hidden = true;
    document.getElementById("progress").style.width = "100%";
  }
  if (token !== introToken) return;
  if (!onlyName) {
    const straight = directOption();
    const minutes = straight ? straight.minutes : (ride.directMinutes || "");
    phase = "intro";
    document.getElementById("route-name").textContent = straight ? straight.name : "";
    document.getElementById("route-price").textContent = "";
    document.getElementById("sentence").hidden = false;
    setSentence(fill(script.straight, { minutes: minutes }), "");
    render();
    viewChips("", "");
    if (mapsOn && LongMap.road) LongMap.road();
    if (straight && straight.path) {
      await LongMap.driveRoute({
        path: straight.path,
        pickup: ride.pickupPoint,
        destination: ride.destinationPoint,
        pickupName: shortFor(ride.pickupName),
        destinationName: shortFor(ride.destination),
        hybrid: false,
        ms: 3000,
      });
    }
    await hold(reduced ? 3000 : 0);
    await waitPitch(current, token);
  }
  if (token !== introToken) return;
  finishIntro();
}

function finishIntro() {
  phase = "choose";
  selected = selected || ride.recommend || (directOption() && directOption().name) || "";
  setSentence(ride.reason || ride.riderLine || "", checkedLine(ride.checked));
  document.getElementById("progress").hidden = true;
  document.getElementById("minimap").hidden = true;
  if (window.LongMap) LongMap.stopTurn();
  if (mapsOn && LongMap.road) LongMap.road();
  render();
}

function replay(name) {
  playIntro(name);
}

let pollBusy = false;
async function poll() {
  if (pollBusy || document.hidden) return;
  if (window.LongWayPhone && !window.LongWayPhone.allows("rider")) return;
  if (!rideId) return;
  pollBusy = true;
  try {
    ride = await api("/api/rides/" + rideId);
  } catch (error) {
    pollBusy = false;
    return;
  }
  const status = ride.status;
  if (status === "asking" && phase !== "ask") {
    current = ride.question || "";
    fact = "";
    phase = "ask";
    render();
  } else if (status === "choosing" && !startedIntro && phase !== "choose" && phase !== "intro") {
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
      current = fill(script.started, { route: ride.chosen });
      render();
    }
    const chosen = optionNamed(ride.chosen);
    if (!drove && chosen && chosen.path && mapsOn) {
      drove = true;
      LongMap.driveRoute({
        path: chosen.path,
        pickup: ride.pickupPoint,
        destination: ride.destinationPoint,
        pickupName: shortFor(ride.pickupName),
        destinationName: shortFor(ride.destination),
        hybrid: false,
        ms: 40000,
      });
    }
  } else if (status === "completed" && phase !== "done") {
    phase = "done";
    const chosen = optionNamed(ride.chosen) || {};
    setSentence(fill(script.arrived, { price: ride.price }), fill(script.arrivedFact, { route: ride.chosen || "", minutes: chosen.minutes || ride.scenicMinutes || "" }));
    render();
  } else if (phase === "looking" || phase === "finding") {
    const late = status === "planning" || status === "asking" ? 120 : 90;
    const limit = status === "planning" || status === "asking" ? 60 : 45;
    const refused = ride.error === "The office is sorting out your ride.";
    if ((ride.seconds || 0) >= late || refused) {
      current = script.silent;
      fact = "";
    } else if ((ride.seconds || 0) >= limit) fact = script.slow;
    render();
  }
  if (window.LongWayPhone && ride) window.LongWayPhone.note(ride);
  pollBusy = false;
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
  else if (phase === "talk") answerTalk(text, true);
  else if (phase === "ask") sendReply(text);
  else if (phase === "choose") {
    const found = (ride.options || []).find(function (item) { return norm(item.name) === norm(text); });
    if (found) { selected = found.name; say.value = ""; render(); }
  }
}

async function useMyLocation() {
  const point = await readPosition();
  if (!point || !inBox(point)) { fact = script.outside; closeSearch(); return; }
  const near = await api("/api/places/near?lat=" + point.lat + "&lng=" + point.lng).catch(function () { return {}; });
  pickup = { lat: point.lat, lng: point.lng, name: near.name || "a pinned place", pin: shortFor(near.name || "") };
  lost = false;
  if (destination) await quoteBoth();
  else closeSearch();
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
    return;
  }
  const point = await readPosition();
  if (!inBox(point)) {
    lost = true;
    const ross = (config.demoPickups || []).find(function (item) { return item.id === "ross"; }) || { lat: 42.27274, lng: -83.73754 };
    pickup = { lat: ross.lat, lng: ross.lng, name: "Ross School of Business", pin: "Ross" };
    return;
  }
  const near = await api("/api/places/near?lat=" + point.lat + "&lng=" + point.lng);
  pickup = { lat: point.lat, lng: point.lng, name: near.name || "a pinned place", pin: shortFor(near.name || "") };
  lost = false;
}

async function onMap(lat, lng) {
  if (!placing && phase !== "where") return;
  const point = { lat: lat, lng: lng };
  if (!inBox(point)) { fact = script.outside; render(); return; }
  const near = await api("/api/places/near?lat=" + lat + "&lng=" + lng).catch(function () { return {}; });
  const named = { lat: lat, lng: lng, name: near.name || "a pinned place", pin: shortFor(near.name || "a pinned place") };
  if (placing === "start" || (!placing && !pickup)) pickup = named;
  else destination = named;
  placing = "";
  fact = "";
  if (pickup && destination && !rideId) await quoteBoth();
  else {
    current = lost && !destination ? script.lost : fill(script.where, { place: pickup.name });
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
  else if (status === "started") { phase = "started"; current = fill(script.started, { route: ride.chosen }); }
  else if (status === "completed") {
    phase = "done";
    const chosen = optionNamed(ride.chosen) || {};
    setSentence(fill(script.arrived, { price: ride.price }), fill(script.arrivedFact, { route: ride.chosen || "", minutes: chosen.minutes || "" }));
  }
}

async function boot() {
  const framed = params.get("frame");
  if (framed) document.getElementById("shell").classList.add("frame");
  if (!rideId && document.body.classList.contains("phone-app")) {
    try {
      const listed = await api("/api/rides");
      const key = riderKey();
      const open = (listed.rides || []).find(function (item) { return item.riderKey === key && item.status !== "completed"; });
      rideId = open ? open.id : (localStorage.getItem("longway-ride") || "");
    } catch (error) {
      rideId = localStorage.getItem("longway-ride") || "";
    }
  }
  window.LongWayRideId = rideId || "";
  script = await api("/bot/script.json");
  config = await api("/api/config");
  document.getElementById("search-title").textContent = script.planTitle;
  if (!config.googleMapsKey) mapsOn = false;
  else mapsOn = await LongMap.load(config.googleMapsKey);
  LongMap.listen(onMap);
  if (rideId) {
    ride = await api("/api/rides/" + rideId);
    pickup = ride.pickupPoint || { name: ride.pickupName };
    if (pickup) { pickup.name = ride.pickupName || pickup.name; pickup.pin = shortFor(pickup.name); }
    destination = ride.destinationPoint || null;
    if (destination) { destination.name = ride.destination; destination.pin = shortFor(ride.destination); }
    quoteBody = { path: ride.directPath, minutes: ride.directMinutes };
    if (!restore(rideId)) phaseFromRide();
    render();
    if (ride.status === "choosing" && phase === "intro") playIntro(false);
    poll();
  } else {
    await locate();
    current = lost ? script.lost : fill(script.where, { place: pickup.name });
    render();
  }
  setInterval(poll, 1000);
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
document.addEventListener("pointerdown", function (event) {
  const mic = event.target.closest && event.target.closest(".mic");
  const speaker = event.target.closest && event.target.closest("#speaker");
  prime(!!(mic || (speaker && voiceOn)));
}, true);
document.addEventListener("keydown", function () { prime(false); }, true);
window.addEventListener("pagehide", haltSpeech);
window.addEventListener("beforeunload", haltSpeech);
ensureVoiceMark();
bindVoices();
paintSpeaker();
document.getElementById("locate").addEventListener("click", function () {
  if (mapsOn && pickup && LongMap.draw) drawMap(destination ? "quote" : "where");
  if (!rideId && (phase === "where" || !destination)) useMyLocation();
});
boot();
