// Timer dock: rest countdown, and interval mode (get ready → work → rest → work…) for timed exercises like the plank.
// Beeps and vibration at the end of each phase, short ticks in the last 3 seconds, screen kept awake while it runs.
import { mmss, esc } from './util.js';
import { st } from './store.js';

const T = { end: 0, total: 0, started: 0, name: '', sub: '', phase: 'rest', onEnd: null, int: null, over: false, wake: null, audio: null, lastTick: 0 };
const $ = id => document.getElementById(id);
const PHASE_LBL = { rest: 'Recupero', work: 'Lavoro', prep: 'Preparati' };

function audioCtx() { try { if (!T.audio) T.audio = new (window.AudioContext || window.webkitAudioContext)(); if (T.audio.state === 'suspended') T.audio.resume(); } catch (e) { } return T.audio; }
function tone(freqs, gap, len, vol) {
  const ctx = audioCtx(); if (!ctx || !st.settings.sound) return;
  freqs.forEach((f, i) => {
    const t = i * gap, o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(vol || 0.35, ctx.currentTime + t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + len); o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + len + 0.02);
  });
}
const beepEnd = () => tone([880, 880, 1320], 0.25, 0.2);         // end of a rest: go
const beepWorkEnd = () => tone([1320, 990, 660], 0.22, 0.2);     // end of a work interval: stop
const beepTick = () => tone([660], 0, 0.08, 0.2);                // last 3 seconds
const buzz = p => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { } };

export async function wakeOn() { try { if (navigator.wakeLock && !T.wake && document.visibilityState === 'visible') { T.wake = await navigator.wakeLock.request('screen'); T.wake.addEventListener('release', () => { T.wake = null; }); } } catch (e) { } }
export function wakeOff() { try { if (T.wake) T.wake.release(); } catch (e) { } T.wake = null; }

/** opts.phase: 'rest' | 'work' | 'prep'; opts.onEnd({elapsed, skipped}) chains the next phase. */
export function startTimer(secs, name, sub, opts = {}) {
  audioCtx();
  T.total = secs; T.started = Date.now(); T.end = T.started + secs * 1000; T.name = name; T.sub = sub || '';
  T.phase = opts.phase || 'rest'; T.onEnd = opts.onEnd || null; T.over = false; T.lastTick = 0;
  const el = $('timer'); el.hidden = false; document.body.classList.add('has-timer');
  el.classList.remove('is-over'); el.classList.toggle('is-work', T.phase === 'work'); el.classList.toggle('is-prep', T.phase === 'prep');
  clearInterval(T.int); T.int = setInterval(tick, 200); tick(); wakeOn();
}
export function stopTimer() {
  clearInterval(T.int); T.int = null; T.end = 0; T.onEnd = null;
  const el = $('timer'); el.hidden = true; el.classList.remove('is-over', 'is-work', 'is-prep'); document.body.classList.remove('has-timer');
}
export function adjust(sec) {
  if (!T.end) return;
  if (sec > 0 && T.over) { T.over = false; T.end = Date.now(); $('timer').classList.remove('is-over'); }
  if (sec < 0 && T.over) return;
  T.end += sec * 1000; T.total = Math.max(1, T.total + sec); tick();
}
/** Ends the current phase now: in interval mode it moves on (a work set is recorded with the time actually held). */
export function skip() {
  if (!T.end) return;
  if (T.onEnd) { const f = T.onEnd; T.onEnd = null; const elapsed = (Date.now() - T.started) / 1000; f({ elapsed, skipped: true }); }
  else stopTimer();
}
export const timerRunning = () => !!T.end;
export const timerPhase = () => T.end ? T.phase : null;

function tick() {
  const left = (T.end - Date.now()) / 1000;
  if (T.onEnd && left > 0 && left <= 3) { const s = Math.ceil(left); if (s !== T.lastTick) { T.lastTick = s; beepTick(); } }
  if (left <= 0 && T.onEnd) {           // interval mode: hand over to the next phase
    const f = T.onEnd; T.onEnd = null;
    if (T.phase === 'work') { beepWorkEnd(); buzz([500]); } else { beepEnd(); buzz([200, 100, 200]); }
    f({ elapsed: (Date.now() - T.started) / 1000, skipped: false });
    return;
  }
  if (left <= 0 && !T.over) { T.over = true; $('timer').classList.add('is-over'); beepEnd(); buzz([350, 150, 350, 150, 350]); }
  $('tTime').textContent = T.over ? '0:00' : mmss(Math.ceil(left));
  $('tLbl').innerHTML = '<b>' + esc(T.name) + '</b>' + (T.over ? 'Recupero finito: vai!' : '<span class="ph">' + PHASE_LBL[T.phase] + '</span> ' + esc(T.sub || mmss(T.total)));
  $('tBar').style.transform = 'scaleX(' + (T.over ? 1 : Math.max(0, left / T.total)) + ')';
  if (T.over && left < -20) stopTimer();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && T.end) { tick(); wakeOn(); } });
