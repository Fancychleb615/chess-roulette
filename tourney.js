// Chess Roulette: tournaments. Everyone sits in one room; pairings, matches and results are worked out
// the same way in every browser from the same events, so there is no server to run.
(function (W) {
  /* ---------- rules (no screen needed) ---------- */
  function rng(a) {
    return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  // A match is { a, b, w, g }: a and b are places in T.ps (b = -1 is a free round), g counts replays after a draw,
  // w is the result: null not played yet, 0 a won, 1 b won, -1 draw, -2 both were gone.
  const match = (a, b) => ({ a, b, w: null, g: 0 });

  function make(o) {
    const R = rng(o.seed), ps = o.ps.map(p => ({ nr: p.nr, name: String(p.name).slice(0, 16) }));
    for (let i = ps.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [ps[i], ps[j]] = [ps[j], ps[i]]; }
    const T = { fmt: o.fmt === 'ko' ? 'ko' : 'rr', seed: o.seed | 0, tc: o.tc, deck: o.deck, ps, rounds: [], cur: 0, live: false, over: false, total: 0 };
    const n = ps.length;
    if (T.fmt === 'rr') {
      // circle method: everybody meets everybody once
      const ring = ps.map((p, i) => i);
      if (n % 2) ring.push(-1);
      const m = ring.length;
      for (let r = 0; r < m - 1; r++) {
        const ms = [];
        for (let i = 0; i < m / 2; i++) {
          let a = ring[i], b = ring[m - 1 - i];
          if (a === -1 || (b !== -1 && (i ? i % 2 : r % 2))) [a, b] = [b, a];
          ms.push(match(a, b));
        }
        T.rounds.push(ms);
        ring.splice(1, 0, ring.pop());
      }
      T.total = T.rounds.length;
    } else {
      // seeds are laid out so that free rounds never meet each other
      let order = [0];
      while (order.length < n) { const k = order.length * 2; order = order.flatMap(s => [s, k - 1 - s]); }
      const ms = [];
      for (let i = 0; i < order.length; i += 2) ms.push(match(order[i], order[i + 1] < n ? order[i + 1] : -1));
      T.rounds.push(ms);
      T.total = Math.log2(order.length);
    }
    return T;
  }
  function start(T, r) {
    if (T.over || T.live || r !== T.cur) return false;
    T.live = true;
    for (const m of T.rounds[r]) if (m.b < 0) m.w = 0;
    settle(T);
    return true;
  }
  function result(T, r, i, g, w) {
    if (!T.live || r !== T.cur) return false;
    const m = T.rounds[r][i];
    if (!m || m.w !== null || m.g !== g || ![0, 1, -1, -2].includes(w)) return false;
    if (T.fmt === 'ko') {
      if (w === -1 && g === 0) { m.g = 1; return true; } // one replay with the colours swapped
      if (w === -1) { m.coin = true; w = rng(T.seed + r * 977 + i * 31)() < 0.5 ? 0 : 1; }
      if (w === -2) w = 0;
    }
    m.w = w;
    settle(T);
    return true;
  }
  function settle(T) {
    const ms = T.rounds[T.cur];
    if (ms.some(m => m.w === null)) return;
    T.live = false;
    if (T.cur + 1 >= T.total) { T.over = true; return; }
    if (T.fmt === 'ko') {
      const win = ms.map(m => (m.w === 1 ? m.b : m.a)), next = [];
      for (let i = 0; i < win.length; i += 2) next.push(match(win[i], win[i + 1]));
      T.rounds.push(next);
    }
    T.cur++;
  }
  // Both players of a match build the same game from this.
  function params(T, i) {
    const m = T.rounds[T.cur][i], seed = (T.seed ^ Math.imul(T.cur * 64 + i * 2 + m.g + 1, 0x9E3779B1)) | 0;
    const ev = W.CR ? W.CR.pickEvent(T.deck, seed) : T.deck[0], a = T.ps[m.a].nr, b = T.ps[m.b].nr;
    return { seed, ev, deck: T.deck, tc: T.tc, white: m.g ? b : a, black: m.g ? a : b, duck: 0, tm: { s: T.seed, r: T.cur, m: i, g: m.g, a } };
  }
  // Standings for "everyone plays everyone": points, then the points of the players you beat.
  function table(T) {
    const row = T.ps.map((p, i) => ({ i, p: 0, w: 0, d: 0, l: 0, sb: 0 })), done = T.rounds.flat().filter(m => m.w !== null && m.b >= 0);
    for (const m of done) {
      const A = row[m.a], B = row[m.b];
      if (m.w === 0) { A.p++; A.w++; B.l++; } else if (m.w === 1) { B.p++; B.w++; A.l++; } else if (m.w === -1) { A.p += 0.5; B.p += 0.5; A.d++; B.d++; } else { A.l++; B.l++; }
    }
    for (const m of done) {
      const A = row[m.a], B = row[m.b];
      if (m.w === 0) A.sb += B.p; else if (m.w === 1) B.sb += A.p; else if (m.w === -1) { A.sb += B.p / 2; B.sb += A.p / 2; }
    }
    return row.sort((x, y) => y.p - x.p || y.sb - x.sb || y.w - x.w);
  }
  function champs(T) {
    if (!T.over) return [];
    if (T.fmt === 'ko') { const f = T.rounds[T.total - 1][0]; return [f.w === 1 ? f.b : f.a]; }
    const t = table(T), x = t[0];
    return t.filter(y => y.p === x.p && y.sb === x.sb && y.w === x.w).map(y => y.i);
  }
  const progress = T => T.cur * 1000 + (T.live ? 500 : 0) + (T.over ? 900 : 0) + T.rounds[T.cur].reduce((n, m) => n + (m.w !== null ? 2 : 0) + m.g, 0);
  W.TE = { make, start, result, params, table, champs, progress };
  if (!W.document) return;

  /* ---------- tournament page ---------- */
  const X = () => W.CRX, N = () => X().net, $ = id => document.getElementById(id), esc = s => X().esc(s);
  const MIN = 3, MAX = 8;
  let T = null, hold = 0, waitFor = '', waitTill = 0, sentAt = 0;
  const missing = {};
  const ss = {
    get() { try { return JSON.parse(sessionStorage.getItem('cr.tour')); } catch (e) { return null; } },
    set(v) { try { sessionStorage.setItem('cr.tour', JSON.stringify(v)); } catch (e) { /* ignore */ } },
    del() { try { sessionStorage.removeItem('cr.tour'); } catch (e) { /* ignore */ } },
  };
  const mine = () => (T ? T.ps.findIndex(p => p.nr === N().myNr()) : -1);
  const myMatch = () => { const k = mine(); return T && T.live && k >= 0 ? T.rounds[T.cur].findIndex(m => m.w === null && (m.a === k || m.b === k)) : -1; };
  const wants = tm => { const i = myMatch(); return !!tm && i >= 0 && tm.s === T.seed && tm.r === T.cur && tm.m === i && tm.g === T.rounds[T.cur][i].g; };
  const roundName = r => {
    if (T.fmt === 'rr') return `Round ${r + 1}`;
    const left = T.total - r;
    return left === 1 ? 'Final' : left === 2 ? 'Semi-finals' : left === 3 ? 'Quarter-finals' : `Round ${r + 1}`;
  };
  function changed() { ss.set({ room: N().room(), T }); draw(); }

  // Keeps things moving: opens my match, reports my result, and settles matches of people who left for good.
  function tick() {
    if (!T || !N().isT() || !T.live) return;
    const now = Date.now(), i = myMatch();
    if (i >= 0 && now > hold) {
      const G = W.CRApp.G, live = G && G.tm && wants(G.tm);
      if (live) {
        if (G.s.over && now - sentAt > 2000) {
          sentAt = now;
          const win = G.s.over.winner;
          N().send(32, { s: T.seed, r: T.cur, m: i, g: G.tm.g, w: !win ? -1 : G.nr[win] === G.tm.a ? 0 : 1 }, true);
        }
      } else if (!N().spinning() && [T.rounds[T.cur][i].a, T.rounds[T.cur][i].b].every(x => N().has(T.ps[x].nr))) {
        const g = T.rounds[T.cur][i].g, key = [T.seed, T.cur, i, g].join();
        if (waitFor !== key) { waitFor = key; waitTill = now + (g ? 6000 : 0); } // a moment to see that it was a draw
        if (now >= waitTill) N().startMatch(params(T, i));
      }
    }
    for (const p of T.ps) if (N().has(p.nr)) delete missing[p.nr]; else missing[p.nr] = missing[p.nr] || now;
    if (N().isHost()) T.rounds[T.cur].forEach((m, k) => {
      if (m.w !== null || m.b < 0) return;
      const gone = x => missing[T.ps[x].nr] && now - missing[T.ps[x].nr] > 4000, a = gone(m.a), b = gone(m.b);
      if (a || b) N().send(32, { s: T.seed, r: T.cur, m: k, g: m.g, w: a && b ? -2 : a ? 1 : 0 }, true);
    });
  }
  setInterval(tick, 1000);

  function onEvent(code, d, from) {
    if (code === 30) {
      if (T && !T.over) return;
      const S = W.CRSafe, ps = (Array.isArray(d.ps) ? d.ps : []).slice(0, MAX).map(p => ({ nr: Number(p && p.nr) || 0, name: S.word(p && p.name, 16) })), deck = S.deck(d.deck);
      if (ps.length < MIN) return;
      T = make({ ps, fmt: d.fmt, seed: S.seed(d.seed), tc: S.clock(d.tc), deck: deck.length ? deck : ['classic'] });
      X().toast('The tournament starts!');
      hold = 0;
      start(T, 0);
      changed(); tick();
    } else if (code === 31) {
      if (!T || d.s !== T.seed || !start(T, d.r)) return;
      changed(); tick();
    } else if (code === 32) {
      if (!T || d.s !== T.seed || !T.rounds[d.r] || !T.rounds[d.r][d.m]) return;
      const m = T.rounds[d.r][d.m], nrs = [m.a, m.b].map(x => x >= 0 && T.ps[x].nr);
      if (!nrs.includes(from) && from !== N().hostNr()) return;
      const was = T.over;
      if (!result(T, d.r, d.m, d.g, d.w)) return;
      if (T.over && !was && champs(T).includes(mine())) W.CRAch.give('tour');
      if (T.over && !was) { X().snd.play('start'); X().toast(`${winners()} won the tournament!`); }
      changed();
    }
  }
  const winners = () => champs(T).map(i => T.ps[i].name).join(' and ');

  /* drawing */
  const name = i => {
    const p = T.ps[i];
    return `<span class="${p.nr === N().myNr() ? 'me' : ''}${N().has(p.nr) ? '' : ' gone'}">${esc(p.name)}</span>`;
  };
  function card(m, r, i) {
    if (m.b < 0) return `<div class="tm bye">${name(m.a)}<i>free round</i></div>`;
    const line = (i, won) => `<div class="${won ? 'won' : m.w !== null && m.w !== -1 ? 'lost' : ''}">${name(i)}</div>`;
    const note = m.w === null ? (r === T.cur && T.live ? (m.g ? 'Draw, playing again' : 'Playing') : '') : m.w === -1 ? 'Draw' : m.w === -2 ? 'Both left' : m.coin ? 'Two draws, coin flip' : '';
    const live = m.w === null && r === T.cur && T.live;
    return `<div class="tm${live ? ' live' : ''}">${line(m.a, m.w === 0)}${line(m.b, m.w === 1)}${note ? `<i>${note}</i>` : ''}${live && myMatch() < 0 ? `<button data-m="${i}">Watch</button>` : ''}</div>`;
  }
  function board() {
    if (T.fmt === 'ko') {
      let h = '<div class="bracket">';
      for (let r = 0; r < T.total; r++) {
        const ms = T.rounds[r], n = 2 ** (T.total - r - 1);
        h += `<div class="col"><h3>${roundName(r)}</h3><div class="cards">${ms ? ms.map((m, i) => card(m, r, i)).join('') : '<div class="tm wait"><div>?</div><div>?</div></div>'.repeat(n)}</div></div>`;
      }
      return h + '</div>';
    }
    const pts = x => (x % 1 ? Math.floor(x) + '½' : x).toString().replace(/^0½/, '½');
    return `<table class="ranks tourT"><thead><tr><th>#</th><th>Player</th><th>Points</th><th>W / D / L</th></tr></thead><tbody>${
      table(T).map((x, k) => `<tr><td>${k + 1}</td><td>${name(x.i)}</td><td><b>${pts(x.p)}</b></td><td>${x.w} / ${x.d} / ${x.l}</td></tr>`).join('')}</tbody></table>
      <p class="note">Ties are split by the points of the players you beat.</p>
      <div class="rounds">${T.rounds.map((ms, r) => `<div class="col${r > T.cur ? ' later' : ''}"><h3>${roundName(r)}</h3><div class="cards">${ms.map((m, i) => card(m, r, i)).join('')}</div></div>`).join('')}</div>`;
  }
  function draw() {
    if (!N().isT()) return;
    const host = N().isHost(), ps = N().people(), on = !!T && !T.over;
    $('tourCode').textContent = N().room();
    $('tourSetup').hidden = !host || on;
    const enough = ps.length >= MIN;
    $('tourStart').disabled = !enough;
    $('tourStart').textContent = T ? 'Start a new tournament' : 'Start the tournament';
    $('tourPeople').innerHTML = on ? '' : `<div class="players">${ps.map(p => `<div>${esc(p.name)}${p.me ? ' (you)' : ''} · ${p.r}${p.host ? ' · host' : ''}${p.away ? ' (reconnecting...)' : ''}</div>`).join('')}${
      ps.length < MAX ? `<div class="wait">Room for ${MAX - ps.length} more</div>` : ''}</div>`;
    let line, sub = '';
    if (!T) {
      line = enough ? (host ? 'Ready when you are' : 'Waiting for the host to start') : `Waiting for players (${ps.length} of at least ${MIN})`;
      sub = 'Send the invite link to your friends. Up to 8 can play.';
    } else if (T.over) {
      line = `${winners()} ${champs(T).length > 1 ? 'share the win' : 'wins the tournament'}!`;
      sub = host ? '' : 'The host can start a new one.';
    } else {
      const k = mine(), i = myMatch();
      line = `${T.live ? 'Now playing' : 'Up next'}: ${roundName(T.cur).toLowerCase()}`;
      if (k < 0) sub = 'You can watch the games from here and play in the next tournament.';
      else if (!T.live) sub = host ? 'Start it when everyone is ready.' : 'Waiting for the host to start it.';
      else if (i >= 0) { const m = T.rounds[T.cur][i]; sub = `You play ${T.ps[m.a === k ? m.b : m.a].name}.`; }
      else sub = T.fmt === 'ko' && T.rounds[T.cur].every(m => m.a !== k && m.b !== k) ? 'You are out, but you can still watch the games.' : 'You are done for this round. Watch another game while you wait.';
    }
    $('tourLine').textContent = line; $('tourSub').textContent = sub;
    $('tourBoard').innerHTML = T ? board() : '';
    $('tourInfo').textContent = T ? `${T.fmt === 'ko' ? 'Knockout' : 'Everyone plays everyone'} · ${X().tcName(T.tc)} · ${T.ps.length} players` : '';
    $('tourNext').hidden = !(on && !T.live && host);
    if (on) $('tourNext').textContent = `Start ${roundName(T.cur).toLowerCase()}`;
    const G = W.CRApp.G;
    $('tourBack').hidden = !(G && G.tm && !G.s.over);
    $('tourBack').textContent = G && G.watch ? 'Back to watching' : 'Back to my game';
  }
  function show() {
    X().view('tour');
    $('tourSide').appendChild($('chat')); $('chat').hidden = false;
    resetLeave(); draw();
  }
  let leaveT = 0;
  function resetLeave() { clearTimeout(leaveT); $('tourLeave').textContent = 'Leave'; $('tourLeave').dataset.sure = ''; }

  document.addEventListener('DOMContentLoaded', () => {
    $('tourStart').addEventListener('click', () => {
      if (!N().isHost() || (T && !T.over)) return;
      const ps = N().people().map(p => ({ nr: p.nr, name: p.name })).slice(0, MAX);
      if (ps.length < MIN) return;
      N().send(30, { ps, fmt: $('tourFmt').value, seed: (Math.random() * 2 ** 31) | 0, tc: X().tc(), deck: X().deck() }, true);
    });
    $('tourNext').addEventListener('click', () => { if (T && N().isHost()) N().send(31, { s: T.seed, r: T.cur }, true); });
    $('tourBack').addEventListener('click', () => X().toGame());
    $('tourBoard').addEventListener('click', e => {
      const b = e.target.closest('button[data-m]');
      if (!b || !T || !T.live || myMatch() >= 0) return;
      const m = T.rounds[T.cur][+b.dataset.m];
      if (m && m.w === null && m.b >= 0) N().follow({ s: T.seed, r: T.cur, m: +b.dataset.m }, [T.ps[m.a].nr, T.ps[m.b].nr]);
    });
    $('tourCopy').addEventListener('click', () => X().copyInvite(N().room()));
    $('tourLeave').addEventListener('click', () => {
      // leaving in the middle forfeits, so ask for a second click
      if (T && !T.over && mine() >= 0 && !$('tourLeave').dataset.sure) {
        $('tourLeave').dataset.sure = '1'; $('tourLeave').textContent = 'Give up and leave?';
        leaveT = setTimeout(resetLeave, 4000);
        return;
      }
      X().quitTour();
    });
  });

  W.CRT = {
    onEvent, draw, show, wants,
    playing: () => !!T && !T.over,
    state: () => T,
    // after a draw in a knockout the players need to know what happens next
    note(G) { return T && T.fmt === 'ko' && !G.s.over.winner ? (G.tm.g ? ' Two draws, so a coin flip decides who goes through.' : ' A knockout needs a winner, so you play again in a few seconds with colours swapped.') : ''; },
    // the same tournament as seen by someone else: take it when it is further along than mine
    merge(t) {
      if (!t || !t.rounds) return;
      if (!T || T.seed !== t.seed || progress(t) > progress(T)) { T = t; changed(); }
    },
    load() { T = null; hold = Date.now() + 3500; const o = ss.get(); if (o && o.room === N().room()) T = o.T; },
    stop() { T = null; waitFor = ''; for (const k in missing) delete missing[k]; ss.del(); },
  };
})(typeof window !== 'undefined' ? window : globalThis);
