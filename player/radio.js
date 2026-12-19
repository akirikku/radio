// Shared engine for the radio pages. Each page sets window.RADIO (labels, FM band,
// now-playing source) and window.STATIONS (written by its resolver script), then loads this.
(() => {
  const C = window.RADIO, L = C.labels;
  const STATIONS = window.STATIONS || [];
  const $ = id => document.getElementById(id);

  /* ---------- Markup ---------- */
  // The guide button sits in the footer; narrow screens move it beside the tuning knob.
  const guideKey = `<span class="key">${L.guide || "Schedule"}</span>`;
  const knobInner = '<div class="rot"><div class="grip"></div><div class="cap"></div><div class="dot"></div></div>';
  document.body.insertAdjacentHTML("afterbegin", `
<div class="receiver off" id="rx">
  <div class="cheek left"></div>
  <div class="face">
    <header class="top">
      <div class="brand"><span class="mark">${L.mark}</span><span class="name">${L.brand}</span></div>
      <div class="model"><span class="label">${L.subtitle} &nbsp;</span><b>${L.model}</b></div>
    </header>

    <div class="dial" id="dial">
      <div class="scale fm" id="fmScale"><span class="unit">FM</span></div>
      <div class="scale am" id="amScale"><span class="unit">AM</span></div>
      <div class="needle" id="needle" style="left:4%"></div>
      <div class="dial-tag native">${L.dialTag}</div>
    </div>

    <div class="main">
      <section class="presets" aria-label="${L.ariaPresets}">
        <div class="presets-head"><span class="label">${L.memory}</span><span class="led green" id="memLed"></span></div>
        <div id="presetList" style="display:contents"></div>
      </section>

      <section class="vfd" aria-live="polite">
        <div class="push">${L.push}</div>
        <div class="freq-row lit-on">
          <span class="band">FM</span>
          <span class="freq glow" id="freq">--.-</span>
          <span class="mhz glow">MHz</span>
        </div>
        <div class="indicators lit-on">
          <span class="ind" id="indStereo">STEREO</span>
          <span class="ind" id="indTuned">${L.tuned}</span>
          <span class="ind amber" id="indScan">${L.scanning}</span>
          <span class="ind amber" id="indMute">${L.mute}</span>
        </div>
        <div class="station lit-on" id="stName" dir="auto">&nbsp;</div>
        <div class="line artist glow lit-on" id="artist"><span>&nbsp;</span></div>
        <div class="line title glow lit-on" id="title"><span>&nbsp;</span></div>
        <div class="art lit-on" id="art"><div class="ph glow" id="artPh"><div>♪<small>${L.noArt}</small></div></div><img id="artImg" alt=""></div>
        <div class="bottom-row lit-on">
          <div>
            <div class="progress glow"><span id="tPos">0:00</span><span class="bar"><i id="bar"></i></span><span id="tLen">0:00</span></div>
            <canvas class="spectrum" id="spec"></canvas>
          </div>
          <div class="signal glow"><span>SIGNAL</span><div class="ladder" id="ladder"></div></div>
        </div>
      </section>

      <section class="controls">
        <div class="btns">
          <div class="sq"><span class="led" id="ledDown"></span><button class="key" id="btnDown" aria-label="${L.ariaDown}">${L.down}</button></div>
          <div class="sq"><span class="led" id="ledScan"></span><button class="key" id="btnScan" aria-label="${L.ariaScan}">${L.scan}</button></div>
          <div class="sq"><span class="led" id="ledUp"></span><button class="key" id="btnUp" aria-label="${L.ariaUp}">${L.up}</button></div>
        </div>
        <div class="knob-wrap tune">
          <div class="knob big" id="tuneKnob" tabindex="0" role="slider" aria-label="${L.ariaTuning}">${knobInner}</div>
          <span class="label">${L.tuning}</span>
        </div>
        ${C.guideZone ? `<button class="guide-btn side">${guideKey}</button>` : ""}
        ${C.clockZone ? `<div class="clock" role="timer" aria-label="${L.ariaClock || ""}">${L.clock ? `<span class="clock-city">${L.clock}</span>` : ""}<span class="clock-time glow" id="clockTime">--:--:--</span></div>` : ""}
      </section>
    </div>

    <footer class="bottom">
      <button class="power" id="btnPower" aria-label="${L.ariaPower}"><span class="key">${L.power}</span><span class="led" id="ledPower"></span><span class="label">${L.powerNote}</span></button>
      <div class="foot-mid">
        ${C.guideZone ? `<button class="guide-btn foot">${guideKey}</button>` : ""}
        <span class="label wide">${L.phones}</span><span class="jack"></span>
        <span class="label wide" id="info" style="min-width:110px"></span>
      </div>
      <div class="knob-wrap" style="flex-direction:row;gap:12px">
        <span class="label">${L.volume}</span>
        <div class="vol-scale" id="volScale">
          <div class="knob small" id="volKnob" tabindex="0" role="slider" aria-label="${L.ariaVolume}" aria-valuemin="0" aria-valuemax="100">${knobInner}</div>
        </div>
      </div>
    </footer>
  </div>
  <div class="cheek right"></div>
</div>
${C.guideZone ? '<section class="guide" id="guide" hidden aria-live="off"></section>' : ""}
<p class="hint">${L.keys}<br>${L.credit}</p>`);
  const rx = $("rx");

  // Stations are spread evenly across the country's FM band like dial presets.
  const { min: F_MIN, max: F_MAX, first: F_FIRST, last: F_LAST } = C.band;
  const freqFor = i => STATIONS.length < 2 ? (F_FIRST + F_LAST) / 2
    : +(F_FIRST + i * ((F_LAST - F_FIRST) / (STATIONS.length - 1))).toFixed(1);
  const pct = f => 4 + 92 * (f - F_MIN) / (F_MAX - F_MIN);

  // Pages share an origin (akirikku.github.io), so each keeps its settings under its own prefix.
  const store = {
    get(k, d) { try { const v = localStorage.getItem(C.id + "." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(C.id + "." + k, JSON.stringify(v)); } catch {} },
  };

  const guide = { open: false, cache: {}, shown: null, about: null }; // program guide (편성표)
  const state = {
    power: false,
    idx: Math.min(store.get("idx", 0), Math.max(0, STATIONS.length - 1)),
    vol: store.get("vol", 0.7),
    muted: false,
    scan: false,
    tuned: false,
    meta: null,
    nowByStation: {},
  };

  /* ---------- Build the dial ---------- */
  const fm = $("fmScale"), am = $("amScale");
  // A wide band has too many numbers for a phone; narrow screens then show every other one.
  const crowded = (F_MAX - F_MIN) / 2 + 1 > 8;
  for (let f = F_MIN; f <= F_MAX + 1e-6; f += 0.2) {
    const whole = Math.abs(f - Math.round(f)) < 1e-6;
    const t = document.createElement("i");
    t.className = "tick" + (whole ? " major" : "");
    t.style.left = (f - F_MIN) / (F_MAX - F_MIN) * 100 + "%";
    t.style.height = whole ? "12px" : "6px";
    fm.appendChild(t);
    if (whole && Math.round(f) % 2 === 0) {
      const n = document.createElement("span");
      n.className = "num" + (crowded && (Math.round(f) - F_MIN) % 4 ? " minor" : "");
      n.textContent = Math.round(f);
      n.style.left = t.style.left;
      fm.appendChild(n);
    }
  }
  [530, 600, 700, 800, 1000, 1200, 1400, 1600].forEach((k, i, a) => {
    const n = document.createElement("span");
    n.className = "num"; n.textContent = k;
    n.style.left = i / (a.length - 1) * 100 + "%";
    am.appendChild(n);
  });
  STATIONS.forEach((s, i) => {
    const m = document.createElement("button");
    m.className = "marker"; m.textContent = i + 1;
    m.title = s.name;
    m.style.left = pct(freqFor(i)) + "%";
    m.addEventListener("click", () => tune(i));
    $("dial").appendChild(m);
  });

  /* ---------- Presets ---------- */
  const presetEls = STATIONS.map((s, i) => {
    const b = document.createElement("button");
    b.className = "preset";
    b.innerHTML = `<span class="led"></span><span class="key">${i + 1}</span><span class="pname"></span>`;
    const name = document.createElement("span");
    name.textContent = s.name; name.dir = "auto";
    const now = document.createElement("span");
    now.className = "pnow"; now.dir = "auto"; now.textContent = freqFor(i).toFixed(1) + " MHz";
    b.querySelector(".pname").append(name, now);
    b.addEventListener("click", () => tune(i));
    $("presetList").appendChild(b);
    return { b, led: b.querySelector(".led"), now };
  });

  /* ---------- Signal ladder ---------- */
  const LADDER = 8;
  const rungs = Array.from({ length: LADDER }, (_, i) => {
    const r = document.createElement("b");
    r.style.height = 5 + i * 3 + "px";
    $("ladder").appendChild(r);
    return r;
  });

  /* ---------- Volume scale ticks ---------- */
  for (let i = 0; i <= 10; i++) {
    const t = document.createElement("i");
    t.style.transform = `rotate(${-135 + i * 27}deg)`;
    $("volScale").appendChild(t);
  }

  /* ---------- Audio ---------- */
  // Streams that send CORS headers play through `wired`, an element feeding Web Audio (real
  // spectrum + level meter). Plain streams play directly; HLS (.m3u8) goes through hls.js and
  // Media Source Extensions, or natively in Safari. Stations marked `cors: false` play through
  // `bare`, an element outside Web Audio, since the browser would silence them in the graph.
  // If CORS breaks before anything has played, every station falls back to `bare` (noGraph).
  let ctx, master, analyser, noiseGain, hls, bare, plain = false, noGraph = false, everPlayed = false;
  let loadTimer, staticTimer;

  function makeAudio(withCors) {
    const a = new Audio();
    if (withCors) a.crossOrigin = "anonymous";
    a.preload = "none";
    a.addEventListener("playing", () => { everPlayed = true; setTuned(true); stopStatic(); });
    a.addEventListener("waiting", () => setTuned(false));
    a.addEventListener("error", onAudioError);
    return a;
  }
  const wired = makeAudio(true);
  let audio = wired;

  // Switch the playing element, silencing the other one.
  function useElement(el) {
    if (el !== audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      audio = el;
    }
    plain = audio !== wired || noGraph;
    applyVolume();
  }

  function ensureGraph() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.connect(ctx.destination);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.78;
      if (!noGraph) {
        const src = ctx.createMediaElementSource(wired);
        src.connect(analyser);
        analyser.connect(master);
      }
      // Tuning static: looped white noise through a band-pass, like between stations.
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buf; noise.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass"; bp.frequency.value = 2200; bp.Q.value = 0.5;
      noiseGain = ctx.createGain(); noiseGain.gain.value = 0;
      noise.connect(bp); bp.connect(noiseGain); noiseGain.connect(master);
      noise.start();
      applyVolume();
    } catch (e) {
      console.warn("Web Audio unavailable", e);
      ctx = null; noGraph = plain = true;
    }
  }

  function onAudioError(e) {
    if (e && e.target !== audio) return; // the element we just switched away from
    if (!state.power || !audio.getAttribute("src")) return;
    if (!plain && !everPlayed && !hls) {
      // Most likely a CORS problem: retry without Web Audio routing.
      console.warn("Stream failed with CORS; retrying in plain mode");
      noGraph = true;
      loadStream();
      return;
    }
    retryStream();
  }
  function retryStream() {
    setTuned(false);
    clearTimeout(loadTimer);
    loadTimer = setTimeout(loadStream, 4000); // stream dropped; try again
  }

  function applyVolume() {
    const v = state.muted ? 0 : state.vol * state.vol; // perceptual curve
    if (master) master.gain.setTargetAtTime(plain ? (state.muted ? 0 : 1) : v, ctx.currentTime, 0.03);
    audio.volume = plain ? v : 1;
    $("indMute").classList.toggle("on", state.muted);
  }

  function startStatic() {
    if (!noiseGain) return;
    clearTimeout(staticTimer);
    noiseGain.gain.setTargetAtTime(0.16, ctx.currentTime, 0.02);
    staticTimer = setTimeout(stopStatic, 3000); // never hiss forever on a slow stream
  }
  function stopStatic() {
    if (!noiseGain) return;
    clearTimeout(staticTimer);
    noiseGain.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
  }

  function stopHls() {
    if (hls) { hls.destroy(); hls = null; }
  }

  // JSONP, for services that answer a script but send no CORS header.
  let jsonpSeq = 0;
  function jsonp(url) {
    return new Promise((resolve, reject) => {
      const name = `__radioJsonp${++jsonpSeq}`, el = document.createElement("script");
      const done = () => { delete window[name]; el.remove(); clearTimeout(timer); };
      const timer = setTimeout(() => { done(); reject(new Error("timeout")); }, 10000);
      window[name] = data => { done(); resolve(data); };
      el.onerror = () => { done(); reject(new Error("load")); };
      el.src = `${url}${url.includes("?") ? "&" : "?"}callback=${name}`;
      document.head.appendChild(el);
    });
  }

  // KBS, MBC and SBS hand out signed stream links that expire, so fetch a fresh one on every tune.
  async function streamUrl(s) {
    if (s.kbs) {
      const r = await fetch(`https://cfpwwwapi.kbs.co.kr/api/v1/landing/live/channel_code/${s.kbs}`, { cache: "no-store" });
      if (!r.ok) throw new Error(r.status);
      const items = (await r.json()).channel_item || [];
      return (items.find(c => c.media_type === "radio") || items[0])?.service_url;
    }
    if (s.mbc) return (await jsonp(`https://sminiplay.imbc.com/aacplay.ashx?agent=webapp&channel=${s.mbc}`)).AACLiveURL;
    if (s.sbsStream) {
      const r = await fetch(`https://apis.sbs.co.kr/play-api/1.0/livestream/${s.sbsStream}?protocol=hls&ssl=Y`, { cache: "no-store" });
      if (!r.ok) throw new Error(r.status);
      return (await r.text()).trim();
    }
    return s.stream;
  }

  let loadSeq = 0;
  async function loadStream() {
    if (!state.power) return;
    const seq = ++loadSeq, s = STATIONS[state.idx];
    stopHls();
    let url;
    try { url = await streamUrl(s); } catch (e) { console.warn("stream", s.name, e); }
    if (seq !== loadSeq || !state.power) return; // tuned elsewhere meanwhile
    if (!url) { retryStream(); return; }
    useElement(s.cors === false || noGraph ? (bare ||= makeAudio(false)) : wired);
    if (/\.m3u8(\?|$)/.test(url) && window.Hls && Hls.isSupported()) {
      hls = new Hls({ liveSyncDurationCount: 3 });
      hls.on(Hls.Events.ERROR, (_, d) => { if (d.fatal) retryStream(); });
      hls.loadSource(url);
      hls.attachMedia(audio);
    } else if (/\.m3u8(\?|$)/.test(url)) {
      audio.src = url; // Safari plays HLS natively
    } else {
      audio.src = url + (url.includes("?") ? "&" : "?") + "nocache=" + Date.now();
    }
    audio.play().catch(err => {
      if (err.name === "NotAllowedError") setPower(false); // autoplay blocked: wait for a click
    });
  }

  function setTuned(on) {
    state.tuned = on;
    $("indTuned").classList.toggle("on", on && state.power);
    $("indStereo").classList.toggle("on", on && state.power);
  }

  /* ---------- Tuning ---------- */
  function tune(i, { fromScan = false } = {}) {
    if (!STATIONS.length) return;
    if (!fromScan && state.scan) setScan(false);
    state.idx = (i + STATIONS.length) % STATIONS.length;
    store.set("idx", state.idx);
    if (!state.power) { setPower(true); return; }
    renderStation();
    setTuned(false);
    ensureGraph();
    startStatic();
    // Debounce so spinning the knob doesn't open a connection per click.
    clearTimeout(loadTimer);
    loadTimer = setTimeout(loadStream, 280);
    refreshCurrent();
  }
  const step = d => tune(state.idx + d);

  function renderStation() {
    const s = STATIONS[state.idx];
    const f = freqFor(state.idx);
    $("needle").style.left = pct(f) + "%";
    $("freq").textContent = f.toFixed(1);
    $("stName").textContent = s.name;
    presetEls.forEach((p, i) => p.led.classList.toggle("lit", state.power && i === state.idx));
    document.querySelectorAll(".marker").forEach((m, i) => m.classList.toggle("active", i === state.idx));
    const cached = state.nowByStation[state.idx];
    showMeta(cached || null, true);
    renderGuide();
  }

  function setPower(on) {
    state.power = on;
    rx.classList.toggle("on", on);
    rx.classList.toggle("off", !on);
    $("ledPower").classList.toggle("lit", on);
    if (on) {
      ensureGraph();
      renderStation();
      startStatic();
      loadStream();
      refreshAll();
    } else {
      setScan(false);
      clearTimeout(loadTimer);
      stopStatic();
      stopHls();
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      setTuned(false);
      presetEls.forEach(p => p.led.classList.remove("lit"));
      document.title = C.title;
      if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
    }
  }

  // SCAN: hop to the next station every few seconds, like auto-tuning.
  let scanTimer;
  function setScan(on) {
    state.scan = on;
    $("ledScan").classList.toggle("lit", on);
    $("indScan").classList.toggle("on", on);
    clearInterval(scanTimer);
    if (on) {
      if (!state.power) setPower(true);
      scanTimer = setInterval(() => tune(state.idx + 1, { fromScan: true }), 10000);
    }
  }

  /* ---------- Now playing ---------- */
  // A source fetches song info for the given station indexes and resolves to
  // { [index]: { key, artist, title, art, ts, len, listeners?, noLookup? } }. ts is when the
  // song started (ms), or null when unknown; len is 0 when unknown. It may return more
  // stations than were asked for. Each station names its source, else the page's default.
  const sourceOf = i => STATIONS[i].source || C.source;
  const nhkGuide = {}; // NHK program guide per area, kept until its current program ends
  // Wrap text in Unicode direction isolates, so Arabic beside Latin (and digits between
  // them) can't reorder each other: "Umm Kulthum · أم كلثوم – 6of Oshof" stays in order.
  const iso = t => /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(t) ? `\u2068${t}\u2069` : t;
  const KST = 9 * 3600e3; // Korea time, UTC+9
  const SOURCES = {
    // asia DREAM radio's station software: one history call per station.
    async asiadream(indexes) {
      const out = {};
      await Promise.all(indexes.map(async i => {
        const s = STATIONS[i];
        if (!s.api || s.serverId == null) return;
        try {
          const r = await fetch(`${s.api}/history/?limit=1&offset=0&server=${s.serverId}`, { cache: "no-store" });
          if (!r.ok) throw new Error(r.status);
          const t = (await r.json()).results?.[0];
          if (!t) { out[i] = null; return; }
          let artist = t.author, title = t.title;
          if ((!artist || !title) && t.metadata) [artist, title] = t.metadata.split(" - ").concat([""]);
          const art = t.img_medium_url || t.img_url;
          out[i] = {
            key: t.metadata || `${artist}|${title}`,
            artist: artist || "", title: title || "",
            art: art && !/default_track_img/.test(art) ? art : null,
            ts: t.ts, len: t.length, listeners: t.n_listeners,
          };
        } catch (e) { console.warn("metadata", s.name, e); }
      }));
      return out;
    },

    // NHK publishes its program guide, not songs: show the program, segment and time slot.
    // NHK WORLD's Japanese service relays Radio 1 from Tokyo, so the Tokyo guide applies.
    // The guide is ~100 KB, so it's fetched again only once the current program has ended.
    async nhk(indexes) {
      const out = {}, now = Date.now();
      await Promise.all(indexes.map(async i => {
        const s = STATIONS[i], area = s.nhkArea || "130";
        const onNow = list => (list || []).find(e => Date.parse(e.startDate) <= now && now < Date.parse(e.endDate));
        try {
          let p = onNow(nhkGuide[area]);
          if (!p) {
            const r = await fetch(`https://api.nhk.jp/r8/pg/now/radio/${area}/now.json`, { cache: "no-store" });
            if (!r.ok) throw new Error(r.status);
            nhkGuide[area] = (await r.json()).r1?.publication;
            p = onNow(nhkGuide[area]);
          }
          if (!p) { out[i] = { key: "off-schedule", artist: "", title: "", art: null, ts: null, len: 0, noLookup: true }; return; }
          const series = p.about?.partOfSeries, logo = series?.logo || series?.eyecatch;
          const ts = Date.parse(p.startDate), artist = series?.name || p.name;
          out[i] = {
            key: p.id || `${p.name}|${p.startDate}`,
            artist, title: p.name !== artist ? p.name : "",
            art: logo?.medium?.url || logo?.main?.url || null, fit: "contain",
            ts, len: Date.parse(p.endDate) - ts, noLookup: true,
          };
        } catch (e) { console.warn("metadata", s.name, e); }
      }));
      return out;
    },

    // Centova Cast stations (Big B Radio): the station's own "now playing" call.
    async centova(indexes) {
      const out = {};
      await Promise.all(indexes.map(async i => {
        const s = STATIONS[i];
        try {
          const r = await fetch(s.rpc, { cache: "no-store" });
          if (!r.ok) throw new Error(r.status);
          const d = (await r.json()).data?.[0], t = d?.track;
          if (!t) { out[i] = null; return; }
          out[i] = {
            key: d.song || `${t.artist}|${t.title}`,
            artist: t.artist || "", title: t.title || "",
            art: t.imageurl && !/nocover/.test(t.imageurl) ? t.imageurl : null,
            ts: t.started ? t.started * 1000 : null, len: 0, listeners: d.listeners,
          };
        } catch (e) { console.warn("metadata", s.name, e); }
      }));
      return out;
    },

    // KBS publishes the program on air, not the song: show its title, host and time slot.
    async kbs(indexes) {
      // Schedule times are "HHMMSSff" in Korea time.
      const at = hhmmss => {
        const k = new Date(Date.now() + KST);
        return Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate(),
          +hhmmss.slice(0, 2), +hhmmss.slice(2, 4), +hhmmss.slice(4, 6)) - KST;
      };
      const out = {};
      await Promise.all(indexes.map(async i => {
        const s = STATIONS[i];
        try {
          const r = await fetch(`https://static.api.kbs.co.kr/mediafactory/v1/schedule/onair_now?rtype=json&local_station_code=00&channel_code=${s.kbs}`, { cache: "no-store" });
          if (!r.ok) throw new Error(r.status);
          const p = (await r.json())[0]?.schedules?.[0];
          if (!p) { // nothing scheduled (overnight): show the channel logo
            out[i] = { key: "off-schedule", artist: "", title: "", art: s.logo || null, fit: "contain", ts: null, len: 0, noLookup: true };
            return;
          }
          let ts = at(p.service_start_time), end = at(p.service_end_time);
          if (ts > Date.now() + 3600e3) ts -= 864e5; // started before midnight KST
          if (end <= ts) end += 864e5;
          out[i] = {
            key: `${p.program_title}|${p.service_start_time}`,
            artist: p.program_title || "", title: p.program_actor ? `${L.host || ""} ${p.program_actor}`.trim() : "",
            // Program images and logos are wide, so fit them inside the square instead of cropping.
            art: p.image_w || s.logo || null, fit: "contain", ts, len: end - ts, slot: true, noLookup: true,
          };
        } catch (e) { console.warn("metadata", s.name, e); }
      }));
      return out;
    },

    // MBC publishes a weekly timetable (see mbcPrograms).
    async mbc(indexes) {
      await loadMbcTable();
      const now = Date.now(), out = {};
      for (const i of indexes) {
        const s = STATIONS[i], items = mbcPrograms(s, -1, 1);
        const cur = items.filter(x => x.start <= now).pop();
        out[i] = cur ? {
          key: `${cur.id}|${cur.start}`, artist: cur.title, title: cur.host ? `${L.host || ""} ${cur.host}`.trim() : "",
          art: cur.img || s.logo || null, fit: "contain",
          ts: cur.start, len: cur.end ? cur.end - cur.start : 0, slot: true, noLookup: true,
        } : stationCard(s);
      }
      return out;
    },

    // SBS reports the program on air and its time slot ("HH:MM", counting past 24:00 after midnight).
    async sbs(indexes) {
      const now = Date.now(), k = new Date(now + KST);
      const midnight = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - KST;
      const minutes = t => { const [h, m] = t.split(":").map(Number); return (h * 60 + m) % 1440; };
      const out = {};
      await Promise.all(indexes.map(async i => {
        const s = STATIONS[i];
        try {
          const r = await fetch(`https://apis.sbs.co.kr/play-api/1.0/onair/channel/${s.sbs}?v_type=2&platform=pcweb&protocol=hls&ssl=Y`, { cache: "no-store" });
          if (!r.ok) throw new Error(r.status);
          const p = (await r.json()).onair?.info;
          if (!p?.title || !p.starttime || !p.endtime) { out[i] = stationCard(s); return; }
          let ts = midnight + minutes(p.starttime) * 60e3;
          if (ts > now + 3600e3) ts -= 864e5; // started before midnight KST
          const len = ((minutes(p.endtime) - minutes(p.starttime) + 1440) % 1440 || 1440) * 60e3;
          out[i] = {
            key: `${p.programid}|${p.starttime}`, artist: p.title, title: "",
            art: p.thumbimg || s.logo || null, fit: "contain", ts, len, slot: true, noLookup: true,
          };
        } catch (e) { console.warn("metadata", s.name, e); }
      }));
      return out;
    },

    // Stations with no program feed a browser may read: show the station's logo and description.
    async logo(indexes) {
      return Object.fromEntries(indexes.map(i => [i, stationCard(STATIONS[i])]));
    },
  };
  // MBC's weekly timetable gives start times for each weekday, every program running until
  // the next one starts. It's ~290 KB, so it's fetched once and kept for a few hours.
  let mbcTable = null;
  async function loadMbcTable() {
    if (mbcTable && Date.now() - mbcTable.at < 6 * 3600e3) return;
    const r = await fetch("https://miniunit.imbc.com/Schedule?rtype=json");
    if (!r.ok) throw new Error(r.status);
    mbcTable = { at: Date.now(), programs: (await r.json()).Programs || [] };
  }
  // The station's programs from day `from` to day `to` (0 = today in Korea), in order.
  function mbcPrograms(s, from, to) {
    const k = new Date(Date.now() + KST);
    const midnight = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - KST;
    const items = [];
    for (let d = from; d <= to + 1; d++) { // one day extra, so the last program has an end
      const weekday = "일월화수목금토"[(((k.getUTCDay() + d) % 7) + 7) % 7];
      for (const p of mbcTable.programs) {
        if (p.Channel !== s.mbcSchedule || p.LiveDays !== weekday) continue;
        const start = midnight + d * 864e5 + (+p.StartTime.slice(0, 2) * 60 + +p.StartTime.slice(2, 4)) * 60e3;
        if (!items.some(x => x.start === start)) items.push({
          id: p.BroadCastID, start, title: p.ProgramTitle || "", host: p.DJ || "",
          img: p.HDPicture || p.Picture || null,
        });
      }
    }
    items.sort((a, b) => a.start - b.start);
    items.forEach((x, i) => { x.end = items[i + 1]?.start || 0; });
    return items.filter(x => x.end && x.start < midnight + (to + 1) * 864e5);
  }
  function stationCard(s) {
    return { key: "station", artist: s.tagline || "", title: "", art: s.logo || null, fit: "contain", ts: null, len: 0, noLookup: true };
  }

  /* ---------- Clock ---------- */
  // A digital clock under the tuning knob, in the stations' home time zone (C.clockZone).
  if (C.clockZone) {
    const clockFmt = new Intl.DateTimeFormat("en-GB", { timeZone: C.clockZone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
    const tickClock = () => { $("clockTime").textContent = clockFmt.format(Date.now()); };
    tickClock();
    setInterval(tickClock, 250); // 4× a second, so it never skips or lags a second
  }

  /* ---------- Program guide (편성표) ---------- */
  // For stations whose broadcaster publishes a timetable a browser may read. Each program shows
  // in the listener's own time zone, with the broadcaster's (C.guideZone) beside it.
  const GUIDES = {
    async kbs(s) {
      const day = d => new Date(Date.now() + KST + d * 864e5).toISOString().slice(0, 10).replace(/-/g, "");
      const r = await fetch(`https://static.api.kbs.co.kr/mediafactory/v1/schedule/weekly?rtype=json&local_station_code=00&channel_code=${s.kbs}&program_planned_date_from=${day(-1)}&program_planned_date_to=${day(1)}`);
      if (!r.ok) throw new Error(r.status);
      // service_date is the calendar day in Korea; times are "HHMMSSff".
      const at = (d, hm) => Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +hm.slice(0, 2), +hm.slice(2, 4)) - KST;
      const seen = new Set();
      return (await r.json()).flatMap(d => d.schedules || []).map(p => {
        const start = at(p.service_date, p.service_start_time);
        let end = at(p.service_date, p.service_end_time);
        if (end <= start) end += 864e5;
        return { start, end, title: p.program_title || "", host: p.program_actor || "", about: p.program_intention || "" };
      }).filter(x => !seen.has(x.start) && seen.add(x.start)).sort((a, b) => a.start - b.start);
    },
    async mbc(s) { await loadMbcTable(); return mbcPrograms(s, -1, 1); },
  };
  const esc = v => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const zoneName = (zone, ms) => new Intl.DateTimeFormat([], { timeZone: zone, timeZoneName: "short" })
    .formatToParts(ms).find(x => x.type === "timeZoneName")?.value || "";
  const homeTime = ms => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("ko-KR", { timeZone: C.guideZone, weekday: "short",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(ms).map(x => [x.type, x.value]));
    return `${parts.weekday} ${parts.hour}:${parts.minute}`;
  };
  const localDay = ms => new Date(ms).toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" });

  async function programsFor(i) {
    const s = STATIONS[i], get = GUIDES[sourceOf(i)];
    if (!get) return null;
    const c = guide.cache[i];
    if (c && Date.now() - c.at < 30 * 60e3) return c.items;
    const items = await get(s);
    guide.cache[i] = { at: Date.now(), items };
    return items;
  }

  async function renderGuide() {
    const el = $("guide");
    if (!el || !guide.open) return;
    const i = state.idx, s = STATIONS[i], now = Date.now();
    let items;
    try { items = await programsFor(i); } catch (e) { console.warn("guide", s.name, e); items = undefined; }
    if (i !== state.idx || !guide.open) return; // retuned or closed meanwhile
    const head = `<div class="g-head"><h2>${L.guide || "Schedule"} · ${esc(s.name)}</h2>
      <button class="g-close" id="gClose" aria-label="Close">✕</button></div>`;
    const cols = `<div class="g-cols"><span>${L.yourTime || "Your time"} · ${esc(zoneName(undefined, now))}</span>
      <span>${L.homeTime || C.guideZone}</span><span>${L.program || "Program"}</span></div>`;
    let body;
    if (items === undefined) body = `<p class="g-none">${L.guideError || "Couldn't load the schedule."}</p>`;
    else if (items === null) {
      // No timetable: show the program on air, if the station reports one.
      const m = state.nowByStation[i];
      body = (m && m.slot ? row({ start: m.ts, end: m.ts + m.len, title: m.artist, host: "" }, now, -1) : "")
        + `<p class="g-none">${L.noGuide || "This station publishes no schedule."}</p>`;
    } else {
      const shown = items.filter(x => x.end > now - 2 * 3600e3 && x.start < now + 24 * 3600e3);
      let day = "";
      body = shown.map((x, n) => {
        const d = localDay(x.start), sep = d !== day ? `<div class="g-day">${esc(d)}</div>` : "";
        day = d;
        return sep + row(x, now, n);
      }).join("") || `<p class="g-none">${L.noGuide || "No programs listed."}</p>`;
      guide.shown = shown;
    }
    const list = el.querySelector(".g-list"), keepScroll = list && el.dataset.station === String(i) ? list.scrollTop : null;
    el.innerHTML = head + cols + `<div class="g-list">${body}</div>`;
    el.dataset.station = i;
    const newList = el.querySelector(".g-list");
    if (keepScroll != null) newList.scrollTop = keepScroll;
    else {
      // Scroll ON AIR into view with the program before it, just below the sticky day heading.
      const cur = newList.querySelector(".now");
      if (cur) {
        const prev = cur.previousElementSibling, anchor = prev?.classList.contains("g-row") ? prev : cur;
        const dayH = newList.querySelector(".g-day")?.offsetHeight || 0;
        newList.scrollTop += anchor.getBoundingClientRect().top - newList.getBoundingClientRect().top - dayH;
      }
    }
  }
  function row(x, now, n) {
    const on = x.start <= now && now < x.end, past = x.end <= now;
    const host = x.host ? `<small>${esc(`${L.host || ""} ${x.host}`.trim())}</small>` : "";
    const bar = on ? `<span class="g-bar"><i style="width:${((now - x.start) / (x.end - x.start) * 100).toFixed(1)}%"></i></span>` : "";
    const about = guide.about === `${state.idx}|${x.start}` && x.about ? `<span class="g-about">${esc(x.about)}</span>` : "";
    return `<div class="g-row${on ? " now" : past ? " past" : ""}${x.about ? " has-about" : ""}" data-n="${n}">
      <span class="g-local">${esc(localTime(x.start))}</span><span class="g-home">${esc(homeTime(x.start))}</span>
      <span class="g-prog"><b>${esc(x.title)}</b>${on ? `<em class="g-onair">${L.onAir || "ON AIR"}</em>` : ""}${host}${bar}${about}</span></div>`;
  }
  function setGuide(open) {
    const el = $("guide");
    if (!el) return;
    guide.open = open;
    el.hidden = !open;
    document.querySelectorAll(".guide-btn").forEach(b => b.classList.toggle("lit", open));
    if (open) { delete el.dataset.station; renderGuide().then(() => el.scrollIntoView({ behavior: "smooth", block: "nearest" })); }
  }
  if (C.guideZone) {
    document.querySelectorAll(".guide-btn").forEach(b => b.addEventListener("click", () => setGuide(!guide.open)));
    $("guide").addEventListener("click", e => {
      if (e.target.closest("#gClose")) { setGuide(false); return; }
      const r = e.target.closest(".g-row.has-about");
      if (!r || !guide.shown) return;
      const k = `${state.idx}|${guide.shown[+r.dataset.n].start}`;
      guide.about = guide.about === k ? null : k;
      renderGuide();
    });
    setInterval(renderGuide, 30e3); // move the ON AIR mark along
  }

  // LISTEN.moe pushes each new song over a WebSocket, so keep one socket per station open
  // and report straight away; a poll just returns the latest song.
  const moe = {};
  SOURCES.listenmoe = async function (indexes) {
    const out = {};
    for (const i of indexes) {
      if (!moe[i]) moeConnect(i);
      if (moe[i].meta) out[i] = moe[i].meta;
    }
    return out;
  };
  function moeConnect(i) {
    const s = STATIONS[i], c = moe[i] = moe[i] || {};
    const ws = c.ws = new WebSocket(s.gateway);
    ws.onmessage = e => {
      const { op, d } = JSON.parse(e.data);
      if (op === 0) { clearInterval(c.beat); c.beat = setInterval(() => ws.readyState === 1 && ws.send('{"op":9}'), d.heartbeat); }
      if (op !== 1 || !d.song) return;
      const t = d.song, al = (t.albums || []).find(a => a.image);
      // Show Hangul with the romanization alongside, e.g. "헤이즈 (Heize)".
      const both = (a, b) => b && b !== a ? `${a} (${b})` : a;
      c.meta = {
        key: `${t.id}|${d.startTime}`,
        artist: (t.artists || []).map(a => both(a.name, a.nameRomaji)).join(", "),
        title: both(t.title, t.titleRomaji),
        art: al ? `https://cdn.listen.moe/covers/${encodeURIComponent(al.image)}` : null,
        ts: Date.parse(d.startTime) || null, len: (t.duration || 0) * 1000, listeners: d.listeners,
      };
      applyMetas({ [i]: c.meta });
    };
    ws.onclose = () => { clearInterval(c.beat); c.ws = null; setTimeout(() => moeConnect(i), 5000); };
  }

  // Cover art for songs whose station sends none: ask the iTunes Search API (CORS-open).
  // Only accept a hit whose artist resembles ours, so a shared song title can't pull in a stranger.
  const artCache = new Map();
  const norm = t => t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();
  function itunes(entity, term, artist) {
    const key = `${entity}|${term}`;
    if (!artCache.has(key)) {
      const want = norm(artist);
      artCache.set(key, fetch(`https://itunes.apple.com/search?entity=${entity}&limit=5&term=${encodeURIComponent(term)}`)
        .then(r => r.ok ? r.json() : { results: [] })
        .then(d => {
          const hit = d.results.find(x => {
            const a = norm(x.artistName || "");
            return a && (a.includes(want) || want.includes(a) || a.split(" ")[0] === want.split(" ")[0]);
          });
          return hit ? hit.artworkUrl100.replace("100x100bb", "600x600bb") : null;
        })
        .catch(() => null));
    }
    return artCache.get(key);
  }
  function findArt(m) {
    if (!m.artist || !m.title) return Promise.resolve(null);
    return itunes("song", `${m.artist} ${m.title}`, m.artist);
  }

  let lastPoll = 0;
  async function refresh(indexes) {
    if (indexes.includes(state.idx)) lastPoll = Date.now();
    const bySource = {};
    indexes.forEach(i => (bySource[sourceOf(i)] ||= []).push(i));
    const results = await Promise.all(Object.entries(bySource).map(([name, ix]) =>
      SOURCES[name](ix).catch(e => { console.warn("metadata", name, e); return {}; })));
    applyMetas(Object.assign({}, ...results));
  }
  function applyMetas(metas) {
    for (const i of Object.keys(metas)) {
      const m = metas[i], prev = state.nowByStation[i];
      if (m && !m.art && prev && prev.key === m.key) m.art = prev.art; // keep art found earlier
      state.nowByStation[i] = m;
      updatePresetCaption(+i);
      if (m && !m.art && !m.noLookup) findArt(m).then(url => {
        if (!url) return;
        m.art = url;
        if (state.meta === m) { showArt(m); updateMediaSession(); }
      });
    }
    if (state.power && state.idx in metas) showMeta(metas[state.idx]);
  }
  const refreshCurrent = () => refresh([state.idx]);
  const refreshAll = () => refresh(STATIONS.map((_, i) => i));

  function updatePresetCaption(i) {
    const m = state.nowByStation[i];
    const now = m ? [m.artist, m.title].filter(Boolean).map(iso).join(" – ") : "";
    presetEls[i].now.textContent = now || freqFor(i).toFixed(1) + " MHz";
    presetEls[i].b.title = now ? `${STATIONS[i].name}\n${now}` : STATIONS[i].name;
  }

  function setLine(el, text, animate) {
    const span = el.querySelector("span");
    if (span.textContent === text && !animate) return;
    span.textContent = text || " ";
    // Arabic (or Hebrew) text reads right to left: align it right and scroll it rightwards.
    const rtl = /^[^\p{L}]*[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/u.test(text || "");
    el.dir = rtl ? "rtl" : "ltr";
    el.classList.remove("scroll", "swap");
    void el.offsetWidth;
    if (animate) el.classList.add("swap");
    requestAnimationFrame(() => {
      const over = span.scrollWidth - el.clientWidth;
      if (over > 4) {
        el.style.setProperty("--dist", (rtl ? 1 : -1) * (over + 20) + "px");
        el.style.setProperty("--dur", Math.max(8, over / 25) + "s");
        el.classList.add("scroll");
      }
    });
  }

  function showMeta(m, force) {
    const prevKey = state.meta && state.meta.key;
    state.meta = m;
    const changed = force || !m || m.key !== prevKey;
    if (changed) {
      setLine($("artist"), m ? m.artist : "", true);
      setLine($("title"), m ? m.title : "", true);
      updateMediaSession();
    }
    showArt(m);
    // Footer: listener count when the source has one, otherwise the station's slogan.
    const tagline = (STATIONS[state.idx].tagline || "").replace(/^'|'$/g, "");
    $("info").textContent = m && m.listeners ? L.listening(m.listeners) : tagline;
    tickProgress();
  }

  function showArt(m) {
    const img = $("artImg"), src = (m && m.art) || "";
    if (img.dataset.src === src) return; // already showing (or loading) this one
    img.dataset.src = src;
    img.classList.toggle("contain", !!m && m.fit === "contain");
    img.classList.remove("show");
    $("artPh").style.display = "";
    if (!src) return;
    img.onload = () => { if (img.dataset.src === src) { img.classList.add("show"); $("artPh").style.display = "none"; } };
    img.src = src;
  }

  const localTime = ms => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const fmt = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  function tickProgress() {
    const m = state.meta;
    if (!m || !m.len || m.ts == null) {
      $("bar").style.width = "0"; $("tPos").textContent = "-:--";
      $("tLen").textContent = m && m.len ? fmt(m.len) : "-:--";
      return;
    }
    const pos = Math.min(Date.now() - m.ts, m.len);
    $("bar").style.width = (pos / m.len * 100) + "%";
    // A program shows its time slot in the listener's own time zone; a song its elapsed time.
    $("tPos").textContent = m.slot ? localTime(m.ts) : fmt(pos);
    $("tLen").textContent = m.slot ? localTime(m.ts + m.len) : fmt(m.len);
  }

  function updateMediaSession() {
    const s = STATIONS[state.idx], m = state.meta;
    if (state.power) document.title = m ? `♪ ${m.artist} – ${m.title} · ${s.name}` : `${s.name} · ${C.title}`;
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: m ? m.title : s.name,
      artist: m ? m.artist : L.fallbackArtist,
      album: `${s.name} · FM ${freqFor(state.idx).toFixed(1)}`,
      artwork: m && m.art ? [{ src: m.art }] : [],
    });
    navigator.mediaSession.playbackState = state.power ? "playing" : "paused";
  }
  if ("mediaSession" in navigator) {
    const ms = navigator.mediaSession;
    ms.setActionHandler("play", () => setPower(true));
    ms.setActionHandler("pause", () => setPower(false));
    ms.setActionHandler("stop", () => setPower(false));
    ms.setActionHandler("nexttrack", () => step(1));
    ms.setActionHandler("previoustrack", () => step(-1));
  }

  // Poll the current station often (and sooner when a track should have ended),
  // the other presets occasionally for their captions.
  setInterval(() => {
    if (!state.power) return;
    tickProgress();
    const m = state.meta;
    const overdue = m && m.len && m.ts != null && Date.now() - m.ts > m.len;
    if (Date.now() - lastPoll > (overdue ? 4000 : 10000)) refreshCurrent();
  }, 1000);
  setInterval(() => { if (state.power && !document.hidden) refreshAll(); }, 60000);

  /* ---------- Spectrum + signal meter ---------- */
  const cv = $("spec"), g = cv.getContext("2d");
  let freqData, timeData, fakePhase = 0;
  function draw() {
    requestAnimationFrame(draw);
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const BARS = Math.max(16, Math.floor(w / 9));
    const live = state.power && state.tuned && !audio.paused;
    let levels = new Array(BARS).fill(0), rms = 0;
    if (live && analyser && !plain) {
      freqData = freqData || new Uint8Array(analyser.frequencyBinCount);
      timeData = timeData || new Uint8Array(analyser.fftSize);
      analyser.getByteFrequencyData(freqData);
      analyser.getByteTimeDomainData(timeData);
      // Log-spaced bins so bass doesn't hog the display.
      const n = freqData.length;
      for (let b = 0; b < BARS; b++) {
        const lo = Math.floor(Math.pow(n * 0.7, b / BARS)), hi = Math.max(lo + 1, Math.floor(Math.pow(n * 0.7, (b + 1) / BARS)));
        let sum = 0; for (let k = lo; k < hi; k++) sum += freqData[k];
        levels[b] = sum / (hi - lo) / 255;
      }
      let acc = 0; for (const v of timeData) { const x = (v - 128) / 128; acc += x * x; }
      rms = Math.min(1, Math.sqrt(acc / timeData.length) * 5);
    } else if (live) {
      fakePhase += 0.08; // plain mode: no analyser, so animate tastefully
      for (let b = 0; b < BARS; b++) levels[b] = 0.25 + 0.25 * Math.sin(fakePhase + b * 0.6) * Math.sin(fakePhase * 0.37 + b);
      rms = 0.6 + 0.2 * Math.sin(fakePhase);
    }
    const bw = w / BARS, seg = 3, gap = 1;
    for (let b = 0; b < BARS; b++) {
      const x = b * bw + 1;
      const segs = Math.floor(h / (seg + gap));
      const litN = Math.round(levels[b] * segs);
      for (let s = 0; s < segs; s++) {
        const y = h - (s + 1) * (seg + gap);
        const on = s < litN && state.power;
        g.fillStyle = on ? "#6ff3e4" : "rgba(111,243,228,.09)";
        g.shadowColor = on ? "rgba(111,243,228,.8)" : "transparent";
        g.shadowBlur = on ? 4 : 0;
        g.fillRect(x, y, bw - 3, seg);
      }
    }
    const litR = !state.power ? 0 : state.tuned ? Math.max(2, Math.round(rms * LADDER)) : 1;
    rungs.forEach((r, i) => { r.classList.toggle("on", i < litR); r.classList.toggle("hot", i >= LADDER - 2); });
  }
  requestAnimationFrame(draw);

  /* ---------- Knobs ---------- */
  function knob(el, { onDrag, onWheel, onKey }) {
    let last = null;
    el.addEventListener("pointerdown", e => { el.setPointerCapture(e.pointerId); last = { x: e.clientX, y: e.clientY }; e.preventDefault(); });
    el.addEventListener("pointermove", e => {
      if (!last) return;
      const d = (e.clientX - last.x) - (e.clientY - last.y);
      last = { x: e.clientX, y: e.clientY };
      onDrag(d);
    });
    const end = () => { last = null; };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("wheel", e => { e.preventDefault(); onWheel(e.deltaY < 0 ? 1 : -1); }, { passive: false });
    el.addEventListener("keydown", e => { if (onKey(e)) { e.preventDefault(); e.stopPropagation(); } });
  }

  // Tuning knob: free spinning; every 45px of drag (or a wheel notch) moves one station.
  const tuneRot = $("tuneKnob").querySelector(".rot");
  let tuneAngle = 0, tuneAcc = 0, wheelAt = 0;
  const spin = deg => { tuneAngle += deg; tuneRot.style.transform = `rotate(${tuneAngle}deg)`; };
  knob($("tuneKnob"), {
    onDrag(d) {
      spin(d * 1.4);
      tuneAcc += d;
      if (Math.abs(tuneAcc) >= 45) { step(Math.sign(tuneAcc)); tuneAcc = 0; }
    },
    onWheel(dir) {
      if (Date.now() - wheelAt < 160) return;
      wheelAt = Date.now(); spin(dir * 40); step(dir);
    },
    onKey(e) {
      const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (!d) return false;
      spin(d * 40); step(d); return true;
    },
  });

  const volRot = $("volKnob").querySelector(".rot");
  function setVol(v) {
    state.vol = Math.min(1, Math.max(0, v));
    if (state.muted && v > 0) state.muted = false;
    store.set("vol", state.vol);
    volRot.style.transform = `rotate(${-135 + 270 * state.vol}deg)`;
    $("volKnob").setAttribute("aria-valuenow", Math.round(state.vol * 100));
    applyVolume();
  }
  knob($("volKnob"), {
    onDrag: d => setVol(state.vol + d / 200),
    onWheel: dir => setVol(state.vol + dir * 0.05),
    onKey(e) {
      const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (!d) return false;
      setVol(state.vol + d * 0.05); return true;
    },
  });
  setVol(state.vol);

  /* ---------- Buttons + keyboard ---------- */
  const flash = id => { const l = $(id); l.classList.add("lit"); setTimeout(() => l.classList.remove("lit"), 180); };
  $("btnUp").addEventListener("click", () => { flash("ledUp"); step(1); });
  $("btnDown").addEventListener("click", () => { flash("ledDown"); step(-1); });
  $("btnScan").addEventListener("click", () => setScan(!state.scan));
  $("btnPower").addEventListener("click", () => setPower(!state.power));

  const press = el => { el.classList.add("pressed"); setTimeout(() => el.classList.remove("pressed"), 120); };
  document.addEventListener("keydown", e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= STATIONS.length) { press(presetEls[n - 1].b.querySelector(".key")); tune(n - 1); return; }
    switch (e.key) {
      case "ArrowRight": flash("ledUp"); spin(40); step(1); break;
      case "ArrowLeft": flash("ledDown"); spin(-40); step(-1); break;
      case "ArrowUp": setVol(state.vol + 0.05); break;
      case "ArrowDown": setVol(state.vol - 0.05); break;
      case "s": case "S": setScan(!state.scan); break;
      case "g": case "G": if (C.guideZone) setGuide(!guide.open); break;
      case "m": case "M": state.muted = !state.muted; applyVolume(); break;
      case " ": if (e.target.tagName === "BUTTON") return; setPower(!state.power); break;
      default: return;
    }
    e.preventDefault();
  });

  /* ---------- Init ---------- */
  if (!STATIONS.length) {
    $("stName").textContent = L.noStations;
  } else {
    renderStation();
    refreshAll(); // fill preset captions even while off
  }
})();
