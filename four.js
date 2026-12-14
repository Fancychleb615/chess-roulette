// Chess Roulette: four-player chess. Rules, bots and screen.
// Board: 14x14 with the 3x3 corners cut off, index = row*14 + col. Seats go clockwise: 0 bottom, 1 left, 2 top, 3 right.
// Pieces are seat digit + type, e.g. "0k", "2p". Win by capturing kings: the last king standing wins.
(function (W) {
  'use strict';
  const N = 14, SEATS = ['Red', 'Blue', 'Yellow', 'Green'];
  const on = (r, c) => r >= 0 && r < N && c >= 0 && c < N && !((r < 3 || r > 10) && (c < 3 || c > 10));
  // Turn a square from seat 0's point of view into the same square from seat v's point of view.
  const turnTo = (v, r, c) => { for (let i = 0; i < v; i++) [r, c] = [c, N - 1 - r]; return [r, c]; };
  const at = (v, r, c) => { const [a, b] = turnTo(v, r, c); return a * N + b; };
  const FWD = [[-1, 0], [0, 1], [1, 0], [0, -1]];
  const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]], DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const VAL = { p: 100, n: 300, b: 400, r: 500, q: 900, k: 0 };
  const QUIET = 100; // turns without a capture or pawn move before the strongest army wins
  const BACK = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  // How far a pawn has walked: its start row is 1, it promotes on 7 (its 8th row).
  const walked = (seat, sq) => { const r = Math.floor(sq / N), c = sq % N; return [N - 1 - r, c, r, N - 1 - c][seat]; };

  // Teams (2v2): Red and Yellow against Blue and Green. Partners cannot take each other, and the first king captured ends the game.
  const foe = (s, a, b) => (s.team ? (a + b) % 2 === 1 : a !== b);

  function newGame(team) {
    const b = Array(N * N).fill(null);
    for (let v = 0; v < 4; v++) for (let i = 0; i < 8; i++) { b[at(v, 13, 3 + i)] = v + BACK[i]; b[at(v, 12, 3 + i)] = v + 'p'; }
    return { team: !!team, b, turn: 0, alive: [true, true, true, true], cast: [3, 3, 3, 3], ply: 0, quiet: 0, last: null, out: [], over: null };
  }

  function attacks(b, sq, each) {
    const p = b[sq], seat = +p[0], t = p[1], r = Math.floor(sq / N), c = sq % N;
    const step = ds => { for (const [x, y] of ds) if (on(r + x, c + y)) each((r + x) * N + c + y); };
    const slide = ds => { for (const [x, y] of ds) { let a = r + x, d = c + y; while (on(a, d)) { each(a * N + d); if (b[a * N + d]) break; a += x; d += y; } } };
    if (t === 'p') { const [x, y] = FWD[seat]; step(x ? [[x, -1], [x, 1]] : [[-1, y], [1, y]]); }
    else if (t === 'n') step(KN);
    else if (t === 'k') { step(ORTH); step(DIAG); }
    else { if (t !== 'r') slide(DIAG); if (t !== 'b') slide(ORTH); }
  }

  function moves(s, seat) {
    const out = [], b = s.b;
    if (s.over || !s.alive[seat]) return out;
    for (let sq = 0; sq < b.length; sq++) {
      const p = b[sq];
      if (!p || +p[0] !== seat) continue;
      const t = p[1];
      if (t === 'p') {
        const [x, y] = FWD[seat], r = Math.floor(sq / N), c = sq % N;
        if (on(r + x, c + y) && !b[(r + x) * N + c + y]) {
          out.push({ f: sq, t: (r + x) * N + c + y });
          if (walked(seat, sq) === 1 && !b[(r + 2 * x) * N + c + 2 * y]) out.push({ f: sq, t: (r + 2 * x) * N + c + 2 * y });
        }
      }
      attacks(b, sq, to => { const q = b[to]; if (q ? +q[0] !== seat && (foe(s, seat, +q[0]) || !s.alive[+q[0]]) : t !== 'p') out.push({ f: sq, t: to }); });
      if (t === 'k' && s.cast[seat] && sq === at(seat, 13, 7)) {
        const clear = cs => cs.every(c => !b[at(seat, 13, c)]);
        if (s.cast[seat] & 1 && b[at(seat, 13, 10)] === seat + 'r' && clear([8, 9])) out.push({ f: sq, t: at(seat, 13, 9), rook: [at(seat, 13, 10), at(seat, 13, 8)] });
        if (s.cast[seat] & 2 && b[at(seat, 13, 3)] === seat + 'r' && clear([4, 5, 6])) out.push({ f: sq, t: at(seat, 13, 5), rook: [at(seat, 13, 3), at(seat, 13, 6)] });
      }
    }
    return out;
  }

  // Pass the turn to the next player who can move, and decide whether the game is over.
  function passOn(n) {
    const left = [0, 1, 2, 3].filter(i => n.alive[i]);
    if (n.team) {
      const took = n.killed >= 0 && n.cap && n.cap[1] === 'k', up = [0, 1].filter(t => n.alive[t] || n.alive[t + 2]);
      if (took || up.length < 2) { const t = took ? 1 - n.killed % 2 : up[0]; n.over = { winner: t, reason: took ? 'King captured' : 'The losing team gave up' }; return n; }
    }
    if (left.length <= 1) { n.over = { winner: left.length ? left[0] : -1, reason: 'Last king standing' }; return n; }
    if (n.quiet >= QUIET) {
      const army = v => n.b.reduce((t, p) => t + (p && +p[0] === v ? VAL[p[1]] : 0), 0);
      if (n.team) {
        const d = army(0) + army(2) - army(1) - army(3);
        n.over = { winner: d > 0 ? 0 : d < 0 ? 1 : -1, reason: 'Nothing was captured for too long, so the strongest team wins' };
        return n;
      }
      left.sort((x, y) => army(y) - army(x));
      n.over = { winner: army(left[0]) > army(left[1]) ? left[0] : -1, rank: left, army: [0, 1, 2, 3].map(army), reason: 'Nothing was captured for too long, so the strongest army wins' };
      return n;
    }
    for (let i = 1; i <= 4; i++) {
      const v = (n.turn + i) % 4;
      if (n.alive[v] && moves(n, v).length) { n.turn = v; return n; }
    }
    n.over = { winner: -1, reason: 'Nobody can move' };
    return n;
  }
  const copy = s => ({ team: s.team, b: s.b.slice(), turn: s.turn, alive: s.alive.slice(), cast: s.cast.slice(), ply: s.ply, quiet: s.quiet, last: s.last, out: s.out.slice(), over: s.over });

  function raw(s, m) {
    const n = copy(s), b = n.b, p = b[m.f], seat = +p[0], cap = b[m.t];
    n.ply++; n.quiet = cap || p[1] === 'p' ? 0 : s.quiet + 1; n.last = { f: m.f, t: m.t };
    n.cap = cap || null; n.killed = -1; n.promoted = false;
    b[m.t] = p; b[m.f] = null;
    if (m.rook) { b[m.rook[1]] = b[m.rook[0]]; b[m.rook[0]] = null; }
    if (p[1] === 'p' && walked(seat, m.t) >= 7) { b[m.t] = seat + 'q'; n.promoted = true; }
    if (p[1] === 'k') n.cast[seat] = 0;
    for (const sq of [m.f, m.t]) for (let v = 0; v < 4; v++) {
      if (sq === at(v, 13, 10)) n.cast[v] &= ~1;
      if (sq === at(v, 13, 3)) n.cast[v] &= ~2;
    }
    if (cap && cap[1] === 'k' && n.alive[+cap[0]]) { n.killed = +cap[0]; n.alive[n.killed] = false; n.out.push(n.killed); }
    return n;
  }
  const play = (s, m) => passOn(raw(s, m));
  function resign(s, seat) {
    if (s.over || !s.alive[seat]) return s;
    const n = copy(s);
    n.alive[seat] = false; n.out.push(seat); n.killed = seat; n.cap = null; n.promoted = false;
    if (n.turn === seat) { n.ply++; return passOn(n); }
    const t = n.turn; passOn(n);
    if (!n.over) n.turn = t;
    return n;
  }

  // Cheapest attacker of every square, per seat.
  function attackMap(s) {
    const map = [0, 1, 2, 3].map(() => new Uint16Array(N * N));
    for (let sq = 0; sq < s.b.length; sq++) {
      const p = s.b[sq];
      if (!p || !s.alive[+p[0]]) continue;
      const a = map[+p[0]], v = (VAL[p[1]] || 2000) + 1;
      attacks(s.b, sq, to => { if (!a[to] || a[to] > v) a[to] = v; });
    }
    return map;
  }
  function underFire(s, map, seat, sq) {
    let least = 0;
    for (let v = 0; v < 4; v++) if (foe(s, v, seat) && map[v][sq] && (!least || map[v][sq] < least)) least = map[v][sq];
    return least;
  }

  // Reward boxing in enemy kings, most of all when there is no way out.
  const RING = ORTH.concat(DIAG);
  function hunt(n, map, me) {
    let sc = 0;
    const left = n.alive.filter(Boolean).length, w = n.team ? 1.5 : left === 2 ? 3 : left === 3 ? 1.5 : 1;
    for (let v = 0; v < 4; v++) {
      if (!foe(n, v, me) || !n.alive[v]) continue;
      const k = n.b.indexOf(v + 'k'), r = Math.floor(k / N), c = k % N;
      let safe = 0;
      for (const [x, y] of RING) {
        const q = (r + x) * N + c + y;
        if (on(r + x, c + y) && !(n.b[q] && +n.b[q][0] === v) && !underFire(n, map, v, q)) safe++;
      }
      sc -= safe * 5 * w;
      if (left === 2 && !n.team) {
        sc -= (Math.abs(6.5 - r) + Math.abs(6.5 - c)) * -4;
        const mine = n.b.indexOf(me + 'k');
        sc -= Math.max(Math.abs(Math.floor(mine / N) - r), Math.abs(mine % N - c)) * 6;
      }
      if (map[me][k] && !moves(n, v).some(m => { const z = raw(n, m); return !underFire(z, attackMap(z), v, z.b.indexOf(v + 'k')); })) sc += 5000;
    }
    return sc;
  }

  function botMove(s) {
    const me = s.turn, pal = s.team ? (me + 2) % 4 : me;
    let best = null, top = -Infinity;
    for (const m of moves(s, me)) {
      const n = raw(s, m), map = attackMap(n);
      let sc = Math.random() * 14;
      if (n.killed >= 0) sc += 20000;
      else if (n.cap) sc += VAL[n.cap[1]] * (s.alive[+n.cap[0]] ? 1 : 0.15);
      if (n.promoted) sc += 700;
      if (m.rook) sc += 45;
      let worst = 0, threat = 0, palWorst = 0;
      for (let sq = 0; sq < n.b.length; sq++) {
        const p = n.b[sq];
        if (!p) continue;
        const seat = +p[0], t = p[1];
        if (seat === me) {
          const a = underFire(n, map, me, sq);
          if (a) {
            if (t === 'k') sc -= 9000;
            else { const loss = map[me][sq] || map[pal][sq] ? Math.max(0, VAL[t] - a) : VAL[t]; if (loss > worst) worst = loss; }
          }
          if (t === 'p') sc += walked(me, sq) * 5;
          else if (t === 'n' || t === 'b') sc -= (Math.abs(Math.floor(sq / N) - 6.5) + Math.abs(sq % N - 6.5)) * 4;
          else if (t === 'k') sc -= walked(me, sq) * 12;
          else if (t === 'q' && n.ply < 24) sc -= walked(me, sq) * 5;
        } else if (seat === pal) { // look after my partner too
          const a = n.alive[pal] && underFire(n, map, pal, sq);
          if (a && t === 'k') sc -= 5000;
          else if (a) palWorst = Math.max(palWorst, map[me][sq] || map[pal][sq] ? Math.max(0, VAL[t] - a) : VAL[t]);
        } else if (n.alive[seat] && map[me][sq]) threat = Math.max(threat, t === 'k' ? 60 : underFire(n, map, me, sq) === 0 ? VAL[t] * 0.12 : 0);
      }
      sc -= palWorst * 0.4;
      sc += threat - worst * 0.9 * (1 - 0.7 * Math.min(1, s.quiet / 60)) + hunt(n, map, me);
      if (sc > top) { top = sc; best = m; }
    }
    return best;
  }

  W.F4 = { newGame, moves, play, resign, attackMap, underFire, botMove, at, on, walked, N };
  if (!W.document) return;

  /* ---------- screen ---------- */
  const X = () => W.CRX, $ = id => document.getElementById(id);
  const TURN_MS = 45000, RULES = 'Capture a king to knock its owner out. Their pieces turn grey and stay as obstacles. Pawns become queens on their 8th row. Last king standing wins. If 100 turns pass without a capture or pawn move, the strongest army wins.';
  let Q = null; // { s, seats, mode, my, view, log, sel, legal, start, sentAt, down, gone, rated }
  const online = () => !!Q && Q.mode === 'online';
  const running = () => online() && !Q.s.over;
  const isBot = i => (Q.mode === 'local' ? false : Q.mode === 'bot' ? i !== Q.my : !Q.seats[i].nr || !X().net.present(Q.seats[i].nr));
  const myTurn = () => !!Q && !Q.s.over && !Q.busy && (Q.mode === 'local' || Q.s.turn === Q.my);
  // Online, one connected player (the lowest number) moves for the bots, for anyone who dropped out and for anyone who runs out of time.
  const iRunBots = () => {
    if (!online()) return true;
    const ns = Q.seats.map(x => x.nr).filter(nr => nr && X().net.present(nr));
    return ns.length > 0 && Math.min(...ns) === X().net.myNr();
  };

  function begin(o) {
    X().clearGame();
    Q = Object.assign({ s: newGame(o.team), log: [], lines: [], sel: -1, start: performance.now(), busy: false, shown: false, down: {}, gone: {} }, o);
    Q.view = Q.my >= 0 ? Q.my : 0;
    Q.legal = moves(Q.s, Q.s.turn);
    $('fourSide').appendChild($('chat'));
    $('chat').hidden = !online();
    $('fourResign').hidden = Q.mode === 'local' || Q.my < 0;
    $('fourLeave').textContent = online() && Q.my < 0 ? 'Stop watching' : 'Leave';
    $('fourName').textContent = Q.team ? '2v2 team chess' : 'Four-player chess';
    $('fourRules').textContent = Q.team ? 'Red and Yellow play against Blue and Green. Partners sit opposite each other and cannot take each other\'s pieces. Capture either enemy king and your team wins, so look after your partner. Pawns become queens on their 8th row.' : RULES;
    X().view('four');
    draw();
  }
  const side = i => (i % 2 ? 'Blue and Green' : 'Red and Yellow');
  const hi = () => X().toast(Q.my < 0 ? 'You are watching this game' : Q.team ? `You are ${SEATS[Q.my]}. Your partner is ${who((Q.my + 2) % 4)} (${SEATS[(Q.my + 2) % 4]}).` : `You are ${SEATS[Q.my]}.`);
  function startLocal(mode, team) {
    const name = X().myName();
    begin(mode === 'bot'
      ? { mode, team, my: Math.floor(Math.random() * 4), seats: null }
      : { mode, team, my: -1, seats: SEATS.map(n => ({ name: n })) });
    if (mode === 'bot') { Q.seats = SEATS.map((n, i) => ({ name: i === Q.my ? name : 'Bot ' + n })); draw(); }
    X().snd.play('start');
    if (mode === 'bot') hi();
  }

  // Change the state by one log entry: [from, to] is a move, [-1, seat] means that seat resigned.
  function apply(entry, quiet, dropped) {
    const before = Q.s;
    let anim = null;
    if (entry[0] < 0) {
      if (!before.alive[entry[1]]) return false;
      Q.s = resign(before, entry[1]);
      Q.lines.push(`${who(entry[1])} resigned`);
    } else {
      const m = Q.legal.find(x => x.f === entry[0] && x.t === entry[1]);
      if (!m) return false;
      const mover = before.turn;
      Q.s = play(before, m);
      const n = Q.s;
      if (n.killed >= 0) Q.lines.push(`${who(mover)} captured ${who(n.killed)}'s king`);
      else if (n.cap) Q.lines.push(`${who(mover)} took ${before.alive[+n.cap[0]] ? who(+n.cap[0]) + "'s" : 'a grey'} ${NAMES[n.cap[1]]}`);
      if (n.promoted) Q.lines.push(`${who(mover)} got a new queen`);
      if (!dropped) anim = { f: m.f, t: m.t, rook: m.rook };
      else if (m.rook) anim = { f: m.rook[0], t: m.rook[1] };
      if (!quiet) X().snd.play(n.killed >= 0 ? 'boom' : n.promoted ? 'promote' : m.rook ? 'castle' : n.cap ? 'capture' : 'move');
    }
    Q.log.push(entry);
    for (const i of Q.s.out) if (!(i in Q.down)) Q.down[i] = Q.log.length;
    Q.legal = moves(Q.s, Q.s.turn);
    Q.sel = -1; Q.busy = false; Q.start = performance.now();
    if (quiet) return true;
    if (online()) X().net.save();
    track();
    if (Q.s.killed >= 0 && Q.log.length) X().toast(`${who(Q.s.killed)} is out!`);
    draw(anim);
    if (Q.s.over) setTimeout(end, 800);
    return true;
  }
  const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  const who = i => Q.seats[i].name;

  // Online moves go through the server and are applied when they come back, so everyone sees the same order.
  function submit(entry, dropped) {
    if (online()) { Q.busy = true; Q.sent = performance.now(); Q.dropped = dropped ? Q.s.ply : -1; X().net.send(21, { p: Q.s.ply, f: entry[0], t: entry[1] }, true); Q.sel = -1; draw(); }
    else apply(entry, false, dropped);
  }

  setInterval(() => {
    if (!Q || Q.s.over || !Q.seats) return;
    const t = performance.now() - Q.start, i = Q.s.turn;
    const el = $('fourClock');
    if (el) { const left = Math.max(0, Math.ceil((TURN_MS - t) / 1000)); el.textContent = left; el.classList.toggle('low', left <= 10); }
    if (Q.busy) { if (performance.now() - Q.sent > 4000) Q.busy = false; return; } // the server never answered: allow another try
    const bot = isBot(i);
    const watched = [0, 1, 2, 3].some(k => Q.s.alive[k] && !isBot(k)); // once only bots are left, hurry up
    if (!(bot ? t > (watched ? 750 : 100) : online() && t > TURN_MS) || !iRunBots()) return;
    const m = botMove(Q.s);
    if (!m) return;
    submit([m.f, m.t]);
  }, 100);

  // Rating. Only real players count. I finished ahead of everyone who was out (or left for good) before me.
  // The result is final as soon as it is known for every real opponent, so a knocked out player can leave freely.
  function track(leaving) {
    if (!online() || Q.rated || Q.my < 0) return;
    if (Q.team) { Q.rated = true; Q.ratingTxt = 'Team games are not rated.'; return; }
    const R = X().rate4, s = Q.s, me = Q.my, EARLY = 4; // anyone out before all four have moved is not rated
    if (!R.open()) { Q.rated = true; Q.ratingTxt = 'This game is already counted in your four-player rating.'; return; }
    const fell = i => Math.min(i in Q.down ? Q.down[i] : Infinity, i in Q.gone ? Q.gone[i] : Infinity);
    const mine = me in Q.down ? Q.down[me] : leaving ? Q.log.length + 0.5 : Infinity;
    const opps = [0, 1, 2, 3].filter(i => i !== me && Q.seats[i].nr && fell(i) >= EARLY);
    const decided = mine < Infinity || s.over || opps.every(i => fell(i) < Infinity);
    const res = mine < EARLY ? [] : opps.map(i => {
      const r = Q.elos[i] || 1200;
      if (fell(i) < mine) return { r, s: 1 };
      if (mine < Infinity || !s.over) return { r, s: 0 };
      const a = s.over.army; // the game ended with both of us still in
      return { r, s: !a || a[me] === a[i] ? 0.5 : a[me] > a[i] ? 1 : 0 };
    });
    if (!decided) { R.hold(Q.log.length < EARLY ? [] : res); return; }
    Q.rated = true;
    Q.ratingTxt = R.settle(res) || (mine < EARLY ? 'Not rated: you were out before everyone had moved.' : 'Not rated: no real opponents were left.');
    if (!s.over) X().toast(Q.ratingTxt);
  }

  function end() {
    if (!Q || !Q.s.over || Q.shown) return;
    Q.shown = true;
    X().closePage();
    const o = Q.s.over, mine = Q.my >= 0 && o.winner >= 0 && (Q.team ? (Q.my - o.winner) % 2 === 0 : o.winner === Q.my), seen = online() && Q.my < 0;
    const won = i => o.winner >= 0 && (Q.team ? (i - o.winner) % 2 === 0 : i === o.winner);
    const order = (o.rank || [0, 1, 2, 3].filter(i => Q.s.alive[i])).concat(Q.s.out.slice().reverse());
    $('reviewBtn').hidden = true;
    $('againBtn').textContent = seen ? 'Back to the room' : 'Play again'; $('overHome').hidden = false;
    X().snd.play('end');
    W.CRAch.collect(true);
    if (seen) W.CRAch.give('watch');
    if (Q.my >= 0 && !Q.restored) X().stat(Q.team ? 'team' : 'four', 'four', o.winner < 0 ? 0.5 : mine ? 1 : 0);
    W.CRFx.end({
      title: o.winner < 0 ? 'Draw' : Q.team ? (Q.my < 0 ? `${side(o.winner)} win` : mine ? 'Your team wins!' : 'Your team lost') : mine ? 'You win!' : `${who(o.winner)} wins`,
      why: Q.team ? `${o.reason}. ${o.winner < 0 ? '' : `${who(o.winner)} and ${who(o.winner + 2)} (${side(o.winner)}) win the game.`}` : `${o.reason}. Finishing order: ${order.map((i, k) => `${k + 1}. ${who(i)}`).join(', ')}.`,
      tone: o.winner < 0 ? 'draw' : Q.my < 0 ? 'none' : mine ? 'win' : 'lose',
      kings: (Q.team ? [0, 2, 1, 3].sort((x, y) => won(y) - won(x)) : order).map(i => ({ html: W.CRLook.four(i, 'k'), name: who(i), down: o.winner >= 0 && !won(i) })),
      chips: [{ text: Q.team ? '2v2 teams' : 'Four players' }, { text: `${Q.log.length} turn${Q.log.length === 1 ? '' : 's'}` }],
      rating: Q.ratingTxt || '', ach: W.CRAch.collect(false),
    });
    if (online() && !seen) X().net.gameDone();
  }

  function draw(anim) {
    if (!Q || !Q.seats) return;
    const s = Q.s, map = attackMap(s), L = W.CRLook;
    const targets = new Map();
    if (Q.sel >= 0) for (const m of Q.legal) if (m.f === Q.sel) targets.set(m.t, !!s.b[m.t]);
    let html = '';
    for (let d = 0; d < N * N; d++) {
      const r = Math.floor(d / N), c = d % N;
      if (!on(r, c)) { html += '<div class="void"></div>'; continue; }
      const sq = at(Q.view, r, c), p = s.b[sq], cls = ['sq'];
      if ((Math.floor(sq / N) + sq % N) % 2) cls.push('d');
      if (s.last && (s.last.f === sq || s.last.t === sq)) cls.push('last');
      if (sq === Q.sel) cls.push('sel');
      if (targets.has(sq)) cls.push('tgt', targets.get(sq) ? 'cap' : 'mv');
      let inner = '', label = '';
      if (p) {
        const seat = +p[0], live = s.alive[seat];
        if (live && p[1] === 'k' && underFire(s, map, seat, sq)) cls.push('chk');
        inner = L.four(seat, p[1], !live);
        label = `${live ? SEATS[seat] : 'Grey'} ${NAMES[p[1]]}`;
      }
      html += `<div class="${cls.join(' ')}" data-sq="${sq}" role="gridcell" aria-label="${label || 'empty'}">${inner}</div>`;
    }
    for (let k = 0; k < 4; k++) {
      const i = (Q.view + k) % 4, now = s.turn === i && !s.over;
      const bud = Q.team && Q.my >= 0 && (i - Q.my) % 2 === 0;
      const note = !s.alive[i] ? 'Out' : online() && Q.seats[i].nr && isBot(i) ? 'Bot playing' : i === Q.my ? 'You' : Q.team ? (Q.my < 0 ? (i % 2 ? 'Team 2' : 'Team 1') : (i - Q.my) % 2 === 0 ? 'Partner' : 'Opponent') : '', rt = online() && Q.seats[i].nr && !Q.team ? Q.elos[i] : '';
      html += `<div class="seat s${k} c${i}${now ? ' now' : ''}${s.alive[i] ? '' : ' out'}${bud ? ' bud' : ''}"><b>${X().esc(who(i))}</b><span>${[rt, note].filter(Boolean).join(' · ')}${now && online() ? ` <i id="fourClock"></i>` : ''}</span></div>`;
    }
    $('fourBoard').innerHTML = html;
    if (anim) { slide(anim.f, anim.t); if (anim.rook) slide(anim.rook[0], anim.rook[1]); }
    let line, sub = '';
    if (s.over) line = s.over.winner < 0 ? 'Draw' : Q.team ? `${side(s.over.winner)} win` : `${who(s.over.winner)} wins`;
    else if (Q.my >= 0 && !s.alive[Q.my]) { line = 'You are out'; sub = `${who(s.turn)} to move. Watch the rest or leave.`; }
    else line = Q.mode !== 'local' && s.turn === Q.my ? 'Your move' : `${who(s.turn)} to move`;
    const k = Q.mode === 'local' ? s.turn : Q.my;
    if (!s.over && k >= 0 && s.alive[k] && underFire(s, map, k, s.b.indexOf(k + 'k'))) sub = 'Your king is under attack! If it is captured, you are out.';
    else if (!s.over && Q.team && k >= 0 && s.alive[(k + 2) % 4] && underFire(s, map, (k + 2) % 4, s.b.indexOf((k + 2) % 4 + 'k'))) sub = `Help! ${who((k + 2) % 4)}'s king is under attack.`;
    if (Q.team && k >= 0 && sub.startsWith('Your king')) sub = 'Your king is under attack! If it is captured, your team loses.';
    $('fourTurn').textContent = line; $('fourSub').textContent = sub;
    $('fourLog').innerHTML = Q.lines.slice(-30).map(t => `<div>${X().esc(t)}</div>`).join('') || '<div class="dim">Captures and knockouts show up here.</div>';
    $('fourLog').scrollTop = 1e9;
    $('fourResign').disabled = !!s.over || Q.my < 0 || !s.alive[Q.my];
  }

  function slide(f, t) {
    const a = $('fourBoard').querySelector(`[data-sq="${f}"]`), b = $('fourBoard').querySelector(`[data-sq="${t}"]`), el = b && b.querySelector('.pc');
    if (!el || !a || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
    el.style.transition = 'none'; el.style.zIndex = 8;
    el.style.transform = `translate(${x.left - y.left}px,${x.top - y.top}px)`;
    el.getBoundingClientRect();
    el.style.transition = 'transform .17s cubic-bezier(.3,.7,.4,1)'; el.style.transform = '';
    el.addEventListener('transitionend', () => { el.style.zIndex = ''; }, { once: true });
  }

  /* input */
  let drag = null;
  const sqAt = e => {
    const r = $('fourBoard').getBoundingClientRect(), c = Math.floor((e.clientX - r.left) / r.width * N), y = Math.floor((e.clientY - r.top) / r.height * N);
    return on(y, c) ? at(Q.view, y, c) : -1;
  };
  const can = (f, t) => Q.legal.some(m => m.f === f && m.t === t);
  document.addEventListener('DOMContentLoaded', () => {
    const el = $('fourBoard');
    el.addEventListener('pointerdown', e => {
      if (!myTurn()) return;
      const sq = sqAt(e);
      if (sq < 0) return;
      if (Q.sel >= 0 && can(Q.sel, sq)) { submit([Q.sel, sq]); return; }
      const p = Q.s.b[sq];
      if (p && +p[0] === Q.s.turn) {
        Q.sel = sq; draw();
        const pc = el.querySelector(`[data-sq="${sq}"] .pc`), g = pc.cloneNode(true);
        g.classList.add('drag');
        document.documentElement.style.setProperty('--sqpx', el.clientWidth / N + 'px');
        g.style.left = e.clientX + 'px'; g.style.top = e.clientY + 'px';
        document.body.appendChild(g); pc.style.opacity = '.3';
        drag = { f: sq, g, pc };
        el.setPointerCapture(e.pointerId);
      } else { Q.sel = -1; draw(); }
    });
    el.addEventListener('pointermove', e => { if (drag) { drag.g.style.left = e.clientX + 'px'; drag.g.style.top = e.clientY + 'px'; } });
    const drop = e => {
      if (!drag) return;
      const d = drag; drag = null; d.g.remove(); d.pc.style.opacity = '';
      if (!Q || !e) return;
      const sq = sqAt(e);
      if (sq >= 0 && sq !== d.f && myTurn() && can(d.f, sq)) submit([d.f, sq], true);
    };
    el.addEventListener('pointerup', drop);
    el.addEventListener('pointercancel', () => drop(null));
    $('fourBots').addEventListener('click', () => startLocal('bot'));
    $('fourLocal').addEventListener('click', () => startLocal('local'));
    $('teamBots').addEventListener('click', () => startLocal('bot', true));
    $('teamLocal').addEventListener('click', () => startLocal('local', true));
    $('fourTurnBoard').addEventListener('click', () => { if (Q) { Q.view = (Q.view + 1) % 4; draw(); } });
    $('fourLeave').addEventListener('click', () => { if (online() && Q.my < 0) X().net.stopWatching(); else X().goHome(); });
    $('fourResign').addEventListener('click', () => {
      if (!Q || Q.s.over || Q.my < 0 || !Q.s.alive[Q.my]) return;
      if (online()) X().net.send(22, { s: Q.my }, true); else apply([-1, Q.my]);
    });
  });

  W.CR4 = {
    running, online,
    watching: () => online() && Q.my < 0,
    seated: nr => online() && Q.seats.some(x => x.nr === nr),
    active: () => !!Q,
    state: () => Q,
    refresh() { if (Q) draw(); },
    // a player left for good: from here on a bot has their seat
    left(nr) {
      const i = online() ? Q.seats.findIndex(x => x.nr === nr) : -1;
      if (i >= 0 && Q.s.alive[i] && !(i in Q.gone)) { Q.gone[i] = Q.log.length + 0.5; X().net.save(); track(); }
      draw();
    },
    stop() { if (running()) track(true); Q = null; if (drag) { drag.g.remove(); drag = null; } },
    again() { if (online()) { if (Q.my < 0) X().net.stopWatching(); else X().net.askAgain(); } else startLocal(Q.mode, Q.team); },
    snapshot: () => ({ team: Q.team ? 1 : 0, seats: Q.seats, log: Q.log, gone: Q.gone, elos: Q.elos }),
    restore(d) {
      d = W.CRSafe.four(d);
      const my = d.seats.findIndex(x => x.nr && x.nr === X().net.myNr());
      begin({ mode: 'online', team: !!d.team, my, seats: d.seats, gone: Object.assign({}, d.gone), elos: d.elos || [] });
      for (const e of d.log) if (!apply(e, true)) break;
      if (my < 0 && Q.s.over) { Q = null; return false; } // finished already, nothing to watch
      track();
      draw();
      if (my < 0) hi();
      else if (Q.s.over) { Q.restored = true; end(); } else X().toast(`Reconnected. You are ${SEATS[my]}.`);
      return true;
    },
    onEvent(code, d, from) {
      if (code === 20) {
        const seats = W.CRSafe.seats(d.seats).map((x, i) => ({ nr: x.nr, name: String(x.nr ? x.name : 'Bot ' + SEATS[i]).slice(0, 16) }));
        const my = seats.findIndex(x => x.nr && x.nr === X().net.myNr());
        if (seats.length !== 4) return;
        if (my >= 0 && !d.team) X().rate4.start();
        begin({ mode: 'online', team: !!d.team, my, seats, elos: seats.map(x => (x.nr ? X().net.rating4(x.nr) : 0)) });
        X().net.save();
        X().snd.play('start'); hi();
        return;
      }
      if (!running()) return;
      if (code === 21) {
        if (d.p > Q.s.ply) { X().net.resync(); return; }
        if (d.p < Q.s.ply) return;
        const nr = Q.seats[Q.s.turn].nr, mine = from === X().net.myNr() && Q.dropped === d.p;
        // only the player to move, or whoever runs the bots, may move this seat
        if (from !== nr && !Q.seats.some(x => x.nr === from)) return;
        if (!apply([d.f, d.t], false, mine)) { Q.busy = false; draw(); }
      } else if (code === 22) {
        if (Q.seats[d.s] && Q.seats[d.s].nr === from) apply([-1, d.s]);
      }
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
