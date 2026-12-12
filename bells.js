(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.TimeBell = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KEY = 'bell_cfg_v1';
  const PIP_INTERVALS = [5, 10, 15, 30, 60];
  const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

  const N = {
    C4: 261.6, E4: 329.6, F4: 349.2, G4: 392,
    E5: 659.3, G5: 784, A5: 880, C6: 1046.5
  };
  const dingDong = (t) => [[N.A5, t, 1.0, 1], [N.E5, t + 0.7, 1.6, 1]];

  const BELLS = {
    chime: {
      label: '학교종 차임',
      seq: [[N.G4, 0, 1.2, 1], [N.E4, 0.7, 1.2, 1], [N.F4, 1.4, 1.2, 1], [N.C4, 2.1, 2.2, 1]]
    },
    dingdong: { label: '딩동', seq: dingDong(0) },
    prelim: { label: '예비령(3회)', seq: [...dingDong(0), ...dingDong(3), ...dingDong(6)] },
    main: { label: '본령(2회)', seq: [...dingDong(0), ...dingDong(3.2)] },
    end: {
      label: '종료령',
      seq: [[N.C6, 0, 0.5, 1], [N.C6, 0.7, 0.5, 1], [N.C6, 1.4, 0.5, 1], [N.A5, 2.2, 2.2, 1]]
    },
    beep: { label: '단음', seq: [[1000, 0, 0.4, 0.8]] },
    pip: {
      label: '시보',
      seq: [[1000, 0, 0.12, 0.8], [1000, 1, 0.12, 0.8], [1000, 2, 0.12, 0.8], [1000, 3, 0.8, 0.9]]
    },
    chimes4: { label: 'chimes4.mp3', file: 'chimes4.mp3', fallback: 'chime' },
    chimes5: { label: 'chimes5.mp3', file: 'chimes5.mp3', fallback: 'dingdong' }
  };

  const DEFAULT_CONFIG = { vol: 0.8, pip: { on: false, interval: 60 }, events: [] };

  function uid() {
    return Math.random().toString(36).slice(2, 9);
  }

  function normalizeTime(value) {
    const m = String(value || '').trim().match(/^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/);
    return m ? `${m[1]}:${m[2]}:${m[3] || '00'}` : null;
  }

  function normalizeDays(value) {
    if (!Array.isArray(value)) return [...ALL_DAYS];
    const days = [...new Set(value.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))];
    return days.length ? days.sort((a, b) => a - b) : [...ALL_DAYS];
  }

  function normalizeEvent(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const time = normalizeTime(raw.time);
    if (!time) return null;
    return {
      id: String(raw.id || uid()).slice(0, 40),
      time,
      bell: Object.prototype.hasOwnProperty.call(BELLS, raw.bell) ? raw.bell : 'dingdong',
      label: String(raw.label || '').slice(0, 100),
      on: raw.on !== false,
      days: normalizeDays(raw.days)
    };
  }

  function normalizeConfig(raw) {
    const input = raw && typeof raw === 'object' ? raw : {};
    const pip = input.pip && typeof input.pip === 'object' ? input.pip : {};
    const interval = Number(pip.interval);
    const vol = Number(input.vol);
    return {
      vol: Number.isFinite(vol) ? Math.min(1, Math.max(0.1, vol)) : DEFAULT_CONFIG.vol,
      pip: {
        on: pip.on === true,
        interval: PIP_INTERVALS.includes(interval) ? interval : 60
      },
      events: (Array.isArray(input.events) ? input.events : [])
        .map(normalizeEvent)
        .filter(Boolean)
        .sort((a, b) => a.time.localeCompare(b.time))
    };
  }

  function loadConfig(storage) {
    try {
      const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
      return normalizeConfig(store ? JSON.parse(store.getItem(KEY)) : null);
    } catch (e) {
      return normalizeConfig(null);
    }
  }

  function saveConfig(config, storage) {
    const normalized = normalizeConfig(config);
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (store) store.setItem(KEY, JSON.stringify(normalized));
    return normalized;
  }

  function timeToSeconds(time) {
    const [h, m, s] = String(time).split(':').map(Number);
    return h * 3600 + m * 60 + (s || 0);
  }

  function eventDate(baseDate, dayOffset, time) {
    const d = new Date(baseDate);
    d.setDate(d.getDate() + dayOffset);
    const [h, m, s] = String(time).split(':').map(Number);
    d.setHours(h, m, s || 0, 0);
    return d;
  }

  function nextOccurrence(config, from) {
    const cfg = normalizeConfig(config);
    const start = new Date(from || Date.now());
    let best = null;

    for (let offset = 0; offset <= 7; offset++) {
      const day = new Date(start);
      day.setDate(day.getDate() + offset);
      for (const event of cfg.events) {
        if (!event.on || !event.days.includes(day.getDay())) continue;
        const at = eventDate(start, offset, event.time);
        if (at > start && (!best || at < best.at)) {
          best = { at, label: event.label || BELLS[event.bell].label, bell: event.bell, kind: 'event' };
        }
      }
    }

    if (cfg.pip.on) {
      const candidate = new Date(start);
      candidate.setSeconds(57, 0);
      if (candidate <= start) candidate.setMinutes(candidate.getMinutes() + 1);
      for (let i = 0; i <= 24 * 60; i++) {
        const boundaryMinute = candidate.getHours() * 60 + candidate.getMinutes() + 1;
        if (boundaryMinute % cfg.pip.interval === 0) {
          if (!best || candidate < best.at) {
            best = { at: new Date(candidate), label: '시보', bell: 'pip', kind: 'pip' };
          }
          break;
        }
        candidate.setMinutes(candidate.getMinutes() + 1);
      }
    }

    return best;
  }

  function createPlayer(options) {
    const opts = options || {};
    let ctx = null;
    const buffers = {};
    const failed = new Set();

    async function ensureContext() {
      if (!ctx) {
        const AudioCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtor) throw new Error('이 브라우저는 Web Audio를 지원하지 않습니다.');
        ctx = new AudioCtor();
      }
      try {
        if (navigator.audioSession) navigator.audioSession.type = 'playback';
      } catch (e) {}
      if (ctx.state === 'suspended') await ctx.resume();
      return ctx;
    }

    function tone(freq, delay, duration, velocity, volume) {
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const gain = ctx.createGain();
      const overtoneGain = ctx.createGain();
      osc.type = 'sine';
      overtone.type = 'sine';
      osc.frequency.value = freq;
      overtone.frequency.value = freq * 2.01;
      overtoneGain.gain.value = 0.25;
      osc.connect(gain);
      overtone.connect(overtoneGain);
      overtoneGain.connect(gain);
      gain.connect(ctx.destination);

      const start = ctx.currentTime + Math.max(0, delay);
      const peak = Math.max(0.0002, 0.4 * velocity * volume);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.start(start);
      overtone.start(start);
      osc.stop(start + duration + 0.05);
      overtone.stop(start + duration + 0.05);
      return () => {
        try { osc.stop(); } catch (e) {}
        try { overtone.stop(); } catch (e) {}
      };
    }

    async function loadFiles() {
      await ensureContext();
      const jobs = Object.entries(BELLS)
        .filter(([key, bell]) => bell.file && !buffers[key])
        .map(async ([key, bell]) => {
          try {
            const response = await fetch(bell.file);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            buffers[key] = await ctx.decodeAudioData(await response.arrayBuffer());
            failed.delete(key);
          } catch (e) {
            failed.add(key);
            if (opts.onFileError) opts.onFileError(key, bell, e);
          }
        });
      await Promise.all(jobs);
      return { failed: [...failed] };
    }

    function schedule(key, volume, delay) {
      if (!ctx) throw new Error('오디오가 아직 준비되지 않았습니다.');
      const bell = BELLS[key] || BELLS.dingdong;
      const vol = Number.isFinite(Number(volume)) ? Number(volume) : DEFAULT_CONFIG.vol;
      const delaySeconds = Math.max(0, Number(delay) || 0);

      if (bell.file && buffers[key]) {
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        source.buffer = buffers[key];
        gain.gain.value = vol;
        source.connect(gain);
        gain.connect(ctx.destination);
        source.start(ctx.currentTime + delaySeconds);
        return {
          usedFallback: false,
          cancel: () => { try { source.stop(); } catch (e) {} }
        };
      }

      const sequenceBell = bell.file ? (BELLS[bell.fallback] || BELLS.dingdong) : bell;
      const cancels = sequenceBell.seq.map(([freq, start, duration, velocity]) =>
        tone(freq, start + delaySeconds, duration, velocity, vol)
      );
      return {
        usedFallback: Boolean(bell.file),
        cancel: () => cancels.forEach((cancel) => cancel())
      };
    }

    async function play(key, volume, delay) {
      await ensureContext();
      const bell = BELLS[key] || BELLS.dingdong;
      if (bell.file && !buffers[key] && !failed.has(key)) await loadFiles();
      return schedule(key, volume, delay);
    }

    async function close() {
      if (ctx && ctx.state !== 'closed') await ctx.close();
      ctx = null;
    }

    return {
      ensureContext,
      loadFiles,
      schedule,
      play,
      close,
      unlockTone: async () => {
        await ensureContext();
        tone(20, 0, 0.05, 0.001, 1);
      },
      failedFiles: () => [...failed]
    };
  }

  return {
    KEY,
    BELLS,
    DEFAULT_CONFIG,
    PIP_INTERVALS,
    ALL_DAYS,
    uid,
    normalizeTime,
    normalizeConfig,
    loadConfig,
    saveConfig,
    timeToSeconds,
    eventDate,
    nextOccurrence,
    createPlayer
  };
});
