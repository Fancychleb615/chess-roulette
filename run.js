// Chess Roulette: Roulette Run. Friends in one room, four lives each. Every round the wheel picks one twist and
// everybody plays a bot on their own board. Losing costs a life, the first to win a round gets a shield.
// Like tournaments, every browser works out the same standings from the same events, so there is no server to run.
(function (W) {
  /* ---------- rules (no screen needed) ---------- */
  const LIVES = 4, LIMITS = [180, 300, 600], LEVELS = ['easy', 'normal', 'hard', 'expert'];
  // R.ps[i] = { nr, name, lives, sh: has a shield, log: one letter per round, w: wins, out: 0 or the order they went out in }
  // log: W won first, w won, l lost a life, s the shield broke instead, d draw, x left
  function make(o) {
    return {
      seed: o.seed | 0, lim: LIMITS.includes(o.lim) ? o.lim : 300, lvl: o.lvl, deck: o.deck,
      ps: o.ps.map(p => ({ nr: p.nr, name: p.name, lives: LIVES, sh: 0, log: '', w: 0, out: 0 })),
      cur: 0, live: false, over: false, first: -1, n: 0, dead: 0,
    };
  }
  const waiting = (R, i) => R.live && R.ps[i].lives > 0 && R.ps[i].log.length <= R.cur;
  function start(R, r) {
    if (R.over || R.live || r !== R.cur) return false;
    R.live = true; R.first = -1; R.n++;
    return true;
  }
  // w: 1 won, 0 lost, -1 draw, -2 left for good
  function result(R, r, i, w) {
    const p = R.ps[i];
    if (!p || R.over || !p.lives) return false;
    if (w === -2) { p.lives = 0; p.sh = 0; p.log += 'x'; p.out = ++R.dead; }
    else {
      if (r !== R.cur || !waiting(R, i)) return false;
      if (w === 1) { p.w++; p.log += R.first < 0 ? 'W' : 'w'; if (R.first < 0) { R.first = i; p.sh = 1; } }
      else if (w === -1) p.log += 'd';
      else if (w !== 0) return false;
      else if (p.sh) { p.sh = 0; p.log += 's'; }
      else { p.lives--; p.log += 'l'; if (!p.lives) p.out = ++R.dead; }
    }
    R.n++;
    const left = R.ps.filter(x => x.lives).length;
    if (!left || (R.ps.length > 1 && left === 1)) { R.over = true; R.live = false; }
    else if (R.live && !R.ps.some((x, k) => waiting(R, k))) { R.live = false; R.cur++; }
    return true;
  }
  // Everybody gets the same twist, the same colour and the same bot. Bots get better every two rounds.
  function params(R) {
    const seed = (R.seed ^ Math.imul(R.cur + 1, 0x9E3779B1)) | 0, E = W.CR;
    return { seed, ev: E.pickEvent(R.deck, seed), deck: R.deck, my: E.rng(seed ^ 0x77)() < 0.5 ? 'w' : 'b', level: LEVELS[Math.min(3, R.lvl + (R.cur >> 1))], run: { s: R.seed, r: R.cur } };
  }
  const rank = R => R.ps.map((p, i) => i).sort((a, b) => { const x = R.ps[a], y = R.ps[b]; return (y.lives > 0) - (x.lives > 0) || (x.lives ? y.lives - x.lives || y.w - x.w : y.out - x.out) || a - b; });
  W.RE = { LIVES, LIMITS, make, start, result, waiting, params, rank };
  if (!W.document) return;

  /* ---------- the page ---------- */
  const X = () => W.CRX, N = () => X().net, $ = id => document.getElementById(id), esc = s => X().esc(s);
  const MAX = 8, PAUSE = 12000;
  let R = null, endAt = 0, nextAt = 0, hold = 0, sentAt = 0, askedAt = 0, sentKey = '', leaveT = 0;
  const missing = {}, boards = {};
  const ss = {
    get(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
    del(k) { try { sessionStorage.removeItem(k); } catch (e) { /* ignore */ } },
  };
  const mine = () => (R ? R.ps.findIndex(p => p.nr === N().myNr()) : -1);
  const myGame = () => { const G = W.CRApp.G; return G && G.run && R && G.run.s === R.seed && G.run.r === R.cur ? G : null; };
  const wants = t => { const i = mine(); return !!t && i >= 0 && t.s === R.seed && t.r === R.cur && waiting(R, i); };
  const solo = () => R.ps.length === 1;
  const botName = () => ({ easy: 'Easy', normal: 'Normal', hard: 'Hard', expert: 'Expert' }[params(R).level]);
  function save() { ss.set('cr.run', { room: N().room(), R, endAt, nextAt }); }
  function changed() { save(); draw(); }

  // A round starts: the wheel turns first, so that does not count as playing time.
  function begin() {
    endAt = Date.now() + (W.CR.EV[params(R).ev].parts ? 17000 : 9000) + R.lim * 1000;
    for (const k in boards) delete boards[k];
    changed();
    const i = mine();
    if (i >= 0 && waiting(R, i)) X().runGame(params(R));
  }
  function report(G) {
    if (!wants(G.run) || !G.s.over) return;
    const key = G.run.s + ':' + G.run.r, now = Date.now();
    if (sentKey === key && now - sentAt < 2500) return;
    sentKey = key; sentAt = now;
    N().send(42, { s: R.seed, r: R.cur, i: mine(), w: !G.s.over.winner ? -1 : G.s.over.winner === G.my ? 1 : 0 }, true);
  }
  // After every move: remember the game for a refresh, and show the others my board.
  function moved(G) {
    if (!R || !N().isRun()) return;
    ss.set('cr.runG', { s: G.run.s, r: G.run.r, moves: G.moves, army: G.army || null });
    if (G.s.over || G.s.turn === G.my) sendBoard(G);
    report(G);
  }
  function sendBoard(G, to) {
    if (N().people().length < 2 || G.build) return;
    N().send(43, { r: G.run.r, p: G.s.ply, c: G.my, b: G.s.b.map(p => (!p ? '.' : p[0] === 'x' ? 'x' : p[0] === 'w' ? p[1].toUpperCase() : p[1])).join('') }, false, to);
  }

  function tick() {
    if (!R || !N().isRun()) return;
    const now = Date.now(), i = mine();
    if (i >= 0 && waiting(R, i) && now > hold) {
      const G = myGame();
      if (G) { if (G.s.over) report(G); else if (now > endAt) X().runTimeUp(); }
      else if (!N().spinning()) {
        const o = ss.get('cr.runG'); // I refreshed: pick up where I was
        X().runGame(params(R), o && o.s === R.seed && o.r === R.cur ? o : { moves: [], army: null });
      }
    }
    for (const p of R.ps) if (N().has(p.nr)) delete missing[p.nr]; else missing[p.nr] = missing[p.nr] || now;
    // The host keeps the run going. If the host is asleep (a locked phone, say), the next player does it a little later.
    const turn = N().people().filter(p => !p.away).findIndex(p => p.me), late = turn * 6000;
    if (turn >= 0 && !R.over && now > hold) {
      const s = R.seed, r = R.cur;
      R.ps.forEach((p, k) => {
        if (!p.lives) return;
        if (missing[p.nr] && now - missing[p.nr] > 4000 + late) N().send(42, { s, r, i: k, w: -2 }, true);
      });
      if (!R.live && now >= nextAt + late && now - askedAt > 4000) { askedAt = now; N().send(41, { s, r }, true); }
    }
    clock();
  }
  setInterval(tick, 1000);

  // The others are in a later round than I am, so I missed something: ask for the standings.
  let synced = 0;
  function behind(r) {
    if (R.over || !Number.isInteger(r) || r <= R.cur) return false;
    if (Date.now() - synced > 3000) { synced = Date.now(); N().send(8, {}); }
    return true;
  }
  function onEvent(code, d, from) {
    if (code === 40) {
      if ((R && !R.over) || from !== N().hostNr()) return;
      const S = W.CRSafe, ps = (Array.isArray(d.ps) ? d.ps : []).slice(0, MAX).map(p => ({ nr: Number(p && p.nr) || 0, name: S.word(p && p.name, 16) })), deck = S.deck(d.deck);
      if (!ps.length) return;
      R = make({ ps, seed: S.seed(d.seed), lim: d.lim, lvl: [0, 1, 2].includes(d.lvl) ? d.lvl : 0, deck: deck.length ? deck : ['classic'] });
      hold = 0; start(R, 0); begin();
    } else if (code === 41) {
      if (!R || d.s !== R.seed || behind(d.r) || !start(R, d.r)) return;
      begin();
    } else if (code === 42) {
      if (!R || d.s !== R.seed || !Number.isInteger(d.i) || !R.ps[d.i] || behind(d.r)) return;
      // you only report your own result, unless somebody is gone, and everyone can check that
      const x = R.ps[d.i].nr;
      if (from !== x && !(d.w === -2 && !N().has(x))) return;
      const was = R.live;
      if (!result(R, d.r, d.i, d.w)) return;
      const p = R.ps[d.i], me = p.nr === N().myNr(), c = p.log.slice(-1);
      if (was && !R.live) nextAt = Date.now() + PAUSE;
      changed();
      if (c === 'W') { if (me) X().snd.play('promote'); X().toast(me ? 'You won first! You get a shield.' : `${p.name} won first and gets a shield`); }
      else if (!p.lives && !me) X().toast(c === 'x' ? `${p.name} left the run` : `${p.name} is out!`);
      if (R.over) ended();
    } else if (code === 43) {
      if (!R || d.r !== R.cur || typeof d.b !== 'string' || !/^[.xpnbrqkfaPNBRQKFA]{64}$/.test(d.b)) return;
      boards[from] = { b: d.b, p: Number.isInteger(d.p) ? d.p : 0, c: d.c === 'b' ? 'b' : 'w' };
      if (!$('run').hidden) drawBoards();
    }
  }
  function ended() {
    const top = R.ps[rank(R)[0]], G = W.CRApp.G;
    if (!solo()) {
      if (top.nr === N().myNr()) W.CRAch.give('run');
      X().snd.play('start'); X().toast(`${top.name} wins the Roulette Run!`);
    }
    // the last one standing does not have to finish their game
    if (G && G.run && !G.s.over) setTimeout(() => { if (W.CRApp.G === G && !G.s.over && N().isRun()) { X().clearGame(); show(); } }, 1800);
  }

  /* drawing */
  const SHIELD = '<svg class="shield" viewBox="0 0 24 24" role="img" aria-label="Shield"><path d="M12 2l8 3v6c0 5.500-3.500 9-8 11-4.500-2-8-5.500-8-11V5z" fill="#7fd3ff" stroke="#0b3a57" stroke-width="1.800" stroke-linejoin="round"/><path d="M8 12l3 3 5-6" fill="none" stroke="#0b3a57" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const hearts = p => `<span class="hearts" role="img" aria-label="${p.lives} ${p.lives === 1 ? 'life' : 'lives'}">${'♥'.repeat(p.lives)}<i>${'♥'.repeat(LIVES - p.lives)}</i></span>${p.sh ? SHIELD : ''}`;
  const LOG = { W: ['1st', 'won first'], w: ['W', 'won'], l: ['L', 'lost a life'], s: ['S', 'the shield broke'], d: ['=', 'draw'], x: ['X', 'left'] };
  const SAID = { W: 'Won first and got a shield', w: 'Won', l: 'Lost a life', s: 'Shield broke, no life lost', d: 'Draw, no life lost' };
  function status(p, i) {
    if (!p.lives) return p.log.endsWith('x') ? 'Left the run' : `Out in round ${p.log.length}`;
    if (R.over) return solo() ? '' : 'Last one standing!';
    if (waiting(R, i)) return N().has(p.nr) ? (boards[p.nr] ? `Playing, move ${Math.floor(boards[p.nr].p / 2) + 1}` : 'Playing') : 'Reconnecting...';
    return SAID[p.log.slice(-1)] || '';
  }
  function mini(b) {
    let h = '';
    for (let d = 0; d < 64; d++) {
      const sq = b.c === 'b' ? 63 - d : d, t = b.b[sq], w = t !== t.toLowerCase();
      h += `<div class="sq${((sq >> 3) + sq) % 2 ? ' d' : ''}">${t === '.' ? '' : t === 'x' ? '<span class="pc x">🦆</span>' : `<span class="pc ${w ? 'w' : 'b'}">${W.CRLook.glyph(w ? 'w' : 'b', t.toLowerCase())}</span>`}</div>`;
    }
    return `<div class="mini" aria-hidden="true">${h}</div>`;
  }
  function drawBoards() {
    if (!R) return;
    R.ps.forEach((p, i) => {
      const el = document.querySelector(`#runBoard [data-i="${i}"]`);
      if (!el) return;
      const on = waiting(R, i) && boards[p.nr];
      el.querySelector('small').textContent = status(p, i);
      el.querySelector('.miniBox').innerHTML = on ? mini(boards[p.nr]) : '';
    });
  }
  function card(i) {
    const p = R.ps[i];
    return `<div class="rp${p.lives ? '' : ' out'}${R.over && !solo() && rank(R)[0] === i ? ' top' : ''}" data-i="${i}"><div class="rpTop"><b class="${p.nr === N().myNr() ? 'me' : ''}">${esc(p.name)}</b><span>${hearts(p)}</span></div><div class="rpLog">${
      [...p.log].map((c, k) => `<span class="r-${c}" title="Round ${k + 1}: ${LOG[c][1]}">${LOG[c][0]}</span>`).join('')}</div><small></small><div class="miniBox"></div></div>`;
  }
  const left = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  // Only the numbers that change every second.
  function clock() {
    if (!R) return;
    const t = R.live ? left(Math.min(R.lim * 1000, endAt - Date.now())) : '';
    for (const id of ['runTime', 'miniTime']) { $(id).textContent = t; $(id).classList.toggle('low', R.live && endAt - Date.now() < 30000); }
    if (!R.over && !R.live) { const s = Math.max(0, Math.ceil((nextAt - Date.now()) / 1000)); $('runSub').textContent = `Round ${R.cur + 1} starts ${s ? `in ${s}` : 'now'}.`; }
  }
  function drawMini() {
    const G = W.CRApp.G, on = !!(R && G && G.run);
    $('runMini').hidden = !on;
    if (!on) return;
    $('miniTitle').textContent = `Round ${G.run.r + 1}`;
    $('miniList').innerHTML = R.ps.map(p => `<div class="${p.lives ? '' : 'out'}"><b class="${p.nr === N().myNr() ? 'me' : ''}">${esc(p.name)}</b><span>${hearts(p)}</span></div>`).join('');
    clock();
  }
  function draw() {
    if (!N().isRun()) return;
    drawMini();
    const host = N().isHost(), ps = N().people(), on = !!R && !R.over, G = W.CRApp.G, i = mine();
    $('runCode').textContent = N().room();
    $('runSetup').hidden = !host || on;
    $('runStart').textContent = ps.length < 2 ? 'Practise alone' : R ? 'Start a new run' : 'Start the run';
    $('runHow').hidden = !!R;
    $('runPeople').innerHTML = on ? '' : `<div class="players">${ps.map(p => `<div>${esc(p.name)}${p.me ? ' (you)' : ''}${p.host ? ' · host' : ''}${p.away ? ' (reconnecting...)' : ''}</div>`).join('')}${
      ps.length < MAX ? `<div class="wait">${ps.length < 2 ? 'Waiting for friends to join...' : `Room for ${MAX - ps.length} more`}</div>` : ''}</div>`;
    let line, sub = '';
    if (!R) {
      line = ps.length < 2 ? 'Invite your friends' : host ? 'Ready when you are' : 'Waiting for the host to start';
      sub = 'Send the invite link. Up to 8 can play.';
    } else if (R.over) {
      line = solo() ? `You made it to round ${R.cur + 1}` : `${R.ps[rank(R)[0]].name} wins the Roulette Run!`;
      sub = host ? '' : 'The host can start a new one.';
    } else if (R.live) {
      line = `Round ${R.cur + 1}: ${W.CR.EV[params(R).ev].name}`;
      sub = i < 0 ? 'You can watch the boards here and join the next run.' : !R.ps[i].lives ? 'You are out, but you can watch the others.' : waiting(R, i) ? 'Beat the bot before the time runs out.' : 'You are done. Watch the others while you wait.';
    } else line = `Round ${R.cur} is over`;
    $('runLine').textContent = line; $('runSub').textContent = sub;
    $('runInfo').textContent = R ? `${botName()} bots · ${R.lim / 60} minutes a round` : 'Four lives each. Last one standing wins.';
    $('runTime').textContent = '';
    $('runBack').hidden = !(G && G.run && !G.s.over);
    $('runBoard').innerHTML = R ? (R.over ? rank(R) : R.ps.map((p, k) => k)).map(card).join('') : '';
    drawBoards(); clock();
  }
  function show() {
    X().view('run');
    $('runSide').appendChild($('chat')); $('chat').hidden = false;
    resetLeave(); draw();
  }
  function resetLeave() { clearTimeout(leaveT); $('runLeave').textContent = 'Leave'; $('runLeave').dataset.sure = ''; }

  document.addEventListener('DOMContentLoaded', () => {
    $('runStart').addEventListener('click', () => {
      if (!N().isHost() || (R && !R.over)) return;
      const ps = N().people().map(p => ({ nr: p.nr, name: p.name })).slice(0, MAX);
      N().send(40, { ps, seed: (Math.random() * 2 ** 31) | 0, lim: +$('runLim').value, lvl: +$('runLvl').value, deck: X().deck() }, true);
    });
    $('runBack').addEventListener('click', () => { X().toGame(); drawMini(); });
    $('runCopy').addEventListener('click', () => X().copyInvite(N().room()));
    $('runLeave').addEventListener('click', () => {
      // leaving in the middle means you are out, so ask for a second click
      const i = mine();
      if (R && !R.over && i >= 0 && R.ps[i].lives && !$('runLeave').dataset.sure) {
        $('runLeave').dataset.sure = '1'; $('runLeave').textContent = 'Give up and leave?';
        leaveT = setTimeout(resetLeave, 4000);
        return;
      }
      X().goHome(true);
    });
  });

  W.CRRun = {
    onEvent, draw, show, wants, moved, report, drawMini,
    playing: () => !!R && !R.over,
    state: () => (R ? Object.assign({}, R, { left: Math.max(0, endAt - Date.now()) }) : null),
    board(to) { const G = myGame(); if (G && !G.s.over) sendBoard(G, [to]); },
    // what the result card says about lives
    note(G) {
      const i = mine(), o = G.s.over;
      if (i < 0 || G.run.s !== R.seed) return '';
      const p = R.ps[i], c = p.log[G.run.r] || (!o.winner ? 'd' : o.winner === G.my ? '' : p.sh ? 's' : 'l'), n = p.log[G.run.r] ? p.lives : p.lives - 1;
      return { W: ' You won first, so you get a shield!', w: ' Someone else was faster, so no shield this time.', d: ' A draw costs no life.', s: ' Your shield broke, so you keep your lives.', l: n > 0 ? ` You lose a life and have ${n} left.` : ' That was your last life.' }[c] || '';
    },
    merge(t) {
      if (!t || (R && R.seed === t.seed && t.n <= R.n)) return;
      const same = R && R.seed === t.seed && R.cur === t.cur && R.live && endAt;
      if (!same) endAt = Date.now() + t.left;
      delete t.left; R = t; nextAt = Date.now() + PAUSE;
      changed();
    },
    load() {
      R = null; hold = Date.now() + 2500;
      const o = ss.get('cr.run'), room = N().room();
      if (o && o.room === room) { R = o.R; endAt = o.endAt; nextAt = Math.max(o.nextAt, Date.now() + 4000); }
      // ask once more a little later, in case something happened while the answer was on its way
      setTimeout(() => { if (N().isRun() && N().room() === room) N().send(8, {}); }, 4000);
    },
    stop() { R = null; sentKey = ''; for (const o of [missing, boards]) for (const k in o) delete o[k]; ss.del('cr.run'); ss.del('cr.runG'); $('runMini').hidden = true; },
  };
})(typeof window !== 'undefined' ? window : globalThis);
