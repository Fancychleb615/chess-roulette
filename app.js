// Chess Roulette: UI, wheel, bot, online play (Photon) and Stockfish review.
{
const E = window.CR, CFG = window.CR_CONFIG || {};
const $ = id => document.getElementById(id);
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟', f: '♛', a: '♝' };
const glyph = t => (t === 'd' ? '🦆' : GLYPH[t] + '︎');
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
};
const ss = {
  get(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
  del(k) { try { sessionStorage.removeItem(k); } catch (e) { /* ignore */ } },
};
const pick = a => a[Math.floor(Math.random() * a.length)];

/* ---------- Elo ratings (kept in this browser) ---------- */
// Two separate ratings: "two" for two-player games, "four" for four-player chess.
const RATING = { two: { key: 'cr.elo', col: 'players' }, four: { key: 'cr.elo4', col: 'players4' } };
const makeElo = b => {
  const self = {
    get() { return Object.assign({ r: 1200, n: 0, w: 0, l: 0, d: 0 }, store.get(RATING[b].key, {}) || {}); },
    // One game against one or more opponents: [{ r: their rating, s: 1 ahead of them, 0.5 level, 0 behind }].
    // Every opponent counts as a small game, and the average decides the change.
    applyAll(res) {
      const e = self.get();
      const K = e.n < 10 ? 40 : 24;
      const avg = res.reduce((t, x) => t + x.s - 1 / (1 + 10 ** ((x.r - e.r) / 400)), 0) / res.length;
      const delta = Math.round(K * avg), worst = Math.min(...res.map(x => x.s));
      e.r = Math.max(100, e.r + delta); e.n++;
      if (worst === 1) e.w++; else if (worst === 0) e.l++; else e.d++;
      store.set(RATING[b].key, e);
      lb.push(b, e);
      return delta;
    },
    apply: (score, opp) => self.applyAll([{ r: opp, s: score }]),
  };
  return self;
};
const elo = makeElo('two'), elo4 = makeElo('four');
const signed = d => (d >= 0 ? '+' : '') + d;

/* ---------- shared leaderboard (Firebase) ---------- */
// Each browser signs in anonymously and owns one row in "players" and one in "players4". Security rules
// (firestore.rules) only let a player change their own row by one game at a time.
const lb = (() => {
  const cfg = CFG.firebase;
  let db = null, uid = null, signedIn = null;
  const ready = {};
  const enabled = () => !/(^|\.)localhost$|^127\./.test(location.hostname) && !!(cfg && cfg.apiKey && cfg.projectId && window.firebase);
  const ref = b => db.collection(RATING[b].col).doc(uid);
  function mirror(b, d) {
    store.set(RATING[b].key, { r: d.r, n: d.n, w: d.w, l: d.l, d: d.d });
    setWho();
  }
  function signIn() {
    if (signedIn) return signedIn;
    signedIn = (async () => {
      if (!firebase.apps.length) firebase.initializeApp(cfg);
      const auth = firebase.auth();
      const user = await new Promise(res => { const off = auth.onAuthStateChanged(u => { off(); res(u); }); });
      uid = (user || (await auth.signInAnonymously()).user).uid;
      db = firebase.firestore();
    })();
    signedIn.catch(() => { signedIn = null; });
    return signedIn;
  }
  // Resolves to true once my row exists. With create = false a missing row is left missing.
  function init(b, create) {
    if (!enabled()) return Promise.resolve(false);
    if (ready[b]) return ready[b];
    const p = (async () => {
      await signIn();
      let snap = await ref(b).get();
      if (!snap.exists) {
        if (!create) { delete ready[b]; return false; }
        await ref(b).set({ name: myName, r: 1200, n: 0, w: 0, l: 0, d: 0, t: firebase.firestore.FieldValue.serverTimestamp() });
        snap = await ref(b).get();
      }
      const d = snap.data();
      mirror(b, d);
      if (d.name !== myName) ref(b).update({ name: myName }).catch(() => {});
      return true;
    })().catch(err => { console.warn('Leaderboard unavailable', err); delete ready[b]; return false; });
    ready[b] = p;
    return p;
  }
  async function push(b, e) {
    if (!(await init(b, true))) return;
    try {
      await ref(b).update({ name: myName, r: e.r, n: e.n, w: e.w, l: e.l, d: e.d, t: firebase.firestore.FieldValue.serverTimestamp() });
    } catch (err) {
      // Rejected (for example two results too close together): fall back to what the server has.
      console.warn('Rating not saved', err);
      try { mirror(b, (await ref(b).get()).data()); } catch (e2) { /* offline */ }
    }
  }
  let nameT = null;
  function rename() {
    clearTimeout(nameT);
    nameT = setTimeout(async () => { for (const b in RATING) if (await init(b, b === 'two')) ref(b).update({ name: myName }).catch(() => {}); }, 800);
  }
  async function top(b) {
    if (!enabled()) return null;
    await signIn();
    await init(b, b === 'two');
    const q = await db.collection(RATING[b].col).orderBy('r', 'desc').limit(100).get();
    return q.docs.map(x => Object.assign({ id: x.id }, x.data())).filter(x => x.n > 0);
  }
  return { enabled, init, push, rename, top, me: () => uid };
})();
const cname = c => (c === 'w' ? 'White' : c === 'd' ? 'the Duck' : 'Black');

/* ---------- toast ---------- */
let toastT;
function toast(msg) {
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2600);
}

/* ---------- sound (synthesised, no audio files) ---------- */
const snd = (() => {
  let ctx = null, on = store.get('cr.sound', true);
  const ac = () => {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  };
  function noise(t, dur, filter, freq, q, gain) {
    const c = ctx, len = Math.max(1, Math.floor(c.sampleRate * dur)), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 4;
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf; f.type = filter; f.frequency.value = freq; f.Q.value = q; g.gain.value = gain;
    src.connect(f).connect(g).connect(c.destination); src.start(t);
  }
  // A wooden "clack": a pitched body that drops fast plus a filtered click.
  function knock(at, o) {
    o = Object.assign({ freq: 520, decay: 0.09, gain: 0.45, click: 0.5, cf: 2400 }, o);
    const c = ctx, t = c.currentTime + at, osc = c.createOscillator(), g = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(o.freq, t);
    osc.frequency.exponentialRampToValueAtTime(o.freq * 0.5, t + o.decay);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.gain, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.decay);
    osc.connect(g).connect(c.destination); osc.start(t); osc.stop(t + o.decay + 0.03);
    noise(t, 0.03, 'bandpass', o.cf, 1.1, o.click);
  }
  function tone(at, f, dur, gain, type) {
    const c = ctx, t = c.currentTime + at, osc = c.createOscillator(), g = c.createGain();
    osc.type = type || 'triangle'; osc.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain || 0.16, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(c.destination); osc.start(t); osc.stop(t + dur + 0.05);
  }
  const SOUNDS = {
    move: () => knock(0),
    warp: () => { [520, 780, 1170].forEach((f, i) => tone(0.06 + i * 0.05, f, 0.12, 0.12, 'sine')); },
    rise: () => { [98, 117, 147].forEach((f, i) => tone(0.1 + i * 0.12, f, 0.4, 0.2, 'sawtooth')); },
    slide: () => { for (let i = 0; i < 4; i++) knock(0.1 + i * 0.05, { freq: 420 - i * 60, gain: 0.3, click: 0.3 }); },
    swap: () => { [880, 660, 440, 660, 880].forEach((f, i) => tone(0.08 + i * 0.08, f, 0.14, 0.14)); },
    capture: () => { knock(0, { freq: 760, gain: 0.55, click: 0.9, cf: 3200, decay: 0.07 }); knock(0.03, { freq: 360, gain: 0.35, click: 0.25 }); },
    castle: () => { knock(0); knock(0.12, { freq: 460 }); },
    check: () => { knock(0, { freq: 700, click: 0.8, cf: 3000 }); tone(0.03, 880, 0.12); tone(0.13, 1175, 0.2); },
    promote: () => { knock(0); tone(0.04, 660, 0.1); tone(0.12, 880, 0.1); tone(0.2, 1320, 0.25); },
    boom: () => {
      const c = ctx, t = c.currentTime;
      noise(t, 0.6, 'lowpass', 500, 0.7, 1.4);
      const osc = c.createOscillator(), g = c.createGain();
      osc.frequency.setValueAtTime(120, t); osc.frequency.exponentialRampToValueAtTime(35, t + 0.5);
      g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      osc.connect(g).connect(c.destination); osc.start(t); osc.stop(t + 0.6);
    },
    start: () => { tone(0, 523, 0.18); tone(0.12, 659, 0.18); tone(0.24, 784, 0.35); },
    end: () => { tone(0, 784, 0.2); tone(0.16, 659, 0.2); tone(0.32, 523, 0.5); },
    duck: () => { tone(0, 430, 0.09, 0.09, 'sawtooth'); tone(0.11, 350, 0.13, 0.09, 'sawtooth'); },
    tick: () => knock(0, { freq: 1600, decay: 0.025, gain: 0.1, click: 0.35, cf: 5200 }),
    ding: () => { tone(0, 1046, 0.7, 0.18, 'sine'); tone(0, 1568, 0.6, 0.07, 'sine'); },
  };
  return {
    play(k) { if (!on || !ac()) return; try { SOUNDS[k](); } catch (e) { /* audio blocked */ } },
    get on() { return on; },
    toggle() { on = !on; store.set('cr.sound', on); if (on) ac(); return on; },
    unlock() { if (on) ac(); },
  };
})();
document.addEventListener('pointerdown', () => snd.unlock(), { once: true });
function moveSound(n, m) {
  if (replaying) return;
  if (n.fx && n.fx.length) snd.play('boom');
  else if (n.gaveCheck) snd.play('check');
  else if (m.castle) snd.play('castle');
  else if (n.promoted) snd.play('promote');
  else if (n.captured) snd.play('capture');
  else snd.play('move');
  const extra = n.swapped ? 'swap' : n.rose && n.rose.length ? 'rise' : n.slid && n.slid.length ? 'slide' : n.warp ? 'warp' : '';
  if (extra) snd.play(extra);
  if (n.passed) toast('The bomb changed hands!');
}
function setMute() { $('mute').textContent = snd.on ? 'Sound on' : 'Sound off'; $('mute').setAttribute('aria-pressed', String(!snd.on)); }
setMute();
$('mute').addEventListener('click', () => { snd.toggle(); setMute(); });

/* ---------- views ---------- */
let pageFrom = null;
function openPage(id) {
  const cur = [...document.querySelectorAll('.view')].find(v => !v.hidden).id;
  const from = cur === 'ranks' || cur === 'look' ? pageFrom : { id: cur, over: !$('over').hidden };
  view(id);
  pageFrom = from;
  const t = { room: 'Back to the room', tour: 'Back to the tournament', run: 'Back to the run', game: 'Back to the game', four: 'Back to the game', spin: 'Back to the wheel' }[from && from.id] || 'Back';
  $('ranksHome').textContent = t; $('lookHome').textContent = t;
}
function closePage() {
  if ($('ranks').hidden && $('look').hidden) return;
  const f = pageFrom || { id: 'home' };
  view(f.id);
  if (f.id === 'room' || f.id === 'tour' || f.id === 'run') net.renderRoom();
  else if (f.id === 'game' && G) { render(); if (reviewing) drawArrows(); }
  else if (f.id === 'four') window.CR4.refresh();
  if (f.over) $('over').hidden = false;
}
function view(id) {
  pageFrom = null;
  for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== id;
  $('over').hidden = true;
  window.scrollTo(0, 0);
}

/* ---------- name + deck ---------- */
const ADJ = ['Sneaky', 'Brave', 'Wobbly', 'Royal', 'Lucky', 'Chaotic', 'Sleepy', 'Spicy', 'Turbo', 'Ancient', 'Grumpy', 'Mighty'];
const NOUN = ['Pawn', 'Knight', 'Bishop', 'Rook', 'Queen', 'Gambit', 'Castle', 'Ferz', 'Alfil', 'Fork', 'Pin', 'Zugzwang'];
let myName = store.get('cr.name', '') || pick(ADJ) + pick(NOUN);
store.set('cr.name', myName);
$('name').value = myName;
function setWho() {
  const e = elo.get();
  $('who').textContent = `${myName} · ${e.r}`;
  const rec = x => (x.n ? `${x.n} game${x.n === 1 ? '' : 's'}` : 'No games yet');
  $('myElo').innerHTML = `<b>${e.r}</b><span>Two players</span><small>${rec(e)}${e.n ? `: ${e.w}W ${e.l}L ${e.d}D` : ''}</small>`;
  // the badge is a chess piece that grows with your rating
  const tier = [[1700, 'k', 'King'], [1550, 'q', 'Queen'], [1450, 'r', 'Rook'], [1350, 'b', 'Bishop'], [1250, 'n', 'Knight'], [0, 'p', 'Pawn']].find(x => e.r >= x[0]);
  $('badge').textContent = glyph(tier[1]); $('badgeName').textContent = tier[2] + ' rank';
  const f = elo4.get();
  $('myElo4').innerHTML = `<b>${f.r}</b><span>Four players</span><small>${rec(f)}</small>`;
}
setWho();
$('name').addEventListener('input', () => {
  myName = $('name').value.trim().slice(0, 16) || 'Player';
  store.set('cr.name', myName); setWho();
  lb.rename();
});

let deckOn = store.get('cr.deck', null);
if (!Array.isArray(deckOn) || !deckOn.length) deckOn = E.EVENTS.map(e => e.id);
deckOn = deckOn.filter(id => E.EV[id]);
{
  const first = ['classic', 'onecheck', 'shatranj', 'kaboom', 'atomic', 'threecheck', 'koth', 'double', 'shuffle', 'fog', 'anti', 'mighty', 'mystery', 'turbo'];
  const seen = store.get('cr.deckSeen', null) || first;
  deckOn = E.EVENTS.map(e => e.id).filter(id => deckOn.includes(id) || !seen.includes(id));
  store.set('cr.deckSeen', E.EVENTS.map(e => e.id));
  store.set('cr.deck', deckOn);
}
/* Presets: one tap fills the wheel. "My mix" remembers the last set you picked by hand. */
const PRESETS = [
  ['all', 'Everything', E.EVENTS.map(e => e.id)],
  ['chaos', 'Pure Chaos', ['kaboom', 'double', 'duck', 'shrink', 'vampire', 'portal', 'zombie', 'gravity', 'swap', 'dspin']],
  ['variants', 'Classic Variants', ['shatranj', 'atomic', 'threecheck', 'koth', 'shuffle', 'fog', 'anti']],
  ['quick', 'Quick Games', ['onecheck', 'atomic', 'threecheck', 'koth', 'shrink']],
  ['plain', 'Just Chess', ['classic']],
];
let myMix = store.get('cr.mix', null);
const presetIds = k => (k === 'mine' ? (Array.isArray(myMix) ? myMix.filter(id => E.EV[id]) : []) : (PRESETS.find(p => p[0] === k) || [])[2] || []);
const presetNow = () => (PRESETS.find(p => p[2].length === deckOn.length && p[2].every(id => deckOn.includes(id))) || ['mine'])[0];
{
  // a preset stays the same preset when new events are added to the game; a first hand-picked set becomes "My mix"
  const p = store.get('cr.preset', null);
  if (p && p !== 'mine' && presetIds(p).length) deckOn = presetIds(p).slice();
  else if (!p && presetNow() === 'mine') { myMix = deckOn.slice(); store.set('cr.mix', myMix); }
}
function setDeck(ids) {
  deckOn = E.EVENTS.map(x => x.id).filter(id => ids.includes(id));
  store.set('cr.deck', deckOn); store.set('cr.preset', presetNow());
  if (presetNow() === 'mine') { myMix = deckOn.slice(); store.set('cr.mix', myMix); }
  renderDeck();
  heroDeck();
}
function renderDeck() {
  const now = presetNow(), list = PRESETS.map(p => [p[0], p[1]]).concat(presetIds('mine').length ? [['mine', 'My mix']] : []);
  $('presets').innerHTML = list.map(([k, n]) => `<button type="button" data-k="${k}" aria-pressed="${k === now}">${n}</button>`).join('');
  for (const id of ['roomDeck', 'tourDeck', 'runDeck']) { $(id).innerHTML = list.map(([k, n]) => `<option value="${k}">${n} (${presetIds(k).length})</option>`).join(''); $(id).value = now; }
  $('deck').innerHTML = E.EVENTS.map(e => `<label><input type="checkbox" value="${e.id}" ${deckOn.includes(e.id) ? 'checked' : ''}>${window.CRWheel.icon(e.id)}<span><b>${esc(e.name)}</b><small>${esc(e.desc)}</small></span></label>`).join('');
  $('deckSum').textContent = `Pick single events (${deckOn.length} of ${E.EVENTS.length} on)`;
}
renderDeck();
$('deck').addEventListener('change', e => {
  const boxes = [...$('deck').querySelectorAll('input')];
  const on = boxes.filter(b => b.checked).map(b => b.value);
  if (!on.length) { e.target.checked = true; toast('Keep at least one event on the wheel'); return; }
  setDeck(on);
});
$('presets').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { setDeck(presetIds(b.dataset.k)); $('presets').querySelector(`[data-k="${b.dataset.k}"]`).focus(); } });
for (const id of ['roomDeck', 'tourDeck', 'runDeck']) $(id).addEventListener('change', e => setDeck(presetIds(e.target.value)));

/* more ways to play: small tabs on the home page */
function homeTab(k) {
  const b = document.querySelector(`#moreTabs [data-k="${k}"]`) || document.querySelector('#moreTabs button');
  for (const x of document.querySelectorAll('#moreTabs button')) x.setAttribute('aria-pressed', String(x === b));
  for (const x of document.querySelectorAll('.morePane')) x.hidden = x.dataset.k !== b.dataset.k;
  store.set('cr.tab', b.dataset.k);
}
homeTab(store.get('cr.tab', 'team'));
/* the Play panel: friends, bot or one screen */
function playTab(k) {
  const b = document.querySelector(`#playTabs [data-k="${k}"]`) || document.querySelector('#playTabs button');
  for (const x of document.querySelectorAll('#playTabs button')) x.setAttribute('aria-pressed', String(x === b));
  for (const x of document.querySelectorAll('.playPane')) x.hidden = x.dataset.k !== b.dataset.k;
}
playTab(store.get('cr.play', 'online'));
$('playTabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { playTab(b.dataset.k); store.set('cr.play', b.dataset.k); } });
$('moreTabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) homeTab(b.dataset.k); });

const TCS = { none: null, '1+0': [60, 0], '3+2': [180, 2], '5+0': [300, 0], '10+0': [600, 0] };
const TC_NAME = { none: 'No clock', '1+0': '1 min', '3+2': '3 min + 2 sec', '5+0': '5 min', '10+0': '10 min' };
let tcPick = store.get('cr.tc', '5+0'); if (!(tcPick in TCS)) tcPick = '5+0';
for (const id of ['tc', 'roomTc', 'tourTc']) {
  $(id).innerHTML = Object.keys(TCS).map(k => `<option value="${k}">${TC_NAME[k]}</option>`).join('');
  $(id).value = tcPick;
  $(id).addEventListener('change', e => { tcPick = e.target.value; store.set('cr.tc', tcPick); for (const x of ['tc', 'roomTc', 'tourTc']) $(x).value = tcPick; });
}

/* ---------- wheel ---------- */
const WH = window.CRWheel;
let spinning = false;
/* The wheel on the home page turns slowly by itself. Click it for a practice spin. */
let heroBusy = false;
function heroDeck() {
  WH.set($('heroWheel'), deckOn);
  if (!heroBusy && !$('heroWheel').classList.contains('won')) $('heroWheel').querySelector('.disc').classList.add('idle');
}
heroDeck();
$('heroWheel').addEventListener('click', () => {
  if (heroBusy) return;
  const seed = (Math.random() * 2 ** 31) | 0, ids = E.slots(deckOn), id = ids[Math.floor(Math.random() * ids.length)];
  heroBusy = true;
  $('heroCap').textContent = 'Round and round...';
  WH.turn($('heroWheel'), deckOn.slice(), id, 3200, E.rng(seed), () => {
    heroBusy = false;
    heroDeck();
    if ($('home').hidden) return;
    snd.play('ding');
    $('heroCap').innerHTML = `<b>${esc(E.EV[id].name)}</b> ${esc(E.EV[id].desc)}`;
    drawExample(id);
  });
});
WH.toy($('logoWheel'));
$('bigWheel').addEventListener('click', () => { if (!$('spinBtn').hidden) $('spinBtn').click(); });

function doSpin(deck, evId, seed, done) {
  view('spin');
  spinning = true;
  $('spinBtn').hidden = true;
  $('spinResult').innerHTML = '';
  $('spinTitle').textContent = 'Spinning...';
  $('spinSub').textContent = 'No take-backs. No complaints.';
  const ev = E.EV[evId], R = E.rng(seed ^ 0xabcdef);
  const card = p => `<div class="evRow">${WH.icon(p.id)}<div><h3>${esc(p.name)}</h3><p>${esc(p.desc)}</p></div></div>`;
  const show = () => {
    snd.play('ding'); WH.confetti($('bigWheel'));
    $('spinTitle').textContent = ev.name;
    $('spinSub').textContent = 'The wheel has spoken.';
    $('spinResult').innerHTML = `<div class="evCard pop"><span class="tag">${esc(ev.short)}</span>${(ev.parts || [ev]).map(card).join('')}</div>`;
    $('spinResult').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    setTimeout(() => { spinning = false; done(); }, ev.parts ? 5200 : 3200);
  };
  if (!ev.parts) { WH.turn($('bigWheel'), deck, evId, 5200, R, show); return; }
  // Double Spin: land on it, then spin once for each twist
  const [a, b] = ev.parts, single = E.EVENTS.map(e => e.id).filter(id => id !== 'dspin');
  const rest = deck.includes(a.id) && deck.includes(b.id) ? deck : single;
  WH.turn($('bigWheel'), deck.includes('dspin') ? deck : deck.concat('dspin'), 'dspin', 5200, R, () => {
    snd.play('ding');
    $('spinTitle').textContent = 'Double Spin!';
    $('spinSub').textContent = 'Two twists at once. Here comes the first...';
    setTimeout(() => WH.turn($('bigWheel'), rest, a.id, 2600, R, () => {
      snd.play('ding');
      $('spinTitle').textContent = a.name + ' + ...';
      $('spinSub').textContent = 'And the second...';
      setTimeout(() => WH.turn($('bigWheel'), rest, b.id, 2600, R, show), 700);
    }), 1000);
  });
}
function localSpinScreen(after) {
  view('spin');
  $('spinTitle').textContent = 'Spin the wheel';
  $('spinSub').textContent = 'The wheel decides the rules for this game.';
  $('spinResult').innerHTML = '';
  $('spinBtn').hidden = false;
  WH.set($('bigWheel'), deckOn); $('bigWheel').classList.remove('won');
  $('spinBtn').onclick = () => {
    const seed = (Math.random() * 2 ** 31) | 0;
    const ev = E.pickEvent(deckOn, seed);
    doSpin(deckOn.slice(), ev, seed, () => after(ev, seed));
  };
  $('spinBtn').focus();
}

/* ---------- game state ---------- */
let replaying = false;
let G = null, sel = -1, flipped = false, drag = null, botBusy = false, botId = 0, reviewing = false;

function startGame(o) {
  const build = E.is(o.ev, 'army') && !o.army, s = E.newGame(o.ev, o.seed, build ? {} : o.army);
  G = Object.assign({ s, hist: [s], legal: build ? [] : E.legalMoves(s), fx: [], moves: [], reps: {}, myOffered: false }, o);
  G.reps[posKey(s)] = 1;
  initClock(o.tc);
  $('offer').hidden = true;
  if (G.mode === 'online' && !G.duckSeat && !G.watch && !o.restoring) store.set('cr.eloPend', { o: G.oppElo || 1200, ev: G.ev });
  if (G.duckSeat) G.ratingTxt = 'Three-player games are not rated.';
  $('side').appendChild($('chat'));
  $('homeBtn').textContent = G.watch ? 'Stop watching' : G.tm ? 'Tournament' : G.run ? 'All players' : 'Leave';
  $('rvAgain').textContent = G.tm ? 'Back to the tournament' : G.run ? 'Back to the run' : 'Play again'; $('rvHome').hidden = !!(G.tm || G.run);
  $('runMini').hidden = true; if (G.run) window.CRRun.drawMini();
  $('resign').hidden = G.my === 'd' || !!G.watch; $('drawBtn').hidden = !!G.duckSeat || !!G.watch;
  sel = -1; reviewing = false;
  flipped = G.my === 'b';
  view('game');
  $('side').hidden = false; $('review').hidden = true; $('evalbar').hidden = true;
  $('chat').hidden = G.mode !== 'online' && !G.run;
  $('build').hidden = true;
  $('arrows').innerHTML = '';
  const ev = E.EV[G.ev];
  $('evMini').innerHTML = (G.watch ? `<p class="watching">You are watching ${esc(G.names.w)} vs ${esc(G.names.b)}</p>` : '') + (ev.parts || [ev]).map(p => `<h3>${esc(p.name)}</h3><p>${esc(p.desc)}</p>`).join('') + (G.duckSeat
    ? `<p style="margin-top:8px"><b>${G.my === 'd' ? 'You are the Duck!' : esc(G.names.d) + ' is the Duck.'}</b> The Duck picks where the duck goes after every move, and wins if both kings survive 40 moves or the game is a draw.</p>` : '');
  if (build && !o.ended) { startBuild(); return; }
  render();
  if (!o.restoring) snd.play('start');
  maybeBot();
}

/* ---------- Army Builder: buy an army before the game starts ---------- */
// G.build = { c: colour being built, army: 16 letters (see engine.js), pick: piece in hand, ready, theirs: the other
// player is ready, got: finished armies, end: when time is up }. Online, armies are only sent once both are ready.
const BUILD_MS = 60000, SHOP = ['q', 'r', 'b', 'n', 'p'], CLASSIC = E.ARMIES[0][1];
function startBuild() {
  const B = G.build = { c: G.mode === 'local' ? 'w' : G.my, army: CLASSIC, pick: 'q', ready: false, theirs: false, sent: false, got: {}, end: 0 };
  if (G.mode === 'bot') { const R = E.rng(G.seed ^ 0xa2b1); B.got[E.opp(G.my)] = R() < 0.5 ? E.randomArmy(R) : E.ARMIES[Math.floor(R() * E.ARMIES.length)][1]; }
  if (G.mode === 'online' && !G.watch || G.run) {
    const was = ss.get('cr.army');
    B.end = Date.now() + BUILD_MS;
    if (was && was.seed === G.seed && E.armyOk(was.army)) { B.army = was.army; B.ready = !!was.ready; B.end = Math.min(B.end, was.end); if (B.ready) B.got[B.c] = B.army; }
    keepArmy();
  }
  $('build').hidden = !!G.watch; $('drawBtn').hidden = true;
  drawBuild();
  snd.play('start');
  if (G.mode === 'online') { if (!G.watch) sendArmy(true); }
  else if (B.ready) lockArmy();
}
function keepArmy() { const B = G.build; if (B.end) ss.set('cr.army', { seed: G.seed, army: B.army, ready: B.ready, end: B.end }); }
function drawBuild() {
  const B = G.build;
  G.s = E.newGame(G.ev, G.seed, B.c ? { [B.c]: B.army } : {}); G.hist = [G.s]; G.legal = []; sel = -1;
  render();
  if (G.watch) return;
  const left = E.ARMY_MAX - E.armyCost(B.army), c = B.c, other = G.mode === 'local' ? '' : G.names[E.opp(c)];
  $('buildLeft').innerHTML = `<b>${left}</b> point${left === 1 ? '' : 's'} left`;
  $('buildShop').innerHTML = SHOP.concat('').map(t => `<button type="button" data-t="${t}" aria-pressed="${B.pick === t}" aria-label="${t ? `${PNAME[t]}, ${E.COST[t]} point${E.COST[t] === 1 ? '' : 's'}` : 'Remove a piece'}"${B.ready ? ' disabled' : t && E.COST[t] > left ? ' class="dear"' : ''}>${t ? `<span class="pc ${c}">${window.CRLook.glyph(c, t)}</span><small>${E.COST[t]}</small>` : '<span class="rub">✕</span><small>remove</small>'}</button>`).join('');
  $('buildSets').innerHTML = E.ARMIES.map(([n], i) => `<button type="button" data-i="${i}" aria-pressed="${E.ARMIES[i][1] === B.army}"${B.ready ? ' disabled' : ''}>${n}</button>`).join('') + ['Surprise me', 'Clear'].map(n => `<button type="button" data-i="${n}"${B.ready ? ' disabled' : ''}>${n}</button>`).join('');
  $('buildTitle').textContent = G.mode === 'local' ? `${cname(c)}, build your army` : 'Build your army';
  $('buildGo').disabled = B.ready;
  $('buildGo').textContent = B.ready ? 'Army locked in' : left >= 3 ? `Ready (${left} left)` : 'Ready';
  $('buildNote').textContent = B.ready ? `Waiting for ${other}...` : G.mode === 'local' ? 'No peeking, other player!' : G.mode === 'online' ? (B.theirs ? `${other} is ready.` : `${other} is building too.`) : 'The bot has picked its army in secret.';
  buildClock();
}
function buildClock() {
  const B = G && G.build;
  if (!B || !B.end) { $('buildTime').textContent = ''; return; }
  const left = Math.max(0, Math.ceil((B.end - Date.now()) / 1000));
  $('buildTime').textContent = B.ready ? '' : `${left} s`;
  $('buildTime').classList.toggle('low', left <= 10);
  if (!left && !B.ready) lockArmy();
}
setInterval(buildClock, 250);
function setArmy(a) { G.build.army = a; keepArmy(); snd.play('move'); drawBuild(); }
function buildTap(sq) {
  const B = G.build, r = B.c === 'w' ? 7 - (sq >> 3) : sq >> 3, i = r * 8 + (sq & 7);
  if (B.ready || G.watch || r > 1) return;
  if (i === E.KING_AT || i === E.GUARD_AT) { toast('Your king and the pawn in front of him stay here'); return; }
  const t = B.pick && B.pick !== B.army[i] ? B.pick : '.', a = B.army.slice(0, i) + t + B.army.slice(i + 1);
  if (a === B.army) return;
  if (t === 'p' && i < 8) { toast('Pawns can only stand in the front row'); return; }
  if (!E.armyOk(a)) { toast(`Not enough points. A ${PNAME[t]} costs ${E.COST[t]}, so remove something first.`); return; }
  setArmy(a);
}
$('buildShop').addEventListener('click', e => { const b = e.target.closest('button'); if (b && G && G.build) { G.build.pick = b.dataset.t; drawBuild(); const n = $('buildShop').querySelector(`[data-t="${b.dataset.t}"]`); if (n) n.focus(); } });
$('buildSets').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || !G || !G.build || G.build.ready) return;
  const i = b.dataset.i;
  setArmy(i === 'Clear' ? '....k.......p...' : i === 'Surprise me' ? E.randomArmy(Math.random) : E.ARMIES[+i][1]);
});
$('buildGo').addEventListener('click', () => { if (G && G.build && !G.build.ready) lockArmy(); });
function lockArmy() {
  const B = G.build;
  B.ready = true; B.got[B.c] = B.army; keepArmy();
  if (G.mode === 'local' && B.c === 'w') {
    B.c = 'b'; B.army = CLASSIC; B.ready = false; flipped = true;
    drawBuild(); toast('Now Black builds. No peeking!');
  } else if (G.mode === 'online') { sendArmy(); armiesIn(); }
  else armiesIn();
}
// r: I am ready, a: my army (only when both are ready), q: tell me where you are
function sendArmy(ask) {
  const B = G.build, both = !B || (B.ready && B.theirs), a = both ? (B ? B.army : G.army[G.my]) : '';
  if (B && a) B.sent = true;
  net.send(16, { s: G.seed, r: !B || B.ready ? 1 : 0, a, q: ask ? 1 : 0 });
}
function onArmy(d, c) {
  const B = G.build, a = E.armyOk(d.a) ? d.a : d.a ? CLASSIC : '';
  if (d.s !== G.seed) return;
  if (G.watch) {
    if (!B || !a) return;
    B.got[c] = a;
    if (!armiesIn()) { const g = G; setTimeout(() => { if (G === g && G.build) net.resync(); }, 3000); }
    return;
  }
  if (!B) { if (d.q && G.army) sendArmy(); return; }
  if (d.r) B.theirs = true;
  if (a && B.ready) B.got[c] = a;
  if (d.q || (B.ready && B.theirs && !B.sent)) sendArmy();
  if (!armiesIn()) drawBuild();
}
// Both armies are known: show them and start.
function armiesIn() {
  const B = G.build;
  if (!B.got.w || !B.got.b) { drawBuild(); return false; }
  G.army = { w: B.got.w, b: B.got.b }; G.build = null;
  ss.del('cr.army');
  const s = G.s = E.newGame(G.ev, G.seed, G.army);
  G.hist = [s]; G.legal = E.legalMoves(s); G.reps = { [posKey(s)]: 1 };
  if (G.mode === 'local') flipped = false;
  $('build').hidden = true; $('drawBtn').hidden = !!G.watch;
  if (G.mode === 'online') net.save();
  if (G.run) window.CRRun.moved(G);
  snd.play('rise');
  render();
  if (G.mode !== 'local') $('board').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  toast(G.mode === 'local' ? 'Both armies are ready. White starts.' : 'The armies are revealed!');
  maybeBot();
  return true;
}

const viewer = () => (G.mode === 'local' ? G.s.turn : G.my);
const myTurn = () => G && !G.build && !G.s.over && !reviewing && !botBusy && !G.duckPend && (G.mode === 'local' || G.s.turn === G.my);

function shownState() { return reviewing ? G.hist[rv.idx] : G.duckPend ? G.duckPend.n : G.s; }
const HOME_ROWS = [0, 1, 6, 7];
// Who may put the duck down right now? With three players it is the Duck (or the mover, if the Duck has gone missing).
const canDuck = () => !!(G && G.duckPend && !G.s.over && !reviewing && (!G.duckSeat || G.my === 'd' || (G.duckAway && G.s.turn === G.my)));

const PNAME = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn', f: 'ferz', a: 'alfil' };
// Where a square is on the page: its middle and its size.
function sqBox(sq) {
  const r = $('board').querySelector(`[data-sq="${sq}"]`).getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, size: r.width };
}
let graves = new Set(), fogWas = null; // tombstones and fog already on the board
// The position before the one on the board.
const before = () => G.hist[Math.max(0, G.hist.length - (G.duckPend ? 1 : 2))];
function render() {
  const s = shownState();
  const fog = E.is(s.ev, 'fog') && !s.over && !reviewing && !G.watch;
  let vis = null;
  if (fog) {
    const v = viewer();
    vis = new Set();
    s.b.forEach((p, i) => { if (p && p[0] === v) vis.add(i); });
    for (const m of E.pseudo(s, v)) vis.add(m.to);
  }
  const blind = E.is(s.ev, 'blind') && !s.over && !reviewing && !G.watch;
  if (blind) {
    const v = viewer();
    vis = new Set();
    s.b.forEach((p, i) => { if ((p && p[0] === v) || !HOME_ROWS.includes(i >> 3)) vis.add(i); });
  }
  if (G.build) {
    // the other army (or both, when watching) stays in the dark
    const dark = G.watch ? HOME_ROWS : G.build.c === 'w' ? [0, 1] : [6, 7];
    vis = new Set([...s.b.keys()].filter(i => !dark.includes(i >> 3)));
  }
  const shr = E.shrinkInfo(s), FX = window.CRFx, at = sq => (flipped ? 63 - sq : sq); // at: where a square is on the screen
  const old = G.show && !reviewing && !reduceMotion() && (G.show.swapped || G.show.collapsed) ? $('board').cloneNode(true) : null;
  const hid = [];
  const targets = new Map();
  if (sel >= 0 && !reviewing) for (const m of G.legal) if (m.from === sel) targets.set(m.to, m.cap && !(blind && vis && !vis.has(m.to)));
  if (canDuck()) for (const q of G.duckPend.sqs) targets.set(q, false);
  const chkSq = E.royal(s) && !reviewing ? (E.inCheck(s, s.turn) ? E.findKing(s, s.turn) : -1) : (E.royal(s) && E.inCheck(s, s.turn) ? E.findKing(s, s.turn) : -1);
  const last = s.last;
  let html = '';
  for (let d = 0; d < 64; d++) {
    const sq = flipped ? 63 - d : d, r = sq >> 3, f = sq & 7;
    const cls = ['sq'];
    if ((r + f) % 2) cls.push('d');
    const hidden = vis && !vis.has(sq);
    if (hidden) { cls.push('fog'); hid.push(d); }
    else if (blind && HOME_ROWS.includes(r)) cls.push('fog');
    if (shr && shr.gone[sq]) cls.push('gone');
    else if (shr && shr.warn && shr.warn[sq] && !s.over) cls.push('crack', 'c' + (r * 3 + f * 5) % 4, shr.left === 1 ? 'now' : 'soon');
    if (last && (last.from === sq || last.to === sq) && !hidden) cls.push('last');
    if (sq === sel) cls.push('sel');
    if (targets.has(sq)) cls.push('tgt', targets.get(sq) ? 'cap' : 'mv');
    if (sq === chkSq) cls.push('chk');
    if (E.is(s.ev, 'koth') && [27, 28, 35, 36].includes(sq)) cls.push('hill');
    let inner = '';
    if (s.pt && s.pt.includes(sq)) inner += FX.portal(s.pt[1] === sq);
    const grave = s.z && s.z.find(g => g.q === sq);
    const wakes = grave && !s.over ? E.graveIn(s, grave) : 0;
    if (wakes) inner += `<span class="grave ${grave.p[0]}${s.b[sq] ? ' under' : ''}${wakes === 1 ? ' soon' : ''}"><i>${glyph(grave.p[1])}</i><b>${wakes}</b></span>`;
    const p = s.b[sq];
    const shown = p && !(hidden && p[0] !== viewer());
    const power = shown && s.v && s.v[sq];
    if (shown) {
      const badge = power ? `<span class="anc vamp">${glyph(power)}</span>` : p[1] === 'f' ? '<span class="anc">F</span>' : p[1] === 'a' ? '<span class="anc">A</span>' : '';
      const left = s.bomb && s.bomb.q === sq && !s.over ? s.bomb.at - s.ply : 0;
      const mark = left ? `<span class="bombB${left <= 2 ? ' soon' : ''}">💣${left}</span>` : s.hunt && (s.hunt.w === sq || s.hunt.b === sq) && !s.over ? '<span class="coin">$</span>' : '';
      inner += `<span class="pc ${p[0]}">${window.CRLook.glyph(p[0], p[1])}${badge}${mark}</span>`;
    }
    if (d % 8 === 0) inner += `<span class="co r">${8 - r}</span>`;
    if (d >= 56) inner += `<span class="co f">${'abcdefgh'[f]}</span>`;
    const label = (shown ? (p === 'xd' ? 'Duck' : cname(p[0]) + ' ' + PNAME[p[1]]) + (power ? ` with ${PNAME[power]} powers` : '') + ' on ' : '') + E.sqName(sq) + (shr && shr.gone[sq] ? (shr.kind === 'lava' || E.is(s.ev, 'lava') ? ' (lava)' : ' (collapsed)') : '') + (s.bomb && s.bomb.q === sq && !s.over ? ` (bomb: goes off in ${s.bomb.at - s.ply} turns)` : '') + (s.hunt && (s.hunt.w === sq || s.hunt.b === sq) && !s.over ? ' (bounty)' : '') + (s.pt && s.pt.includes(sq) ? ' (portal)' : '') + (grave && !s.over ? ` (grave: ${cname(grave.p[0])} ${PNAME[grave.p[1]]} rises in ${E.graveIn(s, grave)})` : '');
    html += `<div class="${cls.join(' ')}" data-sq="${sq}" role="gridcell" aria-label="${label}">${inner}</div>`;
  }
  $('board').innerHTML = html;
  // clouds over what you cannot see; they blow away from squares that just came into view
  const eye = vis ? viewer() : '';
  FX.fog(hid);
  if (fogWas && fogWas.g === G && !reviewing && s !== fogWas.s && (eye === fogWas.eye || !vis)) { const on = new Set(hid); FX.clear(fogWas.hid.filter(d => !on.has(d))); }
  fogWas = hid.length && !reviewing ? { g: G, s, eye, hid } : null;
  let lost = null; // squares that just fell
  $('board').parentElement.classList.toggle('ancient', E.is(s.ev, 'shatranj'));
  $('board').parentElement.classList.toggle('icy', E.is(s.ev, 'ice'));
  if (G.anim) {
    const a = G.anim; G.anim = null;
    if (!(vis && !vis.has(a.to))) { slide(a.from, a.to); if (a.rook) slide(a.rook[0], a.rook[1]); }
  }
  if (G.show) {
    const n = G.show; G.show = null;
    if (!reviewing && !reduceMotion()) {
      for (const [a, z] of n.slid || []) if (!n.moved || z !== n.last.to) slide(a, z);
      for (const sq of (n.rose || []).concat(n.warp ? [n.warp[1]] : [])) {
        const el = $('board').querySelector(`[data-sq="${sq}"] .pc`);
        if (!el) continue;
        if (!n.warp || n.warp[1] !== sq) { el.classList.add('riseUp'); continue; }
        el.classList.add('warpIn');
        // only show the way in if you can see all of it
        if (!n.swapped && !(vis && !(vis.has(n.last.from) && vis.has(n.warp[0])))) FX.warp(el, n.moved ? at(n.last.from) : -1, at(n.warp[0]), at(n.warp[1]), s.pt && s.pt[1] === n.warp[0]);
      }
      if (!n.swapped) FX.rise((n.rose || []).filter(q => $('board').querySelector(`[data-sq="${q}"] .riseUp`)).map(sqBox));
      // a tombstone drops in when a piece is captured
      if (!n.swapped) for (const g of s.z || []) if (!graves.has(g.q + ':' + g.at)) { const el = $('board').querySelector(`[data-sq="${g.q}"] .grave`); if (el) el.classList.add('fresh'); }
      if (n.swapped) FX.flip(old, n.still ? null : { from: at(n.last.from ^ 56), to: at(n.last.to ^ 56), drop: !n.moved }, G.fx.map(q => at(q ^ 56)));
      else if (n.collapsed) {
        const was = E.shrinkInfo(before()).gone, sq = d => old.children[d], mover = sq(at(n.last.from)).querySelector('.pc');
        lost = [...s.b.keys()].filter(q => shr.gone[q] && !was[q]);
        // the piece that moved falls from where it went, not from where it was
        if (mover) { mover.remove(); mover.style.opacity = ''; const t = sq(at(n.last.to)), p = t.querySelector('.pc'); if (p) p.remove(); t.appendChild(mover); }
        FX.fall(lost.map(q => [at(q), sq(at(q))]));
      }
    }
  }
  graves = new Set((s.z || []).map(g => g.q + ':' + g.at));
  if (G.fx.length && !reviewing) {
    // after a body swap the blast belongs on the old board, which is still lying there
    const was = before(), side = q => (s.swapped ? q ^ 56 : q), seen = q => !(vis && !vis.has(q));
    const blasts = G.fx.filter(q => seen(q) && !(lost && lost.includes(q))).map(q => Object.assign(sqBox(side(q)), { piece: (was.b[side(q)] || '')[0] || '' }));
    const nuke = E.is(s.ev, 'atomic') && s.captured && last && seen(last.to);
    FX.explode(blasts, nuke ? sqBox(side(last.to)) : null, $('boardWrap'));
    G.fx = [];
  }
  renderTags(s);
  const seen = G.mode === 'online' ? net.watching() : 0;
  $('chatH').textContent = seen ? `Chat · ${seen} watching` : 'Chat';
  renderMoves(reviewing ? $('rvMoves') : $('moves'));
  if (!reviewing) renderTurn();
}

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function slide(from, to) {
  const el = $('board').querySelector(`[data-sq="${to}"] .pc`);
  if (!el || reduceMotion()) return;
  const pos = sq => { const d = flipped ? 63 - sq : sq; return [d & 7, d >> 3]; };
  const [fc, fr] = pos(from), [tc, tr] = pos(to), size = $('board').clientWidth / 8;
  el.style.transition = 'none';
  el.style.transform = `translate(${(fc - tc) * size}px,${(fr - tr) * size}px)`;
  el.style.zIndex = 8;
  el.getBoundingClientRect();
  el.style.transition = 'transform .17s cubic-bezier(.3,.7,.4,1)';
  el.style.transform = '';
  el.addEventListener('transitionend', () => { el.style.zIndex = ''; }, { once: true });
}
function rookPath(m, c) {
  if (!m.castle) return null;
  const home = c === 'w' ? 60 : 4;
  return m.castle === 'k' ? [home + 3, home + 1] : [home - 4, home - 1];
}

function lostPieces(s, c) {
  const start = {}, now = {};
  for (const p of G.hist[0].b) if (p && p[0] === c) start[p[1]] = (start[p[1]] || 0) + 1;
  for (const p of s.b) if (p && p[0] === c) now[p[1]] = (now[p[1]] || 0) + 1;
  let out = '';
  for (const t of ['q', 'f', 'r', 'b', 'a', 'n', 'p']) for (let i = (now[t] || 0); i < (start[t] || 0); i++) out += glyph(t);
  return out;
}

function renderTags(s) {
  const bottom = flipped ? 'b' : 'w', top = flipped ? 'w' : 'b';
  for (const [id, c] of [['topTag', top], ['botTag', bottom]]) {
    const el = $(id);
    const chk = E.is(s.ev, 'threecheck') ? `<span class="chk">Checks ${s.checks[c]}/3</span>` : '';
    const rt = G.elo && G.elo[c] ? ` <span class="elo">${G.elo[c]}</span>` : '';
    const clk = G.clk ? `<span class="clk" id="clk-${c}">${fmtClock(clockLeft(c))}</span>` : '';
    el.innerHTML = `<span>${c === 'w' ? '○' : '●'} ${esc(G.names[c])}${rt}</span>${chk}<span class="caps" aria-label="Captured pieces">${lostPieces(s, E.opp(c))}</span>${clk}`;
    el.classList.toggle('turn', !s.over && !G.build && (G.duckPend ? G.s : s).turn === c && !reviewing);
  }
}

function renderTurn() {
  const s = G.s;
  let line, sub = '';
  if (G.build && !s.over) {
    $('turnLine').textContent = G.watch ? 'Both players are building their armies' : 'Build your army';
    $('subLine').textContent = G.watch ? 'You see them when both are ready.' : 'Pick a piece, then tap a square in your two rows. Tap it again to take it back. Leave no holes near your king.';
    return;
  }
  if (s.over) line = s.over.winner ? `${G.names[s.over.winner]} wins` : 'Draw';
  else if (G.mode === 'local') line = `${cname(s.turn)} to move`;
  else if (G.watch) line = `${G.names[s.turn]} to move`;
  else if (s.turn === G.my) line = 'Your move';
  else line = G.mode === 'bot' ? 'Bot is thinking...' : `Waiting for ${G.names[s.turn]}...`;
  if (!s.over && E.is(s.ev, 'double')) sub = s.sub === 1 ? 'Second move of this turn' : (s.ply === 0 ? 'White\'s first turn is a single move' : 'First move of two');
  if (!s.over && E.royal(s) && E.inCheck(s, s.turn)) sub = (sub ? sub + '. ' : '') + 'Check!';
  const shr = E.shrinkInfo(s);
  if (!s.over && shr && isFinite(shr.left)) {
    const what = shr.kind === 'lava' ? 'Lava erupts' : 'The edge collapses';
    sub = (sub ? sub + ' ' : '') + (shr.left <= 2 ? `${what} after this move!` : `${what} in ${Math.ceil(shr.left / 2)} moves.`);
  }
  if (!s.over && s.bomb) { const l = s.bomb.at - s.ply; sub = (sub ? sub + ' ' : '') + (l <= 1 ? 'The bomb goes off after this move!' : `The bomb goes off in ${l} turns.`); }
  for (const [id, what] of [['swap', 'Armies swap'], ['gravity', 'Pawns slide']]) {
    const cd = E.countdown(s, id);
    if (s.over || !cd) continue;
    sub = (sub ? sub + ' ' : '') + (cd === 1 ? `${what} after ${id === 'swap' && s.ply % 2 === 0 ? 'the next' : 'this'} move!` : `${what} in ${cd} moves.`);
  }
  if (!s.over && G.duckPend) {
    if (canDuck()) { line = 'Place the duck'; sub = G.duckSeat ? 'Click any empty square.' + (G.my === 'd' ? ' You have 20 seconds.' : '') : 'Click any empty square, or click the piece you moved to take it back.'; }
    else { line = `${G.names.d} is placing the duck...`; sub = 'The clock is paused.'; }
  }
  if (!s.over && G.duckSeat && !G.duckGone && !sub) sub = `Move ${Math.floor(s.ply / 2) + 1} of 40. After that the Duck wins.`;
  if (s.over) sub = s.over.reason;
  $('turnLine').textContent = line;
  $('subLine').textContent = sub;
}

function renderMoves(box) {
  const groups = [];
  for (let i = 1; i < G.hist.length; i++) {
    const mover = G.hist[i - 1].turn, last = groups[groups.length - 1];
    if (last && last.c === mover) last.plies.push(i); else groups.push({ c: mover, plies: [i] });
  }
  let html = '', n = 1;
  const secret = i => {
    if (reviewing || G.watch || G.s.over || (!E.is(G.ev, 'fog') && !E.is(G.ev, 'blind')) || G.hist[i - 1].turn === viewer()) return false;
    return E.is(G.ev, 'fog') || HOME_ROWS.includes(G.hist[i].last.to >> 3);
  };
  const cell = g => g ? `<span>${g.plies.map(i => `<span class="mv${reviewing && rv.idx === i ? ' on' : ''}" data-i="${i}">${secret(i) ? '???' : esc(G.hist[i].san)}${rv.cls && rv.cls[i] ? `<span class="tagB c-${rv.cls[i]}">${tagShort(rv.cls[i])}</span>` : ''}</span>`).join(' ')}</span>` : '<span></span>';
  for (let k = 0; k < groups.length;) {
    let w = null, b = null;
    if (groups[k].c === 'w') { w = groups[k++]; if (groups[k] && groups[k].c === 'b') b = groups[k++]; }
    else b = groups[k++];
    html += `<span class="n">${n++}.</span>${cell(w)}${cell(b)}`;
  }
  box.innerHTML = html;
  const on = box.querySelector('.on');
  if (on) box.scrollTop = on.offsetTop - box.clientHeight / 2;
  else if (!reviewing) box.scrollTop = box.scrollHeight;
}

/* ---------- input ---------- */
function sqAt(x, y) {
  const r = $('board').getBoundingClientRect();
  const c = Math.floor((x - r.left) / r.width * 8), w = Math.floor((y - r.top) / r.height * 8);
  if (c < 0 || c > 7 || w < 0 || w > 7) return -1;
  const d = w * 8 + c;
  return flipped ? 63 - d : d;
}

$('board').addEventListener('pointerdown', e => {
  if (!G || reviewing) return;
  const sq = sqAt(e.clientX, e.clientY);
  if (sq < 0) return;
  if (G.build) { buildTap(sq); return; }
  if (G.duckPend) {
    if (!canDuck()) return;
    if (G.duckPend.sqs.includes(sq)) putDuck(sq);
    else if (!G.duckSeat && sq === G.duckPend.n.last.to) { G.duckPend = null; render(); }
    return;
  }
  if (sel >= 0 && G.legal.some(m => m.from === sel && m.to === sq)) { tryMove(sel, sq); return; }
  const p = G.s.b[sq];
  const mine = p && p[0] === G.s.turn && (G.mode === 'local' || p[0] === G.my);
  if (mine && myTurn()) {
    sel = sq; render();
    const el = $('board').querySelector(`[data-sq="${sq}"] .pc`);
    if (el) {
      const g = el.cloneNode(true); g.classList.add('drag'); document.documentElement.style.setProperty('--sqpx', $('board').clientWidth / 8 + 'px'); g.style.left = e.clientX + 'px'; g.style.top = e.clientY + 'px';
      document.body.appendChild(g); el.style.opacity = '.3';
      drag = { from: sq, g };
      $('board').setPointerCapture(e.pointerId);
    }
  } else { sel = -1; render(); }
});
$('board').addEventListener('pointermove', e => {
  if (!drag) return;
  drag.g.style.left = e.clientX + 'px'; drag.g.style.top = e.clientY + 'px';
});
function endDrag(e) {
  if (!drag) return;
  const d = drag; drag = null; d.g.remove();
  const sq = e ? sqAt(e.clientX, e.clientY) : -1;
  if (sq >= 0 && sq !== d.from && G.legal.some(m => m.from === d.from && m.to === sq)) tryMove(d.from, sq, true);
  else render();
}
$('board').addEventListener('pointerup', endDrag);
$('board').addEventListener('pointercancel', () => endDrag(null));

function tryMove(from, to, dropped) {
  const ms = G.legal.filter(m => m.from === from && m.to === to);
  if (!ms.length) { sel = -1; render(); return; }
  if (ms.length > 1) { promoPicker(ms, dropped); return; }
  chooseMove(ms[0], dropped);
}

/* Duck Chess: a turn is a move plus a duck square. The move waits in G.duckPend until the duck lands. */
function kingTaken(m) { const t = G.s.b[m.to]; return !!t && t[1] === 'k'; }
function chooseMove(m, dropped) {
  if (!E.is(G.ev, 'duck') || kingTaken(m)) { commit(m, false, dropped); return; }
  if (G.duckSeat) {
    const ck = G.clk ? Math.round(clockLeft(G.s.turn)) : null;
    net.send(13, { p: G.s.ply, f: m.from, t: m.to, pr: m.promo || '', ck });
    startDuck(m, dropped, ck);
  } else startDuck(m, dropped);
}
function startDuck(m, dropped, ck) {
  const mover = G.s.turn, n = E.play(G.s, m);
  n.over = null;
  if (G.duckSeat && G.clk && !G.duckAway) { G.clk[mover] = ck != null ? ck : clockLeft(mover); G.clkPause = true; }
  G.duckPend = { m, n, sqs: E.duckSquares(n) };
  if (G.duckSeat) net.save();
  sel = -1;
  if (!replaying) {
    const rook = rookPath(m, mover);
    G.anim = dropped ? (rook ? { from: rook[0], to: rook[1] } : null) : n.warp ? null : { from: m.from, to: n.last.to, rook };
    G.show = Object.assign({ moved: !dropped }, n); G.fx = n.fx.slice();
    moveSound(n, m);
  }
  render();
  if (G.my === 'd') {
    const g = G;
    clearTimeout(G.duckT);
    G.duckT = setTimeout(() => { if (G === g && canDuck()) putDuck(pick(G.duckPend.sqs)); }, 20000);
  }
}
function putDuck(sq) {
  const m = Object.assign({}, G.duckPend.m, { duck: sq });
  if (G.duckSeat) { net.send(14, { p: G.s.ply, dk: sq }); commit(m, true); }
  else commit(m, false);
}
// A move that came over the network or from a saved game: attach its duck square if it is a valid one.
function withDuck(m, dk) {
  if (!E.is(G.ev, 'duck') || !Number.isInteger(dk) || dk < 0 || kingTaken(m)) return m;
  return E.duckSquares(E.step(G.s, m)).includes(dk) ? Object.assign({}, m, { duck: dk }) : m;
}
const findMove = d => G.legal.find(x => x.from === d.f && x.to === d.t && (x.promo || '') === (d.pr || ''));
function replayMoves(list) {
  for (const mv of list || []) {
    const m = findMove(mv);
    if (!m) break;
    commit(withDuck(m, mv.dk), true);
  }
}
// With three players the Duck wins draws and long games.
function duckRule(over, ply) {
  if (!G.duckSeat || G.duckGone) return over;
  if (over && !over.winner) return { winner: 'd', reason: over.reason + '. The Duck wins draws' };
  if (!over && ply >= 80) return { winner: 'd', reason: 'Both kings survived 40 moves' };
  return over;
}

function promoPicker(ms, dropped) {
  const c = G.s.turn;
  const box = document.createElement('div');
  box.className = 'promo';
  box.innerHTML = `<div>${ms.map((m, i) => `<button data-i="${i}" aria-label="Promote to ${m.promo}" style="color:${c === 'w' ? '#fff' : '#161616'};-webkit-text-stroke:${c === 'w' ? '1.4px #161616' : '0'}">${glyph(m.promo)}</button>`).join('')}</div>`;
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) { box.remove(); sel = -1; render(); return; }
    box.remove(); chooseMove(ms[+b.dataset.i], dropped);
  });
  $('boardWrap').appendChild(box);
}

function posKey(s) {
  return s.b.join(',') + s.turn + s.castle + s.ep + s.sub + (E.is(s.ev, 'threecheck') ? '' + s.checks.w + s.checks.b : '') + (s.v ? s.v.join() : '') + (E.is(s.ev, 'shrink') ? '|' + Math.floor(s.ply / 16) : '') + (E.is(s.ev, 'lava') ? '|L' + Math.floor(s.ply / 12) : '') + (s.bomb ? '|B' + s.bomb.q + ':' + (s.bomb.at - s.ply) : '') + (s.hunt ? '|H' + s.hunt.w + ',' + s.hunt.b : '') + (s.z ? '|' + s.z.map(g => g.q + g.p + Math.max(0, g.at - s.ply)).join() : '') + (E.is(s.ev, 'gravity') ? '|' + E.countdown(s, 'gravity') : '');
}

function commit(m, remote, dropped, ck) {
  const before = G.s, waited = !!G.duckPend;
  G.duckPend = null; clearTimeout(G.duckT);
  G.s = E.play(G.s, m);
  const dk = m.duck != null ? m.duck : -1;
  G.moves.push({ f: m.from, t: m.to, pr: m.promo || '', dk });
  clockAfterMove(before.turn, G.s.turn !== before.turn || !!G.s.swapped, ck);
  const k = posKey(G.s);
  G.reps[k] = (G.reps[k] || 0) + 1;
  if (!G.s.over && G.reps[k] >= 3) G.s = Object.assign({}, G.s, { over: { winner: null, reason: 'Threefold repetition' } });
  if (G.duckSeat) G.s = Object.assign({}, G.s, { over: duckRule(G.s.over, G.s.ply) });
  G.hist.push(G.s);
  G.fx = replaying || waited ? [] : G.s.fx.slice();
  G.anim = replaying || waited ? null : dropped ? (m.castle ? { from: rookPath(m, before.turn)[0], to: rookPath(m, before.turn)[1] } : null) : G.s.warp || G.s.swapped ? null : { from: m.from, to: G.s.last.to, rook: rookPath(m, before.turn) };
  // with a duck the move was already shown while the duck was being placed; only the swap comes after it
  G.show = replaying || (waited && !G.s.swapped) ? null : Object.assign({ moved: !dropped, still: waited }, G.s);
  if (waited) { if (!replaying) snd.play('duck'); } else moveSound(G.s, m);
  G.legal = E.legalMoves(G.s);
  sel = -1;
  if (G.mode === 'local' || before.turn === G.my) G.myOffered = false;
  $('offer').hidden = true;
  if (G.mode === 'online' && !remote && !replaying) net.send(2, { p: before.ply, f: m.from, t: m.to, pr: m.promo || '', dk, ck: G.clk ? Math.round(G.clk[before.turn]) : null });
  if (replaying) return;
  if (G.mode === 'online') net.save();
  if (G.run) window.CRRun.moved(G);
  render();
  if (G.s.over) { const g = G; setTimeout(() => { if (G === g) endGame(); }, 700); return; }
  if (G.s.collapsed) toast(E.is(G.s.ev, 'lava') ? 'Lava erupted!' : 'The edge of the board collapsed!');
  if (G.s.boom != null) toast('The bomb went off!');
  if (G.mode !== 'local' && !G.watch && before.turn === G.my) window.CRAch.move(G.s, G.my, m);
  if (G.s.swapped) toast(G.mode === 'local' || G.watch ? 'Body swap! White and Black traded armies.' : 'Body swap! You now play the other army.');
  if (G.s.rose && G.s.rose.length) toast('The dead rise!');
  if (G.mode === 'local' && (E.is(G.s.ev, 'fog') || E.is(G.s.ev, 'blind')) && G.s.turn !== before.turn) toast(`${cname(G.s.turn)}'s turn. No peeking!`);
  maybeBot();
}

/* ---------- clocks ---------- */
function initClock(tc) {
  const t = TCS[tc];
  G.tc = t ? tc : 'none';
  G.clk = t ? { w: t[0] * 1000, b: t[0] * 1000, inc: t[1] * 1000 } : null;
  G.clkLive = false;
  G.clkStart = performance.now();
}
function clockLeft(c) {
  if (!G || !G.clk) return Infinity;
  let v = G.clk[c];
  if (G.clkLive && !G.clkPause && !G.s.over && G.s.turn === c) v -= performance.now() - G.clkStart;
  return v;
}
// The clock starts once both players have made a move.
function clockAfterMove(mover, switched, ck) {
  if (!G.clk) return;
  const now = performance.now();
  if (G.clkLive) { if (!G.clkPause) G.clk[mover] -= now - G.clkStart; if (switched) G.clk[mover] += G.clk.inc; }
  if (ck != null && isFinite(ck)) G.clk[mover] = ck;
  if (!G.clkLive && mover === 'b') G.clkLive = true;
  G.clkPause = false;
  G.clkStart = now;
}
function fmtClock(ms) {
  if (!isFinite(ms)) return '';
  ms = Math.max(0, ms);
  if (ms < 10000) return '0:0' + (ms / 1000).toFixed(1);
  const t = Math.ceil(ms / 1000);
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
}
function flag(c) {
  if (!G || G.s.over) return;
  G.clk[c] = 0;
  botId++; botBusy = false;
  const winnerHasMaterial = G.s.b.some(p => p && p[0] === E.opp(c) && p[1] !== 'k') || !!(G.s.z && G.s.z.some(g => g.p[0] === E.opp(c)));
  finish(winnerHasMaterial || E.is(G.s.ev, 'anti') ? { winner: E.opp(c), reason: `${G.names[c]} ran out of time` } : { winner: null, reason: 'Time out, but nobody had enough pieces left to win' });
}
setInterval(() => {
  if (!G || !G.clk || replaying) return;
  for (const c of ['w', 'b']) {
    const el = $('clk-' + c);
    if (!el) continue;
    const v = clockLeft(c);
    el.textContent = fmtClock(v);
    el.classList.toggle('low', v < 20000);
    el.classList.toggle('run', G.clkLive && !G.s.over && G.s.turn === c);
  }
  if (G.s.over || !G.clkLive) return;
  const t = G.s.turn, left = clockLeft(t);
  if (G.mode !== 'online') { if (left <= 0) flag(t); return; }
  if (G.watch) return;
  // Each player flags their own clock; if the other side goes quiet, claim the win after a short grace period.
  if ((t === G.my && left <= 0) || (t !== G.my && left <= -2500)) { flag(t); net.send(6, { l: t }); }
}, 100);

/* ---------- bot ---------- */
let botWorker = null;
function getBot() {
  if (!botWorker) {
    botWorker = new Worker('bot.js?v=12');
    botWorker.onmessage = e => {
      const { id, move } = e.data;
      if (!G || id !== botId || G.s.over) return;
      setTimeout(() => {
        if (!G || id !== botId || G.s.over) return;
        botBusy = false;
        const m = move && G.legal.find(x => x.from === move.from && x.to === move.to && (x.promo || '') === (move.promo || ''));
        if (m) { commit(withDuck(m, move.duck)); botSays(G && G.s); } else renderTurn();
      }, 250);
    };
  }
  return botWorker;
}
function maybeBot() {
  if (!G || G.mode !== 'bot' || G.build || G.s.over || G.s.turn === G.my) { botBusy = false; return; }
  botBusy = true; renderTurn();
  getBot().postMessage({ s: G.s, level: G.level, persona: G.persona || 'classic', id: ++botId });
}

/* ---------- game over ---------- */
function finish(over) {
  if (!G || G.s.over) return;
  over = duckRule(over, 0);
  G.duckPend = null; clearTimeout(G.duckT);
  G.build = null; $('build').hidden = true;
  G.s = Object.assign({}, G.s, { over });
  G.hist[G.hist.length - 1] = G.s;
  botId++; botBusy = false;
  $('offer').hidden = true;
  if (G.run) window.CRRun.moved(G);
  endGame();
}
// Rated online games: a "pending loss" is saved when the game starts and replaced by the real result,
// so closing the tab mid-game still counts as a loss.
function stat(mode, ev, score) { window.CRStats.add(mode, E.EV[ev] && E.EV[ev].parts ? 'dspin' : ev, score); window.CRAch.stats(); }
function rateGame() {
  const pend = store.get('cr.eloPend', null);
  if (G.mode !== 'online' || G.watch || !pend) return G.ratingTxt || '';
  store.set('cr.eloPend', null);
  if (G.hist.length - 1 < 2) { G.ratingTxt = 'Not rated: the game ended before both players moved.'; return G.ratingTxt; }
  const o = G.s.over;
  const d = elo.apply(!o.winner ? 0.5 : o.winner === G.my ? 1 : 0, G.oppElo || 1200);
  setWho();
  G.ratingTxt = `Your rating: ${elo.get().r} (${d >= 0 ? '+' : ''}${d})`;
  return G.ratingTxt;
}
/* Four-player chess. four.js works out who finished ahead of whom; "cr.eloPend4" holds the result to use if I never come back. */
const rate4 = {
  mine: () => elo4.get().r,
  // a fresh game: settle anything left over from a game I never returned to, then mark this one as unfinished
  start() { penalty4(); store.set('cr.eloPend4', { res: [] }); lb.init('four', true); },
  open: () => !!store.get('cr.eloPend4', null),
  hold(res) { store.set('cr.eloPend4', { res }); },
  settle(res) {
    store.set('cr.eloPend4', null);
    if (!res.length) return null;
    const d = elo4.applyAll(res);
    setWho();
    net.hello();
    return `Your four-player rating: ${elo4.get().r} (${signed(d)})`;
  },
};
function penalty4() {
  const pend = store.get('cr.eloPend4', null);
  store.set('cr.eloPend4', null);
  if (!pend || !pend.res || !pend.res.length) return;
  const d = elo4.applyAll(pend.res);
  setWho();
  toast(`You left a rated four-player game (${signed(d)}).`);
}
function abandonPenalty() {
  penalty4();
  const pend = store.get('cr.eloPend', null);
  if (!pend) return;
  store.set('cr.eloPend', null);
  const d = elo.apply(0, pend.o || 1200);
  stat('online', pend.ev || 'classic', 0);
  setWho();
  toast(`You left a rated game, so it counted as a loss (${d}).`);
}
function endGame() {
  const o = G.s.over;
  closePage();
  window.CRAch.collect(true); // anything unlocked now goes on the card instead of in a pop-up
  if (G.watch && !G.counted) window.CRAch.give('watch');
  if (G.mode !== 'local' && !G.watch && !G.counted && G.hist.length > 2) stat(G.duckSeat ? 'duck' : G.mode, G.ev, !o.winner ? 0.5 : o.winner === G.my ? 1 : 0);
  if (G.mode !== 'local' && !G.watch && !G.counted) window.CRAch.end(G);
  G.counted = true;
  render();
  let title;
  if (!o.winner) title = 'Draw';
  else if (G.mode === 'local') title = `${cname(o.winner)} wins`;
  else if (o.winner === G.my) title = 'You win!';
  else if (G.watch || G.my === 'd' || o.winner === 'd') title = `${G.names[o.winner]} wins`;
  else title = 'You lose';
  $('reviewBtn').hidden = false;
  $('againBtn').textContent = G.tm ? 'To the tournament' : G.run ? 'Back to the run' : G.watch ? 'Back to the room' : G.duckSeat ? 'Play again' : 'Spin again';
  $('overHome').hidden = !!(G.tm || G.run);
  if (G.mode === 'online' && !G.watch) net.gameDone();
  setTimeout(() => snd.play('end'), 250);
  const king = (c, down) => ({ html: `<span class="pc ${c}">${window.CRLook.glyph(c, 'k')}</span>`, name: G.names[c], down });
  const ev = E.EV[G.ev], n = Math.ceil(G.s.ply / 2), w = o.winner;
  window.CRFx.end({
    title, why: `${o.reason}.${G.tm ? window.CRT.note(G) : G.run ? window.CRRun.note(G) : ''}`,
    tone: !w ? 'draw' : G.mode === 'local' || G.watch ? 'none' : w === G.my ? 'win' : 'lose',
    kings: w === 'd' ? [{ html: '<span class="pc x">🦆</span>', name: G.names.d }] : w ? [king(w), king(E.opp(w), true)] : [king('w'), king('b')],
    chips: (ev.parts || [ev]).map(p => ({ icon: WH.icon(p.id), text: p.name })).concat({ text: `${n} move${n === 1 ? '' : 's'}` }),
    rating: rateGame(), ach: window.CRAch.collect(false),
  });
  $('over').querySelector('.endCard').focus({ preventScroll: true });
}
$('resign').addEventListener('click', () => {
  if (!G || G.s.over) return;
  const loser = G.mode === 'local' ? G.s.turn : G.my;
  if (G.mode === 'online') net.send(3, {});
  finish({ winner: E.opp(loser), reason: `${G.names[loser]} resigned` });
});

/* draw offers */
const VALS = { p: 100, n: 300, b: 320, r: 500, q: 900, f: 150, a: 120, k: 0 };
function botWantsDraw() {
  let diff = 0;
  for (const p of G.s.b) if (p && p[0] !== 'x') diff += (p[0] === G.my ? -1 : 1) * VALS[p[1]];
  if (E.is(G.s.ev, 'anti')) diff = -diff;
  return diff <= -200 || (G.s.ply >= 60 && Math.abs(diff) < 150);
}
$('drawBtn').addEventListener('click', () => {
  if (!G || G.s.over || reviewing) return;
  if (G.myOffered) { toast('You already offered a draw. Make a move first.'); return; }
  if (G.mode === 'online') { net.send(11, {}); G.myOffered = true; toast('Draw offered'); }
  else if (G.mode === 'bot') {
    if (botWantsDraw()) { toast('The bot accepts your draw offer'); finish({ winner: null, reason: 'Draw agreed' }); }
    else { G.myOffered = true; toast('The bot declines. It still thinks it can win.'); }
  } else showOffer(`${cname(G.s.turn)} offers a draw. ${cname(E.opp(G.s.turn))}, do you accept?`);
});
function showOffer(t) { $('offerTxt').textContent = t; $('offer').hidden = false; }
$('offYes').addEventListener('click', () => {
  $('offer').hidden = true;
  if (!G || G.s.over) return;
  if (G.mode === 'online') net.send(12, { a: 1 });
  finish({ winner: null, reason: 'Draw agreed' });
});
$('offNo').addEventListener('click', () => {
  $('offer').hidden = true;
  if (G && G.mode === 'online') net.send(12, { a: 0 });
});

$('flip').addEventListener('click', () => { flipped = !flipped; render(); if (reviewing) drawArrows(); });
function clearGame() {
  botId++; botBusy = false; reviewing = false; drag = null;
  if (G) clearTimeout(G.duckT);
  G = null; stopSf();
}
// In a tournament or a Roulette Run every "home" button goes to the page of that room. Only its own Leave button leaves the room.
function goHome(leave) {
  if (leave !== true && net.hub()) {
    if (G && G.s.over) { reviewing = false; stopSf(); }
    net.hub().show();
    return;
  }
  window.CR4.stop();
  botId++; botBusy = false; reviewing = false; G = null; stopSf();
  net.leave();
  history.replaceState(null, '', location.pathname);
  view('home');
}
$('homeBtn').addEventListener('click', () => {
  if (G && G.watch) { net.stopWatching(); return; }
  if (G && (G.tm || G.run)) { goHome(); return; }
  if (G && !G.s.over && G.mode === 'online' && G.my !== 'd') { net.send(3, {}); finish({ winner: E.opp(G.my), reason: `${G.names[G.my]} left the game` }); }
  goHome();
});
$('overHome').addEventListener('click', goHome);
$('rvHome').addEventListener('click', goHome);
$('logo').addEventListener('click', goHome);
function again() {
  if (window.CR4.active()) { window.CR4.again(); return; }
  if (G && G.watch) { net.stopWatching(); return; }
  if (!G || net.hub()) return goHome();
  stopSf();
  if (G.mode === 'online') {
    net.askAgain();
    return;
  }
  const o = { mode: G.mode, my: G.mode === 'bot' ? (G.myPref === 'r' ? pick(['w', 'b']) : G.myPref) : null, level: G.level, persona: G.persona, myPref: G.myPref, tc: tcPick };
  o.names = G.mode === 'bot' ? botNames(o.my, o.level, o.persona) : G.names;
  localSpinScreen((ev, seed) => startGame(Object.assign(o, { ev, seed })));
}
$('againBtn').addEventListener('click', again);
$('rvAgain').addEventListener('click', again);

function toGame() {
  if (!G) return;
  view('game');
  $('side').appendChild($('chat')); $('chat').hidden = false;
  render();
}
function quitTour() {
  if (G && !G.s.over && G.tm && !G.watch) { net.send(3, {}); finish({ winner: E.opp(G.my), reason: `${G.names[G.my]} left the game` }); }
  goHome(true);
}

/* Roulette Run: a bot game that belongs to a round. old = the moves so far, after a refresh. */
function runGame(p, old) {
  botId++; botBusy = false; stopSf(); reviewing = false; drag = null;
  const o = { mode: 'bot', run: p.run, my: p.my, level: p.level, myPref: p.my, names: botNames(p.my, p.level), ev: p.ev, seed: p.seed, tc: 'none' };
  if (old) {
    startGame(Object.assign(o, { army: old.army, restoring: true }));
    if (G.build) return;
    replaying = true;
    try { replayMoves(old.moves); } finally { replaying = false; }
    G.anim = null; G.fx = [];
    render(); maybeBot();
    return;
  }
  G = null;
  doSpin(p.deck, p.ev, p.seed, () => { if (window.CRRun.wants(p.run)) startGame(o); else if (net.hub()) net.hub().show(); });
  $('spinSub').textContent = `Round ${p.run.r + 1}. You play ${cname(p.my)} against the ${p.level} bot. Spinning...`;
}
function runTimeUp() { if (G && G.run && !G.s.over) finish({ winner: E.opp(G.my), reason: 'The round ran out of time' }); }

/* ---------- bot personalities ---------- */
// How each one plays lives in bot.js. Here: its name, a one-line description, and what it says during a game.
const PERSONA = {
  classic: { name: 'Bot', note: 'Plays it straight. No personality, no mercy.' },
  coward: { name: 'The Coward', note: 'Hates losing pieces. Hides at home and dodges every trade.', say: {
    start: ['please be gentle.', 'i\'ll just stay over here.', 'can we call it a draw already?'],
    cap: ['sorry! it was an accident!', 'i didn\'t mean that.', 'oh no. now you\'re angry.'],
    check: ['check! please don\'t hurt me.', 'check... is that bad for you or for me?'] } },
  kamikaze: { name: 'The Kamikaze', note: 'Charges forward and trades everything. Sometimes for nothing.', say: {
    start: ['no retreat. no surrender. no plan.', 'everyone forward!', 'i\'m here to trade everything.'],
    cap: ['worth it.', 'for glory!', 'i\'ll trade you for that. and that.'],
    check: ['CHAAARGE!', 'here i come!'] } },
  pawnstorm: { name: 'Pawn Storm', note: 'Throws every pawn up the board as fast as it can.', say: {
    start: ['the pawns are coming.', 'eight pawns. one direction.'],
    cap: ['pawn power.', 'never underestimate a pawn.'],
    check: ['a pawn says hi.', 'keep marching!'] } },
  showoff: { name: 'The Show-off', note: 'Walks its king into the middle of the board. On purpose.', say: {
    start: ['watch this.', 'my king doesn\'t hide. my king performs.'],
    cap: ['too easy.', 'did you see that?'],
    check: ['check. obviously.', 'and the crowd goes wild.'] } },
  copycat: { name: 'The Copycat', note: 'Copies your moves, mirrored, whenever it safely can.', say: {
    start: ['you go first. i\'ll take it from there.', 'monkey see, monkey do.'],
    cap: ['i learned that from you.', 'copied that one too.'],
    check: ['check. you taught me that.', 'check! just like you.'] } },
};
let personaPick = store.get('cr.persona', 'classic');
if (!PERSONA[personaPick]) personaPick = 'classic';
$('persona').value = personaPick;
const showPersona = () => { $('personaNote').textContent = PERSONA[personaPick].note; };
showPersona();
$('persona').addEventListener('change', () => { personaPick = PERSONA[$('persona').value] ? $('persona').value : 'classic'; store.set('cr.persona', personaPick); showPersona(); });
// The bot talks now and then: at the start, when it captures, when it gives check.
function botSays(s, start) {
  const P = G && PERSONA[G.persona], lines = P && P.say;
  if (!lines || !s || (!start && (s.over || s.turn !== G.my))) return;
  const k = start ? 'start' : s.gaveCheck ? 'check' : s.captured ? 'cap' : '';
  if (!k || (!start && Math.random() > (k === 'check' ? 0.6 : 0.4))) return;
  toast(`${P.name}: "${pick(lines[k])}"`);
}

/* ---------- home buttons ---------- */
function botNames(my, level, persona) {
  const P = PERSONA[persona] && persona !== 'classic' ? PERSONA[persona].name : 'Bot';
  const bot = `${P} (${level})`;
  return my === 'w' ? { w: myName, b: bot } : { w: bot, b: myName };
}
$('playBot').addEventListener('click', () => {
  const pref = $('botColor').value, my = pref === 'r' ? pick(['w', 'b']) : pref, level = $('level').value, persona = personaPick;
  localSpinScreen((ev, seed) => { startGame({ mode: 'bot', my, level, persona, myPref: pref, names: botNames(my, level, persona), ev, seed, tc: tcPick }); setTimeout(() => botSays(G && G.s, true), 600); });
});
$('playLocal').addEventListener('click', () => {
  localSpinScreen((ev, seed) => startGame({ mode: 'local', my: null, names: { w: 'White', b: 'Black' }, ev, seed, tc: tcPick }));
});

/* ---------- online (our own server if config.js has one, with Photon as the backup) ---------- */
const net = (() => {
  let c = null, inLobby = false, pending = null, quick = false, rejoining = false, busy = false, wantSync = false, lastDuck = 0;
  // Moves that arrive while my wheel is still spinning. The other player's wheel may finish first (a faster phone, or
  // mine was paused in the background), so they can move before my game exists. Keep those and play them when it starts.
  let early = null;
  const GAME_CODES = [2, 3, 6, 11, 12, 13, 14, 16];
  const waitT = {};
  const names = {}, elos = {}, elos4 = {};
  // Watching: iWatch = I chose to sit out, watchers = others who did. In tournaments "viewers" are people who follow
  // my match (player number -> match) and watchKey is the match I follow.
  const watchers = {}, viewers = {};
  let iWatch = !!ss.get('cr.watch'), autoWatch = true, watchKey = '', kind = 2;
  // One id per browser tab, kept across refreshes so Photon lets us back into our seat.
  // It works like a key to that seat, so it is never sent to other players and cannot be guessed.
  let uid = ss.get('cr.uid');
  if (!uid) { uid = 'u' + [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); ss.set('cr.uid', uid); }
  // via: 'pi' = our own server, 'photon' = the backup. If ours does not answer we use Photon for a minute.
  let via = '', piOff = 0, piTries = 0, lastAct = null, wanted = '';
  const Safe = window.CRSafe;
  const ROOM_OPTS = n => ({ maxPlayers: n, playerTTL: 60000, emptyRoomLiveTime: 60000 });
  const LBC = () => Photon.LoadBalancing.LoadBalancingClient;
  const status = (t, err) => { for (const id of ['netStatus', 'roomStatus']) { $(id).textContent = t; $(id).classList.toggle('err', !!err); } };
  const myNr = () => (c && c.myActor() ? c.myActor().actorNr : 0);
  const inRoom = () => !!(c && c.isJoinedToRoom());
  // myRoomActorsArray() lists someone who refreshed twice, so use the list keyed by player number.
  // Tournament rooms have 5-letter codes, Roulette Runs have 6, normal rooms have 4. (Quick match: longer.)
  const isT = () => inRoom() && c.myRoom().name.length === 5;
  const isRun = () => inRoom() && c.myRoom().name.length === 6;
  const hub = () => (isT() ? window.CRT : isRun() ? window.CRRun : null); // the page that belongs to this kind of room
  const showRoom = () => { if (hub()) hub().show(); else { view('room'); renderRoom(); } };
  const roomOpen = () => !!hub() || !$('room').hidden;
  const actors = () => (inRoom() ? Object.values(c.myRoomActors()).sort((a, b) => a.actorNr - b.actorNr) : []);
  // Photon keeps its "suspended" flag after someone reconnects, so keep our own note of who is away.
  const awayNow = {};
  const isAway = a => (a.actorNr in awayNow ? awayNow[a.actorNr] : !!a.suspended);
  const opp = () => actors().find(a => a.actorNr !== myNr()) || null;
  // The host is whoever has been in the room longest and is still connected.
  const hostNr = () => { const a = actors(); return (a.find(x => !isAway(x)) || a[0] || {}).actorNr; };
  const isHost = () => inRoom() && hostNr() === myNr();
  const oppName = nr => names[nr] || 'Opponent';
  const nameOf = nr => (nr === myNr() ? myName : oppName(nr));
  // Which seat (w, b or d for the Duck) does this player have in the current game?
  const seatOf = nr => (G && G.nr ? Object.keys(G.nr).find(k => G.nr[k] === nr) : null);
  const hello = () => send(10, { w: iWatch ? 1 : 0, n: myName, e: elo.get().r, f: elo4.get().r });
  // The people who take part in the next game: the first four who did not choose to watch.
  const players = () => { const a = actors(); return quick || hub() ? a : a.filter(x => !(x.actorNr === myNr() ? iWatch : watchers[x.actorNr])).slice(0, 4); };
  const tmKey = tm => (tm ? [tm.s, tm.r, tm.m].join() : '');
  const iAmWatching = () => !!(G && G.watch) || window.CR4.watching();
  const gameOn = () => G && G.mode === 'online' && !G.s.over;

  // Let go of a connection without hearing from it again.
  function drop() {
    const old = c; c = null; inLobby = false;
    if (!old) return;
    for (const k in old) if (/^on[A-Z]/.test(k) && typeof old[k] === 'function') old[k] = () => {};
    old.disconnect();
  }
  // Before something new: go back to our own server if we are only on the backup.
  function fresh() { wanted = ''; if (c && via === 'photon' && CFG.server && !inRoom() && Date.now() > piOff) drop(); }
  // The game was lost because of the server, not because of a player: nobody loses rating.
  // other = it goes on in another tab, so leave the rating to that one.
  function cancelGame(why, other) {
    rejoining = false; wantSync = false; pending = null;
    const four = store.get('cr.eloPend4', null);
    ss.del('cr.rj'); ss.del('cr.snap'); store.set('cr.eloPend4', null);
    if (!other) store.set('cr.eloPend', null);
    if (G && (G.mode === 'online' || G.run)) clearGame();
    window.CR4.stop(); window.CRT.stop(); window.CRRun.stop();
    if (other && four) store.set('cr.eloPend4', four);
    view('home'); status(why, true);
  }
  // Our own server does not answer.
  async function piGone() {
    const act = pending; pending = null;
    if (!rejoining) { piOff = Date.now() + 60000; if (act) connect(act, 'photon'); return; }
    if (!ss.get('cr.rj')) { rejoining = false; return; } // they left meanwhile
    if (++piTries < 10) { status('Reconnecting to your game...'); setTimeout(() => { if (rejoining && !c) connect(act, 'pi'); }, 4000); return; }
    const online = await fetch('config.js?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok, () => false);
    if (online) cancelGame('The game server is down, so your game was cancelled. It does not count.');
    else { rejoining = false; view('home'); status('You seem to be offline. Check your internet connection and reload.', true); }
  }

  function connect(action, only) {
    const pi = !!CFG.server && only !== 'photon' && (only === 'pi' || Date.now() > piOff);
    lastAct = action;
    if (!pi && (!window.Photon || !Photon.LoadBalancing) && !(c && inLobby)) { status('Online play could not load. Check your internet connection and reload.', true); return; }
    if (!pi && !CFG.photonAppId && !(c && inLobby)) { status('No Photon App ID set in config.js.', true); return; }
    if (c && inLobby) { action(); return; }
    pending = action;
    if (c) return;
    status('Connecting...');
    via = pi ? 'pi' : 'photon';
    const L = pi ? null : LBC(), LOBBY = pi ? 'lobby' : L.State.JoinedLobby, OFF = pi ? 'off' : L.State.Disconnected;
    let up = false;
    c = pi ? new window.CRRelay(CFG.server) : new L(Photon.ConnectionProtocol.Wss, CFG.photonAppId, (CFG.appVersion || '1.0') + '-8');
    c.setUserId(uid);
    c.onStateChange = st => {
      inLobby = st === LOBBY;
      if (inLobby) { up = true; piTries = 0; }
      if (inLobby) { if (!rejoining) status(''); if (pending) { const a = pending; pending = null; a(); } }
      if (st === OFF) {
        const code = pi ? c.closeCode : 0;
        inLobby = false; c = null;
        if (pi && !up) { piGone(); return; }
        if (code === 4001) { cancelGame('This game was opened in another tab, so it carries on there.', true); return; }
        const rj = ss.get('cr.rj');
        if ((gameOn() || window.CR4.running() || window.CRT.playing() || window.CRRun.playing()) && rj) { toast('Connection lost. Reconnecting...'); setTimeout(() => rejoin(rj.room, rj.quick), 1500); }
        else if (pi && rj) { ss.del('cr.rj'); busy = false; if (roomOpen() || !$('tour').hidden || !$('run').hidden) view('home'); status('The connection to the room was lost. Please make a new one.', true); }
      }
    };
    c.onError = (code, msg) => status('Connection problem: ' + msg, true);
    c.onOperationResponse = (code, msg) => {
      if (code === 0) return;
      // a code that our own server does not know may belong to a room on the backup
      if (pi && !rejoining && window.Photon && CFG.photonAppId && (code === 32757 || (code === 32758 && wanted))) { const a = lastAct; drop(); connect(a, 'photon'); return; }
      if (rejoining) {
        const was = ss.get('cr.rj');
        if (pi && was && was.boot !== c.boot) { cancelGame('The game server restarted, so your game was cancelled. It does not count.'); return; }
        rejoining = false; ss.del('cr.rj');
        abandonPenalty();
        if (G && (G.run || (G.mode === 'online' && !G.s.over))) clearGame();
        window.CR4.stop(); window.CRT.stop(); window.CRRun.stop();
        view('home');
        status('Your last game is over, so you could not rejoin it.', true);
        return;
      }
      if (code === 32758) status('That room does not exist. Check the code.', true);
      else if (code === 32765) status('That room is full.', true);
      else status(msg || 'Something went wrong', true);
      if (!inRoom() && !$('room').hidden) view('home');
    };
    c.onJoinRoom = () => {
      for (const k in awayNow) delete awayNow[k];
      $('netStatus').textContent = '';
      ss.set('cr.rj', { room: c.myRoom().name, quick, via, boot: c.boot || '' });
      autoWatch = true;
      hello();
      if (hub()) hub().load();
      history.replaceState(null, '', quick ? location.pathname : '?room=' + c.myRoom().name);
      if (isRun()) {
        // everybody keeps their own game here, so only the standings have to be asked for
        rejoining = false; autoWatch = false;
        if (opp()) send(8, {});
        if (!(G && G.run && !G.s.over)) showRoom();
        return;
      }
      if (rejoining) {
        rejoining = false;
        if (opp()) {
          autoWatch = false; wantSync = true; send(8, {}); // ask the others for the game so far
          setTimeout(() => { if (wantSync && inRoom()) { wantSync = false; restore({ lobby: true }); } }, 3000);
        }
        else restore({ lobby: true });
        return;
      }
      if (isT() && opp()) send(8, {}); // a tournament may be running already
      showRoom();
    };
    c.onActorJoin = a => {
      awayNow[a.actorNr] = false;
      if (a.actorNr === myNr()) return;
      hello();
      if (waitT[a.actorNr]) {
        clearTimeout(waitT[a.actorNr]); delete waitT[a.actorNr];
        toast(`${oppName(a.actorNr)} is back`); chatLine('Game', `${oppName(a.actorNr)} reconnected.`);
        if (gameOn() && seatOf(a.actorNr) === 'd') G.duckAway = false;
      } else if (!hub() && (gameOn() || spinning || window.CR4.running())) send(15, { b: 1 }); // someone new: tell them a game is on
      if (G && G.watch && isT() && seatOf(a.actorNr)) setTimeout(() => net.resync(), 2500); // their list of viewers is gone after a refresh
      window.CR4.refresh();
      if (roomOpen()) renderRoom();
      if (isHost() && quick && !G) setTimeout(() => { if (opp() && !G) hostStart(); }, 1500);
    };
    c.onActorSuspend = a => {
      if (a.actorNr === myNr()) return;
      awayNow[a.actorNr] = true;
      const gone = () => { delete waitT[a.actorNr]; };
      if (window.CR4.running() && window.CR4.seated(a.actorNr)) {
        chatLine('Game', `${oppName(a.actorNr)} disconnected. A bot plays for them until they are back.`);
        waitT[a.actorNr] = setTimeout(gone, 60000); window.CR4.refresh();
      } else if (gameOn() && seatOf(a.actorNr) === 'd') {
        waitT[a.actorNr] = setTimeout(gone, 60000); duckLeft(`${oppName(a.actorNr)} (the Duck) disconnected.`);
      } else if (gameOn() && seatOf(a.actorNr)) {
        toast(`${oppName(a.actorNr)} disconnected. They have 60 seconds to come back.`);
        chatLine('Game', `${oppName(a.actorNr)} disconnected. Waiting up to 60 seconds...`);
        clearTimeout(waitT[a.actorNr]);
        waitT[a.actorNr] = setTimeout(() => { gone(); if (gameOn()) finish({ winner: E.opp(seatOf(a.actorNr)), reason: `${oppName(a.actorNr)} abandoned the game` }); }, 60000);
      } else if (roomOpen()) renderRoom();
    };
    c.onActorLeave = a => {
      if (a.actorNr === myNr()) return;
      clearTimeout(waitT[a.actorNr]); delete waitT[a.actorNr];
      const seat = seatOf(a.actorNr);
      delete watchers[a.actorNr]; delete viewers[a.actorNr];
      if (window.CR4.running() && window.CR4.seated(a.actorNr)) { chatLine('Game', `${oppName(a.actorNr)} left. A bot takes over.`); window.CR4.left(a.actorNr); }
      else if (gameOn() && seat === 'd') duckLeft(`${oppName(a.actorNr)} (the Duck) left.`, true);
      else if (gameOn() && seat) finish({ winner: E.opp(seat), reason: `${oppName(a.actorNr)} left the game` });
      else if (roomOpen()) { if (actors().length < 2) busy = false; renderRoom(); }
      else if (!gameOn()) toast(`${oppName(a.actorNr)} left the room`);
    };
    c.onEvent = (code, d, from) => {
      d = d && typeof d === 'object' ? d : {};
      if (code === 1) d = Safe.start(d);
      if (code === 9) d = isRun() ? { t: Safe.run(d.t) } : isT() ? { t: Safe.tour(d.t), game: d.game ? Safe.game(d.game) : null } : Safe.game(d);
      if (code === 34) d = { game: d.game ? Safe.game(d.game) : null };
      if (code === 20 && !Safe.seats(d.seats)) return;
      awayNow[from] = false;
      if (early && GAME_CODES.includes(code)) { early.push([code, d, from]); return; }
      if (GAME_CODES.includes(code) && !seatOf(from)) return; // a move or offer from someone who is not in my game
      if (code === 33) { // someone wants to follow my match, or stops
        if (!d.on) { delete viewers[from]; return; }
        viewers[from] = String(d.k);
        pushView(from);
        return;
      }
      if (code === 34) {
        if (!isT() || !watchKey || !d.game || tmKey(d.game.tm) !== watchKey || (gameOn() && !G.watch) || spinning) return;
        if (d.game.over && !(G && G.watch)) { toast('That game has just finished'); watchKey = ''; return; }
        if (G && G.watch && G.seed === d.game.seed && d.game.moves.length <= G.moves.length && !d.game.over && !(G.build && d.game.army)) return;
        restore(d.game);
        return;
      }
      if (isRun() && ![5, 8, 9, 10].includes(code)) { if (code >= 40) window.CRRun.onEvent(code, d, from); return; }
      if (code >= 40) return;
      if (code >= 30) { if (isT()) window.CRT.onEvent(code, d, from); return; }
      if (code === 10) {
        names[from] = String(d.n || 'Player').slice(0, 16);
        watchers[from] = !!d.w;
        elos[from] = Math.max(100, Math.min(4000, parseInt(d.e, 10) || 1200));
        elos4[from] = Math.max(100, Math.min(4000, parseInt(d.f, 10) || 1200));
        if (roomOpen()) renderRoom();
        const oc = seatOf(from);
        if (oc) { G.names[oc] = names[from]; if (G.elo && oc !== 'd') G.elo[oc] = elos[from]; render(); }
      } else if (code === 1) onStart(d);
      else if (code >= 20 && code < 30) { if (code === 20) { busy = false; wantSync = false; G = null; kind = d.team ? 'team' : 4; } window.CR4.onEvent(code, d, from); }
      else if (code === 13) {
        if (!gameOn() || !G.duckSeat || G.duckPend || d.p !== G.s.ply || seatOf(from) !== G.s.turn) return;
        const m = findMove(d);
        if (m) startDuck(m, false, d.ck);
      } else if (code === 14) {
        if (!gameOn() || !G.duckPend || d.p !== G.s.ply || !G.duckPend.sqs.includes(d.dk)) return;
        commit(Object.assign({}, G.duckPend.m, { duck: d.dk }), true);
      } else if (code === 15) {
        if (iAmWatching() || gameOn() || spinning) return;
        busy = !!d.b;
        if (busy && autoWatch) askWatch(); else if (roomOpen()) renderRoom();
      }
      else if (code === 16) { if (gameOn() && 'wb'.includes(seatOf(from))) onArmy(d, seatOf(from)); }
      else if (code === 2) {
        if (gameOn() && d.p > G.s.ply) { net.resync(); return; } // we missed a move
        if (!gameOn() || d.p !== G.s.ply) return;
        const m = findMove(d);
        if (m) commit(withDuck(m, d.dk), true, false, d.ck);
      } else if (code === 3) {
        const seat = seatOf(from);
        if (gameOn() && seat && seat !== 'd') finish({ winner: E.opp(seat), reason: `${oppName(from)} resigned` });
      } else if (code === 4) {
        if (isHost() && !busy && !gameOn() && !window.CR4.running()) { toast(`${oppName(from)} wants a rematch`); rematch(); }
      } else if (code === 5) chatLine(oppName(from), d.t);
      else if (code === 6) {
        if (gameOn() && (d.l === 'w' || d.l === 'b')) flag(d.l);
      } else if (code === 8) {
        if (isRun()) { send(9, { t: window.CRRun.state() }, false, [from]); window.CRRun.board(from); }
        else if (isT()) send(9, { t: window.CRT.state(), game: G && G.tm && seatOf(from) ? snapshot() : null }, false, [from]);
        else if (!busy && !iAmWatching()) send(9, snapshot(), false, [from]);
      }
      else if (code === 9 && isRun()) window.CRRun.merge(d.t);
      else if (code === 9 && isT()) {
        window.CRT.merge(d.t);
        // take my opponent's copy of the game only if it is this match and has moves I missed
        if (!wantSync || !d.game || !window.CRT.wants(d.game.tm)) return;
        wantSync = false;
        if (!gameOn() || !window.CRT.wants(G.tm) || d.game.over || d.game.moves.length > G.moves.length) restore(d.game);
      } else if (code === 9) { if (wantSync) { wantSync = false; restore(d, from); } }
      else if (code === 11) {
        if (gameOn() && G.watch) chatLine('Game', `${oppName(from)} offers a draw.`);
        else if (gameOn()) showOffer(`${oppName(from)} offers a draw. Do you accept?`);
      } else if (code === 12) {
        if (!gameOn()) return;
        if (d.a) finish({ winner: null, reason: 'Draw agreed' });
        else if (G.watch) chatLine('Game', `${oppName(from)} declined the draw.`);
        else toast(`${oppName(from)} declined the draw`);
      }
    };
    if (pi) c.connect(); else c.connectToRegionMaster(CFG.region || 'eu');
  }

  function send(code, data, all, to) {
    if (!inRoom()) return;
    // in a tournament, moves and offers only go to my opponent and to whoever follows this match
    if (isT() && G && G.tm && [2, 3, 6, 11, 12, 16].includes(code)) { if (G.watch) return; to = [G.nr[E.opp(G.my)]].concat(fans()); }
    c.raiseEvent(code, data, to ? { targetActors: to } : { receivers: all ? 1 : 0 }); // 1 = everyone including me, 0 = the others
  }

  // People following my tournament match, and the game so far for them.
  const fans = () => (G && G.tm && !G.watch ? Object.keys(viewers).map(Number).filter(n => viewers[n] === tmKey(G.tm) && actors().some(a => a.actorNr === n)) : []);
  function pushView(nr) {
    if (!G || !G.tm || G.watch || spinning) return;
    const to = nr ? fans().filter(n => n === nr) : fans();
    if (to.length && (G.my === 'w' || !net.present(G.nr.w))) send(34, { game: snapshot() }, false, to);
  }
  // Ask for the game that is being played in this room, to watch it.
  function askWatch() {
    if (wantSync) return;
    wantSync = true; autoWatch = false;
    send(8, {});
    setTimeout(() => { if (wantSync && !gameOn()) { wantSync = false; if (roomOpen()) renderRoom(); } }, 4000);
  }

  function snapshot() {
    if (window.CR4.online()) return { four: window.CR4.snapshot() };
    if (!G || G.mode !== 'online') return { lobby: true };
    const w = G.duckPend && G.duckSeat ? G.duckPend.m : null;
    return {
      tm: G.tm || null, ev: G.ev, seed: G.seed, deck: G.deck, white: G.nr.w, black: G.nr.b, duck: G.nr.d || 0, away: !!G.duckAway, gone: !!G.duckGone, wait: w ? { f: w.from, t: w.to, pr: w.promo || '' } : null, moves: G.moves, army: G.army || null, tc: G.tc, over: G.s.over || null,
      clk: G.clk ? { w: Math.round(clockLeft('w')), b: Math.round(clockLeft('b')), inc: G.clk.inc, live: G.clkLive } : null,
    };
  }

  function save() { if (inRoom() && !replaying && !iAmWatching()) ss.set('cr.snap', { room: c.myRoom().name, d: snapshot() }); }

  // Rebuild the game after a refresh by replaying every move the opponent sends back.
  function restore(d, from) {
    if (d.lobby) {
      // nobody else has the game (they may have refreshed too): fall back to this tab's own copy
      const own = ss.get('cr.snap');
      if (busy) autoWatch = true; // they are still at the wheel: follow along once the game starts
      if (!own || own.room !== c.myRoom().name || own.d.over || (isT() && !window.CRT.wants(own.d.tm))) { if (!gameOn()) showRoom(); return; }
      d = own.d;
    }
    if (d.four) { G = null; busy = false; kind = d.four.team ? 'team' : 4; if (!window.CR4.restore(d.four)) showRoom(); return; }
    const st = seats(d), my = st.my, had = G && G.watch;
    if (st.watch && d.over && !had) { busy = false; showRoom(); return; }
    busy = false; kind = d.duck ? 3 : 2;
    startGame(Object.assign(st, { tm: d.tm || null, ev: E.EV[d.ev] ? d.ev : 'classic', seed: d.seed, tc: d.tc, deck: d.deck, army: d.army || null, ended: !!d.over, restoring: true, duckAway: !!d.away && my !== 'd', duckGone: !!d.gone }));
    replaying = true;
    try {
      replayMoves(d.moves);
      const wm = d.wait && !d.over && findMove(d.wait);
      if (wm) startDuck(wm);
    } finally { replaying = false; }
    if (d.clk && G.clk) { G.clk.w = d.clk.w; G.clk.b = d.clk.b; G.clkLive = !!d.clk.live; G.clkPause = !!G.duckPend; G.clkStart = performance.now(); }
    G.anim = null; G.fx = [];
    if (!G.build) render();
    if (d.over) { G.counted = !store.get('cr.eloPend', null); G.s = Object.assign({}, G.s, { over: d.over }); G.hist[G.hist.length - 1] = G.s; endGame(); }
    else if (!had) toast(st.watch ? `You are watching ${G.names.w} vs ${G.names.b}` : `Reconnected. You are ${cname(my)}.`);
  }
  // Turn the player numbers in a start or sync message into names, ratings and my own seat.
  function seats(d) {
    const nr = { w: d.white, b: d.black };
    if (d.duck) nr.d = d.duck;
    const my = Object.keys(nr).find(k => nr[k] === myNr());
    // nobody's seat is mine: I am watching
    const r = n => (n === myNr() ? elo.get().r : elos[n] || 1200);
    const nm = {};
    for (const k in nr) nm[k] = nameOf(nr[k]);
    return { mode: 'online', my: my || null, watch: !my, nr, names: nm, elo: { w: r(nr.w), b: r(nr.b) }, oppElo: !my || my === 'd' ? 1200 : r(nr[E.opp(my)]), duckSeat: !!d.duck };
  }
  // The Duck is gone: from now on the players place the duck themselves.
  function duckLeft(why, gone) {
    G.duckAway = true; G.duckGone = !!gone;
    if (G.duckPend) { G.clkPause = false; G.clkStart = performance.now(); }
    toast(why + ' Players place the duck themselves.'); chatLine('Game', why + ' Players now place the duck themselves.');
    render();
  }

  function renderRoom() {
    if (!inRoom()) return;
    if (hub()) { hub().draw(); return; }
    $('roomCode').textContent = quick ? 'Quick match' : c.myRoom().name;
    $('roomCode').style.fontSize = quick ? 'clamp(30px,7vw,48px)' : '';
    $('copyLink').hidden = quick;
    const all = actors(), ps = players(), n = ps.length, host = isHost(), extra = all.length - n;
    $('players').innerHTML = all.map(a => `<div>${esc(nameOf(a.actorNr))}${a.actorNr === myNr() ? ' (you)' : ''} · ${a.actorNr === myNr() ? elo.get().r : elos[a.actorNr] || '...'}${quick ? '' : ` · 4P ${a.actorNr === myNr() ? elo4.get().r : elos4[a.actorNr] || '...'}`}${a.actorNr === hostNr() ? ' · host' : ''}${ps.includes(a) ? '' : ' · watching'}${isAway(a) ? ' (reconnecting...)' : ''}</div>`).join('') +
      (quick ? (n < 2 ? '<div class="wait">Looking for an opponent...</div>' : '') : n < 4 ? `<div class="wait">${n < 2 ? 'Waiting for a friend to join...' : `Room for ${4 - n} more`}</div>` : '');
    const ready = host && !quick && !busy;
    $('hostSpin').hidden = !(ready && (n === 2 || n === 3));
    $('hostSpin').textContent = n === 3 ? 'Duck Chess for 3' : 'Spin the wheel';
    $('hostFour').hidden = !(ready && n >= 2);
    const bots = n === 4 ? '' : ` (${4 - n} bot${n === 3 ? '' : 's'})`;
    $('hostFour').textContent = 'Four-player chess' + bots;
    $('hostTeam').hidden = $('hostFour').hidden; $('hostTeam').textContent = '2v2 teams' + bots;
    $('roomWatch').hidden = quick || (!iWatch && all.length < 3 && !extra);
    $('roomWatch').textContent = iWatch ? 'Join the next game' : 'Just watch';
    $('roomSee').hidden = !busy;
    $('tcRow').hidden = !(host && (n < 4)); $('deckRow').hidden = !(host && !quick && n < 3);
    $('roomStatus').textContent = busy ? 'A game is being played in this room. You can watch it, or join the next one.'
      : n < 2 ? (quick ? '' : `Send the invite link or the code to your friends. Up to 4 can play${extra ? '' : ', and 4 more can watch'}.`)
      : !host ? 'Waiting for the host to start...' : quick ? 'Opponent found! Spinning...'
      : n === 3 ? 'Three players: two play Duck Chess, the third one is the duck.' : 'Ready when you are.';
    $('roomStatus').classList.remove('err');
  }

  function hostStart() {
    const all = players();
    if (!isHost() || busy || gameOn() || window.CR4.running() || all.some(isAway) || spinning) return;
    const seed = (Math.random() * 2 ** 31) | 0;
    let nrs = all.map(a => a.actorNr);
    if (nrs.length === 3) {
      // the duck job goes round: whoever had it last time plays this time
      const i = nrs.indexOf(lastDuck), duck = i >= 0 ? nrs[(i + 1) % 3] : pick(nrs);
      nrs = nrs.filter(x => x !== duck);
      if (Math.random() < 0.5) nrs.reverse();
      send(1, { seed, ev: 'duck', deck: ['duck'], white: nrs[0], black: nrs[1], duck, tc: tcPick }, true);
      return;
    }
    if (nrs.length !== 2) return;
    const ev = E.pickEvent(deckOn, seed);
    if (Math.random() < 0.5) nrs.reverse();
    send(1, { seed, ev, deck: deckOn, white: nrs[0], black: nrs[1], duck: 0, tc: tcPick }, true);
  }
  function hostFour(team) {
    const all = players();
    if (!isHost() || busy || spinning || gameOn() || window.CR4.running() || all.length < 2 || all.length > 4) return;
    const order = all.map(a => ({ nr: a.actorNr, name: nameOf(a.actorNr) }));
    while (order.length < 4) order.push({ nr: 0, name: 'Bot' });
    for (let i = 3; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    // two friends in a 2v2 play on the same side
    if (team && all.length === 2) { const h = order.filter(x => x.nr), k = Math.floor(Math.random() * 2); for (let i = 0; i < 4; i++) order[i] = i % 2 === k ? h.pop() : { nr: 0, name: 'Bot' }; }
    send(20, { team: team ? 1 : 0, seats: order, seed: (Math.random() * 2 ** 31) | 0 }, true);
  }
  // Play again: same kind of game if the number of players still fits, otherwise back to the room to choose.
  function rematch() {
    const n = players().length;
    if (kind === 4 || kind === 'team') hostFour(kind === 'team');
    else if (n === kind) hostStart();
    else { view('room'); renderRoom(); }
  }

  function onStart(d) {
    if (d.unknown) { early = null; showRoom(); const msg = 'Your friend has a newer version of the game. Press Ctrl+F5 to refresh, then start again.'; status(msg, true); toast(msg); return; }
    const st = seats(d), my = st.my;
    wantSync = false; autoWatch = false; kind = d.duck ? 3 : 2;
    if (watchKey) unfollow();
    busy = false; lastDuck = d.duck || 0;
    window.CR4.stop();
    botId++; stopSf(); reviewing = false;
    const deck = (Array.isArray(d.deck) ? d.deck : []).filter(id => E.EV[id]);
    const ev = E.EV[d.ev] ? d.ev : 'classic';
    early = [];
    doSpin(deck.length ? deck : [ev], ev, d.seed, () => {
      const held = early || []; early = null;
      if (!inRoom()) return;
      busy = false;
      if (d.tm && !window.CRT.wants(d.tm)) { showRoom(); return; } // decided while the wheel was spinning
      startGame(Object.assign(st, { ev, seed: d.seed, tc: d.tc, deck, tm: d.tm || null }));
      // play what the other side already did while my wheel was still turning
      for (const [code, x, from] of held) { if (!c || !G) break; c.onEvent(code, x, from); }
      // someone may have left or dropped while the wheel was spinning
      for (const k in G.nr) {
        const a = actors().find(x => x.actorNr === G.nr[k]);
        if (a && !isAway(a)) continue;
        if (k === 'd') duckLeft('The Duck left.', !a);
        else if (!a) { finish({ winner: E.opp(k), reason: `${G.names[k]} left the game` }); return; }
      }
      save();
      if (st.watch) { toast(`You are watching ${G.names.w} vs ${G.names.b}`); return; }
      if (G.tm) pushView(); else if (actors().length > Object.keys(G.nr).length) send(15, { b: 1 });
      if (G.tm) { wantSync = true; send(8, {}); } // my opponent may have started a little earlier
      toast(`You are ${cname(my)}. ${TC_NAME[G.tc]}.`);
    });
    $('spinSub').textContent = st.watch ? `${st.names.w} vs ${st.names.b}. Spinning...` : `You play ${cname(my)}. ${TC_NAME[d.tc in TCS ? d.tc : 'none']}. Spinning...`;
  }

  // Stop following a tournament match.
  function unfollow() { if (watchKey && inRoom()) send(33, { on: 0 }); watchKey = ''; }
  function stopWatching() {
    const live = gameOn() || window.CR4.running();
    unfollow(); window.CR4.stop(); clearGame();
    busy = live && !isT(); autoWatch = false;
    showRoom();
  }

  function leave() {
    for (const o of [watchers, viewers]) for (const k in o) delete o[k];
    iWatch = false; ss.del('cr.watch'); watchKey = ''; autoWatch = true;
    ss.del('cr.rj'); ss.del('cr.snap'); window.CRT.stop(); window.CRRun.stop();
    for (const k in waitT) { clearTimeout(waitT[k]); delete waitT[k]; }
    busy = false; wantSync = false; lastDuck = 0;
    if (inRoom()) c.leaveRoom();
  }

  function rejoin(room, q) {
    quick = !!q; rejoining = true; piTries = 0;
    const was = ss.get('cr.rj');
    connect(() => { status('Reconnecting to your game...'); c.joinRoom(room, { rejoin: true }); }, was && was.via === 'pi' && CFG.server ? 'pi' : 'photon');
  }

  const newCode = len => { const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let s = ''; for (let i = 0; i < len; i++) s += L[Math.floor(Math.random() * L.length)]; return s; };
  return {
    hello, rating4: nr => (nr === myNr() ? elo4.get().r : elos4[nr] || 1200),
    send, inRoom, opp, isHost, hostStart, hostFour, stopWatching, askWatch,
    toggleWatch() { iWatch = !iWatch; ss.set('cr.watch', iWatch); hello(); renderRoom(); },
    // tournaments: follow match m of round r
    follow(tm, nrs) {
      unfollow(); watchKey = tmKey(tm);
      send(33, { on: 1, k: watchKey }, false, nrs);
      const k = watchKey;
      setTimeout(() => { if (watchKey === k && !(G && G.watch)) toast('That game is still at the wheel. It opens as soon as it starts.'); }, 2500);
    },
    // how many people are watching the game I am in
    watching() {
      if (!inRoom()) return 0;
      if (isT()) return fans().length;
      return actors().filter(a => !isAway(a) && !(G ? seatOf(a.actorNr) : window.CR4.seated(a.actorNr))).length;
    }, rematch, myNr, leave,
    present: nr => { const a = actors().find(x => x.actorNr === nr); return !!a && !isAway(a); },
    askAgain() {
      if (!inRoom() || !opp()) { toast('Everyone else has left the room'); return; }
      if (isHost()) rematch(); else { send(4, {}); toast('Asked for a rematch. The host starts the game.'); }
    },
    save,
    gameDone() { ss.del('cr.snap'); if (!hub()) send(15, { b: 0 }); },
    resync() {
      if (G && G.watch && isT()) { send(33, { on: 1, k: watchKey }, false, [G.nr.w, G.nr.b]); return; }
      if (!wantSync) { wantSync = true; send(8, {}); }
    }, rejoin, renderRoom,
    via: () => via,
    create() { quick = false; fresh(); connect(() => { status('Creating room...'); c.createRoom(newCode(4), Object.assign({ isVisible: false }, ROOM_OPTS(8))); }); },
    createTour() { quick = false; fresh(); connect(() => { status('Creating the tournament...'); c.createRoom(newCode(5), Object.assign({ isVisible: false }, ROOM_OPTS(8))); }); },
    createRun() { quick = false; fresh(); connect(() => { status('Creating the run...'); c.createRoom(newCode(6), Object.assign({ isVisible: false }, ROOM_OPTS(8))); }); },
    isT, isRun, hub, hostNr, startMatch: onStart, spinning: () => spinning, room: () => c.myRoom().name,
    has: nr => actors().some(a => a.actorNr === nr),
    people: () => actors().map(a => ({ nr: a.actorNr, name: nameOf(a.actorNr), me: a.actorNr === myNr(), host: a.actorNr === hostNr(), away: isAway(a), r: a.actorNr === myNr() ? elo.get().r : elos[a.actorNr] || '...' })),
    join(code) { quick = false; fresh(); wanted = code; connect(() => { status('Joining ' + code + '...'); c.joinRoom(code); }); },
    quick() { quick = true; fresh(); connect(() => { status('Finding a match...'); c.joinRandomOrCreateRoom({}, undefined, ROOM_OPTS(2)); }); },
  };
})();

$('create').addEventListener('click', () => net.create());
$('quick').addEventListener('click', () => net.quick());
$('tourNew').addEventListener('click', () => net.createTour());
$('runNew').addEventListener('click', () => net.createRun());
$('joinForm').addEventListener('submit', e => {
  e.preventDefault();
  const code = $('joinCode').value.trim().toUpperCase();
  if (code.length < 4) { $('netStatus').textContent = 'Room codes have 4 letters, tournaments have 5 and Roulette Runs have 6.'; return; }
  net.join(code);
});
$('hostSpin').addEventListener('click', () => net.hostStart());
$('hostFour').addEventListener('click', () => net.hostFour());
$('hostTeam').addEventListener('click', () => net.hostFour(true));
$('roomWatch').addEventListener('click', () => net.toggleWatch());
$('roomSee').addEventListener('click', () => net.askWatch());
for (const b of document.querySelectorAll('.newRoom')) b.addEventListener('click', () => { net.create(); $('netStatus').scrollIntoView({ block: 'nearest' }); });
$('leave1').addEventListener('click', goHome);
$('roomTc').addEventListener('change', () => net.renderRoom());
$('copyLink').addEventListener('click', () => copyInvite($('roomCode').textContent));
async function copyInvite(code) {
  const url = location.origin + location.pathname + '?room=' + code;
  try { await navigator.clipboard.writeText(url); toast('Invite link copied'); }
  catch (e) { toast(url); }
}

/* chat */
function chatLine(who, t) {
  const d = document.createElement('div');
  d.innerHTML = `<b>${esc(who)}:</b> ${esc(String(t).slice(0, 120))}`;
  $('chatLog').appendChild(d); $('chatLog').scrollTop = 1e9;
}
const QUICK = ['gg', 'nice move', 'oops', 'the wheel hates me', 'rematch?'];
$('quickChat').innerHTML = QUICK.map(q => `<button type="button">${q}</button>`).join('');
$('quickChat').addEventListener('click', e => { const b = e.target.closest('button'); if (b) sayChat(b.textContent); });
$('chatForm').addEventListener('submit', e => { e.preventDefault(); const t = $('chatIn').value.trim(); if (t) { sayChat(t); $('chatIn').value = ''; } });
function sayChat(t) { net.send(5, { t }); chatLine(myName, t); }

/* ---------- Stockfish review ---------- */
const SF_URL = 'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js';
let sf = null, sfListener = null, sfRun = 0;
const rv = { idx: 0, evals: [], cls: null, acc: null };
function stopSf() { sfRun++; if (sf) { sf.terminate(); sf = null; } }
function sfStart() {
  const blob = new Blob([`importScripts('${SF_URL}');`], { type: 'application/javascript' });
  const w = new Worker(URL.createObjectURL(blob));
  w.onmessage = e => { if (sfListener) sfListener(String(e.data)); };
  return w;
}
function sfCmd(cmd, until) {
  return new Promise(res => {
    sfListener = line => { if (until(line)) { sfListener = null; res(line); } };
    sf.postMessage(cmd);
  });
}
async function analyse(s) {
  let score = null;
  const last = await new Promise(res => {
    sfListener = line => {
      const m = line.match(/score (cp|mate) (-?\d+)/);
      if (m) score = { t: m[1], v: +m[2] };
      if (line.startsWith('bestmove')) { sfListener = null; res(line); }
    };
    sf.postMessage('position fen ' + E.fen(s));
    sf.postMessage('go depth 13 movetime 900');
  });
  const best = last.split(' ')[1];
  let cp;
  if (!score) cp = 0;
  else if (score.t === 'cp') cp = score.v;
  else cp = score.v > 0 ? 10000 - score.v : -10000 - score.v; // mate 0 = side to move is mated
  if (s.turn === 'b') cp = -cp;
  return { cp, best: best && best !== '(none)' ? best : null, mate: score && score.t === 'mate' ? score.v : null };
}
const winPct = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp)))) - 1);
const tagShort = c => ({ best: 'Best', excellent: 'Great', good: 'Good', inaccuracy: '?!', mistake: '?', blunder: '??', na: '-' }[c]);

async function startReview() {
  reviewing = true; rv.idx = G.hist.length - 1; rv.evals = []; rv.cls = null; rv.acc = null;
  $('over').hidden = true;
  $('side').hidden = true; $('review').hidden = false; $('revBody').hidden = true;
  $('evalbar').hidden = false;
  render(); drawArrows();
  const run = ++sfRun;
  const n = G.hist.length;
  const prog = i => { $('sfProg').firstElementChild.style.width = (100 * i / n).toFixed(1) + '%'; };
  prog(0);
  $('sfNote').textContent = 'Loading Stockfish (about 1.5 MB, first time only)...';
  try {
    if (!sf) {
      sf = sfStart();
      await Promise.race([
        sfCmd('uci', l => l === 'uciok'),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 30000)),
      ]);
      await sfCmd('isready', l => l === 'readyok');
    }
    sf.postMessage('ucinewgame');
    for (let i = 0; i < n; i++) {
      if (run !== sfRun) return;
      $('sfNote').textContent = `Analysing position ${i + 1} of ${n}...`;
      rv.evals[i] = E.sfValid(G.hist[i]) ? await analyse(G.hist[i]) : null;
      prog(i + 1);
    }
  } catch (err) {
    if (run !== sfRun) return;
    $('sfNote').textContent = 'Stockfish could not load. Check your internet connection and try again.';
    stopSf();
    return;
  }
  if (run !== sfRun) return;
  grade();
  const odd = !['classic', 'shuffle'].includes(G.ev);
  $('sfNote').textContent = odd ? `Done. Stockfish only knows normal chess, so for ${E.EV[G.ev].name} treat its grades as a rough guide.` : 'Done. Positions graded by Stockfish 10.';
  $('revBody').hidden = false;
  drawGraph(); render(); showRv(rv.idx);
}

function grade() {
  const cls = [], acc = { w: [], b: [] }, count = { w: {}, b: {} };
  for (let i = 1; i < G.hist.length; i++) {
    const a = rv.evals[i - 1], b = rv.evals[i], mover = G.hist[i - 1].turn;
    if (!a || !b) { cls[i] = 'na'; continue; }
    const sgn = mover === 'w' ? 1 : -1, after = G.hist[i].swapped ? -b.cp : b.cp;
    const drop = Math.max(0, winPct(sgn * a.cp) - winPct(sgn * after));
    const ac = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669));
    let c;
    if (a.best && G.hist[i].uci === a.best) c = 'best';
    else if (drop <= 3) c = 'excellent';
    else if (drop <= 10) c = 'good';
    else if (drop <= 20) c = 'inaccuracy';
    else if (drop <= 30) c = 'mistake';
    else c = 'blunder';
    acc[mover].push(c === 'best' ? 100 : ac);
    cls[i] = c; count[mover][c] = (count[mover][c] || 0) + 1;
  }
  rv.cls = cls;
  if (acc[G.my] && acc[G.my].length >= 10) { window.CRStats.accuracy(acc[G.my].reduce((x, y) => x + y, 0) / acc[G.my].length); window.CRAch.stats(); }
  const avg = a => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) + '%' : 'n/a');
  $('accBox').innerHTML = ['w', 'b'].map(c => `<div><span class="dim">${esc(G.names[c])}</span><b>${avg(acc[c])}</b><span class="dim">accuracy</span></div>`).join('');
  const rows = ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];
  $('clsBox').innerHTML = `<span></span><span class="dim">${esc(G.names.w)}</span><span class="dim">${esc(G.names.b)}</span>` +
    rows.map(r => `<span><span class="tagB c-${r}">${tagShort(r)}</span> ${r[0].toUpperCase() + r.slice(1)}</span><span>${count.w[r] || 0}</span><span>${count.b[r] || 0}</span>`).join('');
}

function evalAt(i) { for (let k = i; k >= 0; k--) if (rv.evals[k]) return rv.evals[k]; return { cp: 0 }; }

let graphRO = null;
function drawGraph() {
  const svg = $('graph');
  const draw = () => {
    const W = svg.clientWidth || 300, H = svg.clientHeight || 110, n = G.hist.length;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const x = i => (n > 1 ? i / (n - 1) * W : W / 2);
    const pts = [];
    for (let i = 0; i < n; i++) pts.push([x(i), H - winPct(evalAt(i).cp) / 100 * H]);
    const area = `M0 ${H} ` + pts.map(p => `L${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') + ` L${W} ${H}Z`;
    let dots = '';
    for (let i = 1; i < n; i++) {
      const c = rv.cls && rv.cls[i];
      if (c === 'blunder' || c === 'mistake') dots += `<circle cx="${pts[i][0].toFixed(1)}" cy="${pts[i][1].toFixed(1)}" r="4" fill="${c === 'blunder' ? '#ff4d5e' : '#ff9f45'}"/>`;
    }
    svg.innerHTML = `<rect width="${W}" height="${H}" fill="#161616"/><path d="${area}" fill="#fffdf6"/><line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#888" stroke-dasharray="4 4"/>${dots}<line id="gcur" x1="${x(rv.idx)}" x2="${x(rv.idx)}" y1="0" y2="${H}" stroke="#ffd23f" stroke-width="2"/>`;
  };
  if (!graphRO) { graphRO = new ResizeObserver(draw); graphRO.observe(svg); }
  draw();
  svg.onclick = e => { const r = svg.getBoundingClientRect(); showRv(Math.round((e.clientX - r.left) / r.width * (G.hist.length - 1))); };
}

function uciToMove(s, u) {
  if (!u) return null;
  const idx = q => (8 - +q[1]) * 8 + 'abcdefgh'.indexOf(q[0]);
  const from = idx(u.slice(0, 2)), to = idx(u.slice(2, 4)), pr = u[4] || '';
  const legal = E.legalMoves(Object.assign({}, s, { over: null }));
  return legal.find(m => m.from === from && m.to === to && (!pr || m.promo === pr || (m.promo === 'f' && pr === 'q'))) || { from, to, uci: u };
}
function fmtEval(e) {
  if (!e) return 'n/a';
  if (e.mate != null) return e.mate === 0 ? 'Mate' : `Mate in ${Math.abs(e.mate)}`;
  return (e.cp > 0 ? '+' : '') + (e.cp / 100).toFixed(1);
}

function drawArrows() {
  const svg = $('arrows');
  if (!reviewing) { svg.innerHTML = ''; return; }
  const e = rv.evals[rv.idx];
  const s = G.hist[rv.idx];
  const m = e && e.best ? uciToMove(s, e.best) : null;
  const c = sq => { const d = flipped ? 63 - sq : sq; return [(d & 7) * 100 + 50, (d >> 3) * 100 + 50]; };
  let out = '<defs><marker id="ah" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto"><path d="M0 0L10 5L0 10z" fill="#1bb36a"/></marker></defs>';
  if (m && !s.over) {
    const [x1, y1] = c(m.from), [x2, y2] = c(m.to);
    const L = Math.hypot(x2 - x1, y2 - y1), k = (L - 28) / L;
    out += `<line x1="${x1}" y1="${y1}" x2="${x1 + (x2 - x1) * k}" y2="${y1 + (y2 - y1) * k}" stroke="#1bb36a" stroke-width="18" stroke-linecap="round" marker-end="url(#ah)" opacity=".85"/>`;
  }
  svg.innerHTML = out;
  const w = winPct(evalAt(rv.idx).cp);
  $('evalbar').firstElementChild.style.height = w + '%';
}

function showRv(i) {
  if (!G) return;
  const old = rv.idx;
  rv.idx = Math.max(0, Math.min(G.hist.length - 1, i));
  if (rv.idx === old + 1 && G.hist[rv.idx].last) {
    const prev = G.hist[old], l = G.hist[rv.idx].last, p = prev.b[l.from];
    const castle = p && p[1] === 'k' && Math.abs(l.to - l.from) === 2 ? { castle: l.to > l.from ? 'k' : 'q' } : {};
    G.anim = { from: l.from, to: l.to, rook: rookPath(castle, prev.turn) };
    moveSound(G.hist[rv.idx], castle);
  }
  render(); drawArrows();
  const cur = $('gcur');
  if (cur) { const W = $('graph').clientWidth || 300, x = G.hist.length > 1 ? rv.idx / (G.hist.length - 1) * W : W / 2; cur.setAttribute('x1', x); cur.setAttribute('x2', x); }
  let info;
  if (rv.idx === 0) info = 'Starting position. ' + (rv.evals[0] ? `Eval ${fmtEval(rv.evals[0])}.` : '');
  else {
    const prev = G.hist[rv.idx - 1], now = G.hist[rv.idx], c = rv.cls && rv.cls[rv.idx];
    const before = rv.evals[rv.idx - 1];
    let bestTxt = '';
    if (before && before.best && c && c !== 'best' && c !== 'na') {
      const bm = uciToMove(prev, before.best);
      let san = before.best;
      try { if (bm && bm.from !== undefined && E.legalMoves(prev).includes(bm)) san = E.play(prev, bm).san; } catch (e) { /* keep uci */ }
      bestTxt = ` Best was <b>${esc(san)}</b>.`;
    }
    info = `<b>${esc(cname(prev.turn))}: ${esc(now.san)}</b> ${c ? `<span class="tagB c-${c}">${c === 'na' ? 'not graded' : c}</span>` : ''}.${bestTxt} Eval after: ${fmtEval(rv.evals[rv.idx])}.`;
    if (c === 'na') info += ' This position breaks normal chess rules, so Stockfish skipped it.';
  }
  $('revInfo').innerHTML = info;
}
$('reviewBtn').addEventListener('click', () => { if (G) startReview(); });
$('rvMoves').addEventListener('click', e => { const m = e.target.closest('.mv'); if (m) showRv(+m.dataset.i); });
$('rvFirst').addEventListener('click', () => showRv(0));
$('rvPrev').addEventListener('click', () => showRv(rv.idx - 1));
$('rvNext').addEventListener('click', () => showRv(rv.idx + 1));
$('rvLast').addEventListener('click', () => showRv(G.hist.length - 1));
document.addEventListener('keydown', e => {
  if (!reviewing || e.target.closest('input')) return;
  if (e.key === 'ArrowLeft') showRv(rv.idx - 1);
  if (e.key === 'ArrowRight') showRv(rv.idx + 1);
});

/* ---------- invite links ---------- */
const roomParam = new URLSearchParams(location.search).get('room');
if (roomParam && /^[A-Za-z]{4,6}$/.test(roomParam)) {
  playTab('online');
  $('joinCode').value = roomParam.toUpperCase();
  $('netStatus').textContent = roomParam.length > 4 ? `You were invited to a ${roomParam.length === 5 ? 'tournament' : 'Roulette Run'}! Set your name, then press Join.` : 'You were invited! Set your name, then press Join.';
  $('joinCode').closest('.play').scrollIntoView({ block: 'center' });
}

/* ---------- leaderboard page ---------- */
let ranksTab = 'two', ranksReq = 0;
async function showRanks() {
  if ($('ranks').hidden) { ranksTab = window.CR4.active() ? 'four' : 'two'; openPage('ranks'); }
  const b = ranksTab, req = ++ranksReq, ach = b === 'ach';
  for (const t of document.querySelectorAll('#ranksTabs button')) t.setAttribute('aria-pressed', String(t.dataset.b === b));
  $('ranksTitle').textContent = ach ? 'Achievements' : 'Leaderboard';
  $('ranksNote').hidden = $('statsH').hidden = $('myStats').hidden = $('ranksRefresh').hidden = ach;
  if (ach) { $('ranksBody').innerHTML = window.CRAch.html(); return; }
  $('ranksNote').textContent = b === 'two' ? 'Top players by Elo rating from rated online games.'
    : 'Top players in online four-player chess. You are rated against the real players in your game. Bots do not count.';
  $('myStats').innerHTML = window.CRStats.html();
  const box = $('ranksBody');
  if (!lb.enabled()) {
    box.innerHTML = '<p class="dim">The leaderboard is not switched on yet. Your rating is still saved in this browser.</p>';
    return;
  }
  box.innerHTML = '<p class="dim">Loading the leaderboard...</p>';
  let rows, denied = false;
  try { rows = await lb.top(b); } catch (e) { rows = null; denied = e && e.code === 'permission-denied'; }
  if (req !== ranksReq) return; // the other tab was opened meanwhile
  if (denied) { box.innerHTML = '<p class="dim">This leaderboard is not open yet. Your rating is saved in this browser until then.</p>'; return; }
  if (!rows) { box.innerHTML = '<p class="err">Could not load the leaderboard. Check your connection and try again.</p>'; return; }
  if (!rows.length) { box.innerHTML = '<p class="dim">Nobody is ranked yet. Win a rated online game to be first!</p>'; return; }
  const me = lb.me();
  const mine = rows.findIndex(r => r.id === me);
  const P = rows.map((r, i) => {
    const name = String(r.name || 'Player').slice(0, 16), n = Number(r.n) || 0, w = Number(r.w) || 0, l = Number(r.l) || 0, d = Number(r.d) || 0;
    let h = 0; for (const ch of name) h = (h * 31 + ch.codePointAt(0)) % 360;
    return { i, you: r.id === me, name, r: Number(r.r) || 0, n, w, l, d, hue: h, pct: n ? Math.round(w / n * 100) : 0 };
  });
  const four = b === 'four';
  const face = p => `<span class="lbAv" style="--h:${p.hue}" aria-hidden="true">${esc([...p.name.trim()][0] || '?').toUpperCase()}</span>`;
  const you = p => p.you ? '<em class="lbYou">You</em>' : '';
  const line = p => four ? `${p.n} game${p.n === 1 ? '' : 's'} · ${p.w} beat everyone` : `${p.n} game${p.n === 1 ? '' : 's'} · ${p.pct}% wins`;
  const bar = p => four || !p.n ? '' : `<span class="lbBar" role="img" aria-label="${p.w} wins, ${p.l} losses, ${p.d} draws"><i style="flex:${p.w}"></i><i style="flex:${p.d}"></i><i style="flex:${p.l}"></i></span><small class="lbWld">${p.w}W ${p.l}L ${p.d}D</small>`;
  const podium = P.length >= 3 ? `<ol class="lbPodium">${[P[1], P[0], P[2]].map(p => `<li class="lbStep s${p.i + 1}${p.you ? ' lbMine' : ''}"><span class="lbMedal">${p.i + 1}</span>${face(p)}<b class="lbName">${esc(p.name)}</b>${you(p)}<span class="lbRate">${p.r}</span><small>${line(p)}</small></li>`).join('')}</ol>` : '';
  const rest = P.slice(P.length >= 3 ? 3 : 0);
  const mineP = P[mine];
  box.innerHTML = (mineP
    ? `<div class="lbMe"><div><small>Your rank</small><b>#${mine + 1}<span> of ${P.length}</span></b></div><div><small>Rating</small><b>${mineP.r}</b></div><div><small>${four ? 'Beat everyone' : 'Record'}</small><b>${four ? mineP.w : `${mineP.w}<span>W</span> ${mineP.l}<span>L</span> ${mineP.d}<span>D</span>`}</b></div></div>`
    : '<p class="dim">Play a rated online game to get on the board.</p>') + podium +
    (rest.length ? `<ol class="lbList" start="${rest[0].i + 1}">${rest.map(p => `<li class="lbRow${p.you ? ' lbMine' : ''}"><span class="lbPos">${p.i + 1}</span>${face(p)}<span class="lbWho"><b class="lbName">${esc(p.name)}</b>${you(p)}<small>${line(p)}</small></span><span class="lbForm">${bar(p)}</span><span class="lbRate">${p.r}</span></li>`).join('')}</ol>` : '');
  const mineEl = box.querySelector('.lbRow.lbMine');
  if (mineEl && mine > 8) setTimeout(() => mineEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 150);
}
$('ranksBtn').addEventListener('click', showRanks);
$('ranksBtn2').addEventListener('click', showRanks);
$('achBtn').addEventListener('click', () => { openPage('ranks'); ranksTab = 'ach'; showRanks(); });
$('ranksRefresh').addEventListener('click', showRanks);
$('ranksTabs').addEventListener('click', e => { const t = e.target.closest('button'); if (t) { ranksTab = t.dataset.b; showRanks(); } });
$('ranksHome').addEventListener('click', closePage);
const showLook = () => { if ($('look').hidden) openPage('look'); window.CRLook.open(); };
$('lookBtn').addEventListener('click', showLook);
$('lookHome').addEventListener('click', closePage);
lb.init('two', true);
lb.init('four', false);

/* ---------- the little example board on the home page: one picture per event, shown after a practice spin ----------
   Board rows run from rank 8 down to rank 1. Capitals are white, small letters black. F/A are the old ferz and alfil,
   D is the duck, * is an explosion. Marks put effects on squares: last, hill, fog, gone, crack, chk, sel, mv, cap,
   portal, grave (a black pawn rising in 2) and vamp (this piece stole a rook's moves). */
const EXAMPLES = {
  classic: ['rnbqkbnr pppp.ppp ........ ....p... ....P... .....N.. PPPP.PPP RNBQKB.R', { last: 'g1 f3' }, 'nothing weird happens. enjoy it, it won\'t last.'],
  onecheck: ['rnbqkbnr ppp..ppp ...p.... .B..p... ....P... ........ PPPP.PPP RNBQK.NR', { last: 'f1 b5', chk: 'e8' }, 'Bb5+. that\'s it, game over. one check wins.'],
  shatranj: ['rnafkanr pppp.ppp ....p... ........ ........ ....A... PPPPPPPP RN.FKANR', { last: 'c1 e3' }, 'the queen is a ferz now (1 step). bishops hop exactly 2. it\'s slow. very slow.'],
  kaboom: ['rnbqkbn* pppp.ppp ........ ....P... ........ ........ PPP.PPPP *NBQKBNR', { last: 'd4 e5' }, 'white took a pawn. a rook on each side just exploded. why? the wheel said so.'],
  atomic: ['rnbq***r ppppp*pp ........ ....p... ....P... ........ PPPP.PPP RNBQKB.R', { last: 'f7' }, 'knight takes f7. boom. the black king was standing next to it. white wins.'],
  threecheck: ['rnbqkbnr ppppp.pp .....p.. .......Q ....P... ........ PPPP.PPP RNB.KBNR', { last: 'd1 h5', chk: 'e8' }, 'check number one. two more and white wins.'],
  koth: ['....k... ..r..... ........ ........ ....K... ........ ........ ........', { last: 'e3', hill: 'd4 e4 d5 e5' }, 'the white king walked into the middle. that\'s a win. no checkmate needed.'],
  double: ['rnbqkbnr pppppppp ........ ........ ....P... .....N.. PPPP.PPP RNBQKB.R', { last: 'e2 e4 g1 f3' }, 'e4 AND Nf3, in one turn. good luck keeping up.'],
  shuffle: ['brnkqnrb pppppppp ........ ........ ........ ........ PPPPPPPP BRNKQNRB', {}, 'the back row got shuffled. your bishop lives in the corner now.'],
  fog: ['........ ........ ........ ........ ...NP... ..N..... PPP..PPP R.BQKB.R', { fog: 'a8 b8 c8 d8 e8 f8 g8 h8 a7 b7 c7 d7 e7 f7 g7 h7 a6 b6 c6 d6 g6 h6 a5 h5' }, 'you only see where your pieces can go. where is their queen? no idea.'],
  anti: ['rnbqkbnr ppp.pppp ........ ...p.... ....P... ........ PPPP.PPP RNBQKBNR', { sel: 'e4', cap: 'd5' }, 'you HAVE to take. losing all your pieces is the goal.'],
  mighty: ['....k... ........ ........ ........ ........ ........ ........ ....K...', { sel: 'e1', mv: 'd1 d2 e2 f2 f1 c2 d3 f3 g2' }, 'your king jumps like a knight too. try catching that.'],
  mystery: ['rnbqkb.r pppp..pp ....N... ........ ........ ........ PPPP.PPP RNBQKBNR', { last: 'e5 e6' }, 'pawn reached the 6th rank and became... a knight. thanks, wheel.'],
  turbo: ['rnbqkbnr pppp.ppp ....P... ........ ........ ........ PPPP.PPP RNBQKBNR', { last: 'e4 e6' }, 'pawns can move two squares from anywhere. e4 to e6? sure.'],
  duck: ['rnbqkbnr pppp.ppp ........ ...Dp... ....P... .....N.. PPPP.PPP RNBQKB.R', { last: 'd5' }, 'after every move you drop the duck. nothing gets past the duck.'],
  relay: ['....k... ........ ........ ........ ........ ..N..... ........ ...RK...', { sel: 'd1', mv: 'b2 e3 f2' }, 'this rook is guarded by a knight, so it can hop like one too.'],
  shrink: ['........ ...pk... ..p..p.. ........ ...P.... ..N..P.. ...BK... ........', { gone: 'a8 b8 c8 d8 e8 f8 g8 h8 a1 b1 c1 d1 e1 f1 g1 h1', crack: 'a7 a6 a5 a4 a3 a2 h7 h6 h5 h4 h3 h2' }, 'the edges fell off. the sides go next. don\'t stand there.'],
  vampire: ['rnbqkbn. pppppp.. ........ ......P. ........ ........ PPPPPP.P RNBQKBNR', { last: 'g5', vamp: 'g5' }, 'this pawn ate a rook. now it moves like a rook too.'],
  blind: ['........ ........ ....p... ...p.... ....P... .....N.. PPPP.PPP RNBQKB.R', { fog: 'a8 b8 c8 d8 e8 f8 g8 h8 a7 b7 c7 d7 e7 f7 g7 h7' }, 'their back two rows are hidden. you\'re playing half blind.'],
  portal: ['rnbqkb.r pppppppp ........ ........ ..n..... ........ PPPPPPPP RNBQKBNR', { portal: 'c4 f5', last: 'g8 f5' }, 'land on one portal and you pop out of the other one.'],
  zombie: ['r.bqk..r pp...ppp ..np.n.. ....p... ..B.P... .....Q.. PPPP.PPP RNB.K..R', { last: 'f6', grave: 'd4' }, 'that knight on f6 died 3 moves ago. it\'s back. it\'s on their side now.'],
  gravity: ['rnbqkbnr pppppppp ........ ........ ..PPP... PP...PPP ........ RNBQKBNR', { last: 'c4 d4 e4 a3 b3 f3 g3 h3' }, 'every 4th move your pawns slide forward a square. like it or not.'],
  swap: ['RNBQKB.R PPPP.PPP .....N.. ....P... ....p... ........ pppp.ppp rnbqkbnr', {}, 'every 10 moves you swap armies. your great position? theirs now.'],
  ice: ['....k... ........ ...p.... ........ ........ ........ ........ R...K...', { sel: 'a1', mv: 'a8 d1' }, 'on ice this rook can only go to a8 or d1. no stopping halfway.'],
  potato: ['....k... ...pp... ....p... ...N.... ........ ........ ...PP... ....K...', { last: 'c3 d5', bomb: 'e6' }, 'the knight carried the bomb next to their pawn. now it\'s their problem. 3 turns left.'],
  bounty: ['rnbqkbnr pppppppp ........ ........ ........ ........ PPPPPPPP RNBQKBNR', { coin: 'g8 g1' }, 'take the knight with the coin and you win. right away. even move 3.'],
  lava: ['r...k..r ppp..ppp ..n..n.. ...p.... ....P... ..N..N.. PPP..PPP R...K..R', { gone: 'e5 d4 b6 g3', crack: 'c5 f4' }, 'the middle is melting. the glowing squares go next.'],
  army: ['nnnnknnn pppppppp ........ ........ ........ ........ PPP.PPPP Q.Q.KQRR', {}, '39 points to spend however you like. yes, three queens is allowed.'],
  dspin: ['rnbqkbnr pppp.ppp ........ ...Dp... ....P... .....N.. PPPP.PPP RNBQKB.R', { fog: 'a8 b8 c8 d8 e8 f8 g8 h8 a7 b7 c7 d7 e7 f7 g7 h7 a6 b6 g6 h6' }, 'two twists at once. here: Duck Chess in the fog. have fun.'],
};
function drawExample(id) {
  const ex = EXAMPLES[id] ? id : 'zombie', [rows, marks, line] = EXAMPLES[ex];
  const cells = rows.split(' ').join(''), at = {};
  for (const k in marks) for (const n of marks[k].split(' ')) (at['abcdefgh'.indexOf(n[0]) + (8 - n[1]) * 8] ||= []).push(k);
  const fog = at => at.includes('fog');
  $('exBoard').innerHTML = [...cells].map((c, i) => {
    const m = at[i] || [], cls = ['sq'];
    if (((i >> 3) + i) % 2) cls.push('d');
    for (const k of ['last', 'hill', 'fog', 'gone', 'chk', 'sel']) if (m.includes(k)) cls.push(k);
    if (m.includes('crack')) cls.push('crack', 'c' + i % 4, 'soon');
    if (m.includes('mv') || m.includes('cap')) cls.push('tgt', m.includes('cap') ? 'cap' : 'mv');
    let inner = m.includes('portal') ? window.CRFx.portal(i > 32) : '';
    if (m.includes('grave')) inner += `<span class="grave b"><i>${glyph('p')}</i><b>2</b></span>`;
    if (c === '*') inner += '<span class="pc x">💥</span>';
    else if (c === 'D' || c === 'd') inner += `<span class="pc x">${glyph('d')}</span>`;
    else if (c !== '.' && !(fog(m) && c === c.toLowerCase())) {
      const side = c === c.toUpperCase() ? 'w' : 'b', t = c.toLowerCase();
      const badge = m.includes('vamp') ? `<span class="anc vamp">${glyph('r')}</span>` : t === 'f' ? '<span class="anc">F</span>' : t === 'a' ? '<span class="anc">A</span>' : '';
      const mark = m.includes('bomb') ? '<span class="bombB">💣3</span>' : m.includes('coin') ? '<span class="coin">$</span>' : '';
      inner += `<span class="pc ${side}">${window.CRLook.glyph(side, t)}${badge}${mark}</span>`;
    }
    return `<div class="${cls.join(' ')}">${inner}</div>`;
  }).join('');
  $('exText').innerHTML = `<b>${esc(E.EV[ex] ? E.EV[ex].name : 'Zombie Chess')}</b>${esc(line)}`;
  $('exBoard').dataset.ev = ex;
  $('exBoard').parentElement.classList.toggle('icy', ex === 'ice');
}
drawExample('zombie');
$('pieceSet').addEventListener('change', () => setTimeout(() => drawExample($('exBoard').dataset.ev)));

/* ---------- resume after refresh ---------- */
const rj = ss.get('cr.rj');
if (rj && rj.room) { $('netStatus').textContent = 'Reconnecting to your game...'; net.rejoin(rj.room, rj.quick); }
else abandonPenalty();

/* debugging hook for tests */
window.CRX = { E, esc, snd, toast, net, view, closePage, goHome, clearGame, stat, rate4, toGame, quitTour, runGame, runTimeUp, copyInvite, tc: () => tcPick, tcName: k => TC_NAME[k in TCS ? k : 'none'], deck: () => deckOn, myName: () => myName };
window.CRApp = { get G() { return G; }, commit, startGame };
}
