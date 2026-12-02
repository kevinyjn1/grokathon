/* Shared drawing for the phones, the board, and the parts page. */
(function () {
  function plain(value) {
    if (value == null || value !== value) return "";
    const text = String(value).replace(/<[^>]*>/g, "");
    if (text === "undefined" || text === "null" || text === "NaN") return "";
    return text;
  }

  function clean(value) {
    return plain(value).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
    }[ch]));
  }

  function placeLabel(pinX, pinY, labelW, labelH, mapW, mapH, pinR, blocks) {
    const gap = 6;
    const margin = 8;
    const radius = pinR || 8;
    function hits(left, top) {
      const right = left + labelW;
      const bottom = top + labelH;
      if (left < margin || top < margin || right > mapW - margin || bottom > mapH - margin) return true;
      return (blocks || []).some(function (box) {
        return right > box.left && left < box.right && bottom > box.top && top < box.bottom;
      });
    }
    const roomRight = mapW - (pinX + radius + gap) - margin;
    const roomLeft = pinX - radius - gap - margin;
    const preferRight = roomRight >= roomLeft;
    const sides = preferRight
      ? [pinX + radius + gap, pinX - radius - gap - labelW]
      : [pinX - radius - gap - labelW, pinX + radius + gap];
    const maxTop = Math.max(margin, mapH - labelH - margin);
    let top = pinY - labelH / 2;
    top = Math.max(margin, Math.min(top, maxTop));
    for (let index = 0; index < sides.length; index += 1) {
      const left = sides[index];
      if (!hits(left, top)) return { left: left, top: top };
      for (let shift = 4; shift < mapH; shift += 4) {
        const down = Math.min(maxTop, top + shift);
        if (!hits(left, down)) return { left: left, top: down };
        const up = Math.max(margin, top - shift);
        if (!hits(left, up)) return { left: left, top: up };
      }
    }
    let left = preferRight ? sides[0] : sides[0];
    left = Math.max(margin, Math.min(left, Math.max(margin, mapW - labelW - margin)));
    return { left: left, top: top };
  }

  function duration(value) {
    const number = Math.max(0, Math.round(Number(value) || 0));
    return number === 1 ? "1 minute" : `${number} minutes`;
  }

  function extraTime(value) {
    const number = Math.max(0, Math.round(Number(value) || 0));
    return number ? duration(number) : "no extra time";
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
      label.textContent = plain(name);
      stop.append(mark, label);
      node.appendChild(stop);
    });
    if (stops && stops.length) {
      node.setAttribute("aria-label", stops.join(", "));
    }
    return node;
  }

  const VOICE_ID = "ara";
  const VOICE_LANGUAGE = "en";
  const SPEECH_BRACKET = /\[(long-pause|pause|laugh|chuckle|giggle|cry|sigh|breath|inhale|exhale|tsk|tongue-click|lip-smack|hum-tune)\]/gi;
  const SPEECH_WRAP = /<\/?(whisper|soft|loud|emphasis|build-intensity|decrease-intensity|slow|fast|higher-pitch|lower-pitch|singing|sing-song)>/gi;
  const clipCache = new Map();
  const clipFailed = new Map();
  let sharedAudio = null;
  let audioArmed = false;
  let audioArming = null;
  let speechArmed = false;
  let silentSrc = "";
  let clipTake = 0;

  function prepareSpeech(raw) {
    let text = String(raw || "");
    text = text.replace(SPEECH_BRACKET, " ");
    text = text.replace(SPEECH_WRAP, "");
    text = text.replace(/```[\s\S]*?```/g, " [pause] Code block omitted. ");
    text = text.replace(/`([^`]+)`/g, "$1");
    text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, " ");
    text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
    text = text.replace(/^#{1,6}\s+/gm, "");
    text = text.replace(/\*\*([^*]+)\*\*/g, "$1");
    text = text.replace(/__([^_]+)__/g, "$1");
    text = text.replace(/\$(\d+)\.(\d{2})/g, "$1 dollars $2");
    text = text.replace(/\$(\d+)/g, "$1 dollars");
    text = text.replace(/\b(\d{1,2}):(\d{2})\s*(AM|PM)\b/gi, "$1 $2 $3");
    text = text.replace(/\bmins\b/gi, "minutes");
    text = text.replace(/\bmin\b/gi, "minutes");
    text = text.replace(/~/g, "about ");
    text = text.replace(/\([^)]*\)/g, " ");
    text = text.replace(/\[[^\]]*\]/g, " ");
    text = text.replace(/https?:\/\/\S+/gi, " ");
    text = text.replace(/\b(?:ride|run)_[A-Za-z0-9-]+\b/g, " ");
    text = text.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, " ");
    text = text.replace(/-?[0-9a-f]{2,}(?:-[0-9a-f]{2,})+-?/gi, " ");
    text = text.replace(/\b[0-9a-f]{8,}\b/gi, " ");
    const lines = text.split("\n").map((line) => {
      if (!/^\s*\|.*\|\s*$/.test(line)) return line;
      const cells = line.split("|").map((cell) => cell.trim()).filter((cell) => cell && !/^:?-{3,}:?$/.test(cell));
      return cells.length ? `${cells.join(", ")}.` : "";
    });
    return lines.join("\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ").trim();
  }

  function speechParts(raw) {
    const text = prepareSpeech(raw);
    if (!text) return [];
    const bits = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [text];
    const parts = [];
    bits.forEach((bit) => {
      let rest = bit.trim();
      while (rest.length > 300) {
        let cut = rest.lastIndexOf(" ", 300);
        if (cut < 40) cut = 300;
        parts.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).trim();
      }
      if (rest) parts.push(rest);
    });
    return parts;
  }

  const NOVELTY = ["Albert", "Bad News", "Bahh", "Bells", "Boing", "Bubbles", "Cellos", "Jester", "Organ", "Superstar", "Trinoids", "Whisper", "Wobble", "Zarvox", "Fred", "Junior", "Kathy", "Ralph"];

  function browserVoice() {
    const synth = window.speechSynthesis;
    if (!synth || typeof synth.getVoices !== "function") return null;
    const voices = synth.getVoices() || [];
    let picked = "";
    try { picked = localStorage.getItem("longway-picked-voice") || ""; } catch (error) { picked = ""; }
    const named = voices.find((voice) => picked && voice.name === picked);
    if (named) return named;
    const clean = voices.filter((voice) => /^en/i.test(voice.lang || "") && !NOVELTY.some((name) => voice.name.indexOf(name) >= 0));
    const premium = clean.find((voice) => /Premium|Enhanced/i.test(voice.name));
    if (premium) return premium;
    const order = ["Samantha", "Daniel", "Karen", "Moira", "Tessa"];
    for (let i = 0; i < order.length; i += 1) {
      const hit = clean.find((voice) => voice.name.indexOf(order[i]) >= 0);
      if (hit) return hit;
    }
    if (clean.length) return clean[0];
    return voices.find((voice) => voice.default) || voices[0] || null;
  }

  function beganHandle(handle) {
    let resolveBegan = () => {};
    let once = false;
    handle.began = new Promise((resolve) => { resolveBegan = resolve; });
    return (ok) => {
      if (once) return;
      once = true;
      resolveBegan(!!ok);
    };
  }

  function fallbackUtterance(text) {
    const handle = finishHandle("");
    const settleBegan = beganHandle(handle);
    const Utter = window.SpeechSynthesisUtterance;
    const synth = window.speechSynthesis;
    if (!Utter || !synth) {
      handle.stop = () => { settleBegan(false); handle.finish("error"); };
      handle.start = () => { settleBegan(false); handle.finish("error"); };
      return handle;
    }
    const utter = new Utter(prepareSpeech(text).slice(0, 300));
    const voice = browserVoice();
    if (voice) utter.voice = voice;
    utter.lang = "en-US";
    let started = false;
    let closed = false;
    let voiced = false;
    let timer = 0;
    let watchdog = 0;
    const clearWaits = () => {
      clearTimeout(timer);
      clearTimeout(watchdog);
    };
    utter.onstart = () => {
      voiced = true;
      clearTimeout(watchdog);
      settleBegan(true);
    };
    utter.onend = () => {
      clearWaits();
      settleBegan(true);
      handle.finish("ended");
    };
    utter.onerror = (event) => {
      const reason = event && event.error;
      if (!voiced && (reason === "interrupted" || reason === "canceled" || reason === "cancelled")) return;
      clearWaits();
      if (!voiced) settleBegan(false);
      handle.finish(closed ? "stopped" : "error");
    };
    handle.stop = () => {
      closed = true;
      clearWaits();
      try { synth.cancel(); } catch (error) { /* already quiet */ }
      settleBegan(false);
      handle.finish("stopped");
    };
    handle.start = () => {
      if (started || closed) return;
      started = true;
      // A second speak() on iOS is ignored until cancel, a short pause, and resume.
      try { synth.cancel(); } catch (error) { /* already quiet */ }
      timer = setTimeout(() => {
        if (closed) return;
        try {
          synth.resume();
          synth.speak(utter);
        } catch (error) {
          settleBegan(false);
          handle.finish("error");
          return;
        }
        watchdog = setTimeout(() => {
          if (voiced || closed) return;
          try { synth.cancel(); } catch (error) { /* already quiet */ }
          settleBegan(false);
          handle.finish("error");
        }, 2000);
      }, 100);
    };
    return handle;
  }

  function fetchClip(text) {
    const key = `${VOICE_ID}\n${VOICE_LANGUAGE}\n${text}`;
    const failedAt = clipFailed.get(key);
    if (failedAt && Date.now() - failedAt < 60000) return Promise.reject(new Error("TTS request failed"));
    const hit = clipCache.get(key);
    if (hit) return hit;
    const job = fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        text: text.slice(0, 300),
        voice_id: VOICE_ID,
        language: VOICE_LANGUAGE,
        rideId: window.LongWayRideId || "",
      }),
    }).then((response) => {
      if (!response.ok) throw new Error("TTS request failed");
      return response.blob();
    }).catch((error) => {
      clipCache.delete(key);
      clipFailed.set(key, Date.now());
      throw error;
    });
    job.catch(() => { /* the sentence may already have fallen back */ });
    if (clipCache.size > 40) clipCache.delete(clipCache.keys().next().value);
    clipCache.set(key, job);
    return job;
  }

  function clipElement() {
    if (sharedAudio) return sharedAudio;
    const audio = new Audio();
    audio.preload = "auto";
    audio.playsInline = true;
    audio.setAttribute("playsinline", "");
    audio.setAttribute("aria-hidden", "true");
    audio.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
    try { document.body.appendChild(audio); } catch (error) { /* the element still plays */ }
    sharedAudio = audio;
    return audio;
  }

  function silentWav() {
    if (silentSrc) return silentSrc;
    const rate = 8000;
    const samples = 1200;
    const data = samples * 2;
    const buffer = new ArrayBuffer(44 + data);
    const view = new DataView(buffer);
    const write = (offset, text) => {
      for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
    };
    write(0, "RIFF");
    view.setUint32(4, 36 + data, true);
    write(8, "WAVE");
    write(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    write(36, "data");
    view.setUint32(40, data, true);
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    silentSrc = `data:audio/wav;base64,${btoa(binary)}`;
    return silentSrc;
  }

  function armSpeech() {
    const synth = window.speechSynthesis;
    const Utter = window.SpeechSynthesisUtterance;
    if (!synth || !Utter || speechArmed) return;
    speechArmed = true;
    try {
      const utter = new Utter(" ");
      utter.volume = 0;
      utter.rate = 2;
      synth.speak(utter);
    } catch (error) {
      speechArmed = false;
    }
  }

  function unlockAudio() {
    // iOS only allows later clips on the element play() ran on, inside the tap.
    armSpeech();
    if (audioArmed || audioArming) return;
    const audio = clipElement();
    const mine = clipTake;
    let playing;
    try {
      audio.src = silentWav();
      playing = audio.play();
    } catch (error) {
      return;
    }
    audioArming = Promise.resolve(playing).then(() => {
      if (mine !== clipTake) return;
      audioArmed = true;
      audio.pause();
      try { audio.currentTime = 0; } catch (error) { /* not seekable yet */ }
    }, () => {
      if (mine === clipTake) audioArmed = false;
    }).finally(() => {
      if (mine === clipTake) audioArming = null;
    });
  }

  function finishHandle(url) {
    let settled = false;
    let resolveDone;
    const done = new Promise((resolve) => { resolveDone = resolve; });
    return {
      done,
      finish(reason) {
        if (settled) return;
        settled = true;
        if (url) URL.revokeObjectURL(url);
        resolveDone(reason);
      },
    };
  }

  function playBlob(blob) {
    const url = URL.createObjectURL(blob);
    const audio = clipElement();
    const handle = finishHandle(url);
    const settleBegan = beganHandle(handle);
    let closed = false;
    let started = false;
    let live = false;
    handle.stop = () => {
      closed = true;
      if (live) audio.pause();
      live = false;
      settleBegan(false);
      handle.finish("stopped");
    };
    handle.start = () => {
      if (closed || started) return;
      started = true;
      const begin = () => {
        if (closed) return;
        clipTake += 1;
        live = true;
        audio.onended = () => {
          if (!live || closed) return;
          handle.finish("ended");
        };
        audio.onerror = () => {
          if (!live || closed) return;
          settleBegan(false);
          handle.finish("error");
        };
        audio.volume = 1;
        audio.muted = false;
        audio.src = url;
        let playing;
        try { playing = audio.play(); }
        catch (error) {
          live = false;
          settleBegan(false);
          handle.finish("error");
          return;
        }
        if (playing && playing.then) {
          playing.then(() => settleBegan(true), () => {
            if (!live || closed) return;
            settleBegan(false);
            handle.finish("error");
          });
        } else settleBegan(true);
      };
      const ready = audioArming || Promise.resolve();
      ready.then(begin, begin);
    };
    return handle;
  }

  function speechLines(script, ride) {
    const lines = [];
    const add = (value) => {
      const text = String(value || "").trim();
      if (text) lines.push(text);
    };
    const fill = (template, values) => String(template || "").replace(/\{(\w+)\}/g, (_, name) => (
      values[name] == null ? "" : values[name]
    ));
    [
      "whereBare", "samePlace", "lost", "outside", "mood", "talk", "looking", "slow", "silent",
      "booked", "holdingFact", "another", "directOnly", "failed", "offline", "cancelAsk",
    ].forEach((key) => add(script && script[key]));
    const pickup = String((ride && ride.pickupName) || "").trim();
    if (!pickup || pickup === "on this street") add((script && script.whereBare) || "Hi. Where to?");
    else if (/^(near |at |on )/i.test(pickup)) add(`Hi. You're ${pickup}. Where to?`);
    else add(`Hi. You're at ${pickup}. Where to?`);
    if (ride && ride.directMinutes != null && ride.directMinutes !== "") {
      const minutes = duration(ride.directMinutes);
      add(fill(script && script.time, { minutes }));
      add(fill(script && script.straight, { minutes }));
    }
    (ride && ride.options || []).forEach((option) => {
      add(option && option.pitch);
      add(option && option.line);
    });
    add(ride && ride.reason);
    add(ride && ride.riderLine);
    add(ride && ride.remembered);
    add(ride && ride.question);
    add(ride && ride.asked);
    if (ride && ride.driverName) add(fill(script && script.accepted, { driver: ride.driverName }));
    const chosen = String((ride && ride.chosen) || "");
    if (/^straight there$/i.test(chosen)) add("You're going straight there.");
    else if (chosen) {
      const spoken = chosen.indexOf("The ") === 0 ? `the${chosen.slice(3)}` : chosen;
      add(fill(script && script.started, { route: spoken }));
    }
    if (ride && ride.price != null && ride.price !== "") add(fill(script && script.arrived, { price: ride.price }));
    return lines;
  }

  function mountLaunch() {
    if (document.getElementById("launch")) return;
    const here = document.body.classList.contains("stage-page") || document.getElementById("sentence");
    if (!here) return;
    const node = document.createElement("div");
    node.id = "launch";
    node.className = "launch";
    node.innerHTML = '<div class="launch-mark" aria-hidden="true"><svg viewBox="0 0 48 48"><path d="M11.3 35.7C25.5 35.7 18.5 16.2 37.3 16.2" fill="none" stroke="#f2f6f1" stroke-width="3.2" stroke-linecap="round"/><circle cx="11.3" cy="35.7" r="2.5" fill="#f2f6f1"/><circle cx="37.3" cy="16.2" r="2.5" fill="#f2f6f1"/></svg></div><p class="launch-name">The Long Way</p><p class="launch-error" hidden></p><button type="button" class="launch-again" hidden>Try again</button>';
    document.body.appendChild(node);
  }

  function launchReady() {
    const node = document.getElementById("launch");
    if (!node || node.classList.contains("gone")) return;
    const reducedMotion = reduced();
    if (reducedMotion) { node.remove(); return; }
    node.classList.add("gone");
    setTimeout(() => { if (node.parentNode) node.remove(); }, 300);
  }

  function launchFail(again, message) {
    const node = document.getElementById("launch");
    if (!node) return;
    const error = node.querySelector(".launch-error");
    const button = node.querySelector(".launch-again");
    if (error) { error.hidden = false; error.textContent = message || "I can't reach the office."; }
    if (button) {
      button.hidden = false;
      button.onclick = () => { if (again) again(); };
    }
  }

  window.Desk = {
    clean, plain, money, age, clockNow, runId, reduced, strip, duration, extraTime, placeLabel,
    prepareSpeech, speechParts, speechLines, fetchClip, unlockAudio, playBlob, fallbackUtterance,
    mountLaunch, launchReady, launchFail,
  };
})();
