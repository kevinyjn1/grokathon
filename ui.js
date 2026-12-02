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

  const VOICE_ID = "ara";
  const VOICE_LANGUAGE = "en";
  const SPEECH_BRACKET = /\[(long-pause|pause|laugh|chuckle|giggle|cry|sigh|breath|inhale|exhale|tsk|tongue-click|lip-smack|hum-tune)\]/gi;
  const SPEECH_WRAP = /<\/?(whisper|soft|loud|emphasis|build-intensity|decrease-intensity|slow|fast|higher-pitch|lower-pitch|singing|sing-song)>/gi;
  const clipCache = new Map();
  let audioCtx = null;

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
    if (text.length <= 15000) return [text];
    const parts = [];
    let rest = text;
    while (rest) {
      if (rest.length <= 15000) {
        parts.push(rest);
        break;
      }
      let cut = rest.lastIndexOf("\n\n", 15000);
      if (cut < 500) cut = rest.lastIndexOf(". ", 15000);
      if (cut < 500) cut = rest.lastIndexOf(" ", 15000);
      if (cut < 1) cut = 15000;
      else if (rest.charAt(cut) === ".") cut += 1;
      const piece = rest.slice(0, cut).trim();
      if (piece) parts.push(piece);
      rest = rest.slice(cut).trim();
    }
    return parts;
  }

  function fetchClip(text) {
    const key = `${VOICE_ID}\n${VOICE_LANGUAGE}\n${text}`;
    const hit = clipCache.get(key);
    if (hit) return hit;
    const job = fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ text, voice_id: VOICE_ID, language: VOICE_LANGUAGE }),
    }).then((response) => {
      if (!response.ok) throw new Error("TTS request failed");
      return response.blob();
    }).catch((error) => {
      clipCache.delete(key);
      throw error;
    });
    if (clipCache.size > 40) clipCache.delete(clipCache.keys().next().value);
    clipCache.set(key, job);
    return job;
  }

  function audioContext() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) {
      try { audioCtx = new Ctx(); }
      catch (error) { return null; }
    }
    return audioCtx;
  }

  function unlockAudio() {
    const ctx = audioContext();
    if (ctx && ctx.state === "suspended") ctx.resume();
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

  function playWithElement(blob) {
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    const handle = finishHandle(url);
    let closed = false;
    let started = false;
    audio.addEventListener("ended", () => handle.finish("ended"));
    audio.addEventListener("error", () => { if (started) handle.finish("error"); });
    handle.stop = () => {
      closed = true;
      audio.pause();
      handle.finish("stopped");
    };
    handle.start = () => {
      if (closed || started) return;
      started = true;
      const playing = audio.play();
      if (playing && playing.catch) playing.catch(() => handle.finish("error"));
    };
    return handle;
  }

  function startBuffer(ctx, buffer) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    const handle = finishHandle("");
    let closed = false;
    let started = false;
    source.onended = () => handle.finish("ended");
    handle.stop = () => {
      closed = true;
      source.onended = null;
      if (started) {
        try { source.stop(); } catch (error) { /* already stopped */ }
      }
      handle.finish("stopped");
    };
    handle.start = () => {
      if (closed || started) return;
      started = true;
      const begin = () => {
        if (closed) return;
        try { source.start(); } catch (error) { handle.finish("error"); }
      };
      if (ctx.state === "suspended") {
        const resumed = ctx.resume();
        if (resumed && resumed.then) resumed.then(begin, begin);
        else begin();
      } else begin();
    };
    return handle;
  }

  function playBlob(blob) {
    unlockAudio();
    const ctx = audioContext();
    if (!ctx) return Promise.resolve(playWithElement(blob));
    return blob.arrayBuffer().then((raw) => ctx.decodeAudioData(raw.slice(0))).then((buffer) => startBuffer(ctx, buffer)).catch(() => playWithElement(blob));
  }

  window.Desk = {
    clean, money, age, clockNow, runId, reduced, strip,
    prepareSpeech, speechParts, fetchClip, unlockAudio, playBlob,
  };
})();
