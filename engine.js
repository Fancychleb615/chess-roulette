// Chess Roulette rules engine. Board: 64 squares, index = row*8 + file, row 0 = rank 8.
// Pieces are 2-char strings: color + type, e.g. "wk", "bp". Extra types: f = ferz, a = alfil (ancient chess).
(function (G) {
  'use strict';

  const EVENTS = [
    { id: 'classic', name: 'Plain Vanilla', short: 'Normal chess', desc: 'No twist. Just a regular game of chess. Enjoy the calm while it lasts.' },
    { id: 'onecheck', name: 'Glass Crown', short: 'First check wins', desc: 'Kings are fragile. The first player to give check wins on the spot, as if it were checkmate.' },
    { id: 'shatranj', name: 'Time Machine: 1000 AD', short: 'Ancient chess', desc: 'Shatranj, the chess of 1000 years ago. Queens are ferzes (1 step diagonally), bishops are alfils (jump exactly 2 diagonally), pawns only step once and promote to ferz, no castling. Stalemate or leaving the enemy with a bare king wins.' },
    { id: 'kaboom', name: 'Kaboom', short: 'Captures blow up pieces', desc: 'Every time a piece is captured, one random piece from EACH team explodes. Kings are blast-proof.' },
    { id: 'atomic', name: 'Nuclear Captures', short: 'Captures explode', desc: 'A capture blows up the capturing piece and every non-pawn piece next to the square. Blow up the enemy king to win. Kings cannot capture.' },
    { id: 'threecheck', name: 'Three Strikes', short: 'Third check wins', desc: 'Check the enemy king three times and you win. Checkmate still works too.' },
    { id: 'koth', name: 'King of the Hill', short: 'Reach the centre', desc: 'Walk your king onto one of the four centre squares (d4, e4, d5, e5) to win instantly.' },
    { id: 'double', name: 'Double Trouble', short: 'Two moves per turn', desc: 'Every turn you move twice (White\'s first turn is a single move). Giving check ends your turn early.' },
    { id: 'shuffle', name: 'Shuffle Start', short: 'Random back rank', desc: 'The back-rank pieces start in a random order, mirrored for both sides. Bishops on opposite colours, king between the rooks. No castling.' },
    { id: 'fog', name: 'Fog of War', short: 'Hidden enemies', desc: 'You only see squares your pieces can reach. There is no check: capture the enemy king to win.' },
    { id: 'anti', name: 'Giveaway', short: 'Lose all to win', desc: 'Captures are forced. The king is just a regular piece. Lose all your pieces (or get stuck with no moves) to win.' },
    { id: 'mighty', name: 'Mighty Kings', short: 'Kings jump like knights', desc: 'Kings can also leap like knights. Great for escaping, deadly in the endgame.' },
    { id: 'mystery', name: 'Mystery Promotion', short: 'Random promotions', desc: 'Pawns promote on the 6th rank instead of the 8th, but to a random piece. Could be a queen. Could be a knight.' },
    { id: 'turbo', name: 'Turbo Pawns', short: 'Pawns sprint', desc: 'Pawns may move two squares forward from anywhere on the board, not just their start square.' },
    { id: 'duck', name: 'Duck Chess', short: 'Place the duck', desc: 'After every move you must put the duck on an empty square (a different one each time). Nothing can pass through, land on or capture the duck. There is no check: capture the enemy king to win. If you have no moves left, you win.' },
    { id: 'relay', name: 'Knight Relay', short: 'Knights lend their jump', desc: 'Any piece guarded by one of your own knights can also jump like a knight. Pawns and kings do not get the jump.' },
    { id: 'shrink', name: 'Shrinking Board', short: 'The edges collapse', desc: 'Every 8 moves the outside of the board collapses: ranks 1 and 8 first, then files a and h, then ranks 2 and 7, and so on. Pieces standing there are destroyed, and a king that falls loses the game. Cracked squares warn you 3 moves ahead.' },
    { id: 'vampire', name: 'Vampire Pieces', short: 'Steal powers', desc: 'A piece that captures also gains the moves of the piece it took, until its next capture. A pawn that takes a rook can move like a rook too.' },
    { id: 'blind', name: 'Blindfold Back Rank', short: 'Hidden home rows', desc: 'You can only see enemy pieces in the middle of the board (ranks 3 to 6). Anything on ranks 1, 2, 7 and 8 is hidden. Normal chess rules otherwise.' },
    { id: 'portal', name: 'Portals', short: 'Two linked squares', desc: 'Two squares on the board are portals. A piece that lands on one comes out of the other. If a piece is standing on the other portal, the way is blocked and you stay where you landed. Pieces sliding over a portal are not affected.' },
    { id: 'zombie', name: 'Zombie Chess', short: 'The dead switch sides', desc: 'A captured piece leaves a grave. Three moves later it rises there and fights for the player who captured it. If something is standing on the grave, it waits until the square is free.' },
    { id: 'gravity', name: 'Gravity', short: 'Pawns slide forward', desc: 'On every 4th move, all your pawns slide one more square forward if the square ahead is empty. A pawn that slides to the last rank becomes a queen. A pawn shielding its own king holds on.' },
    { id: 'swap', name: 'Body Swap', short: 'Trade armies', desc: 'Every 10 moves, the players trade armies: your opponent\'s position becomes yours, and yours becomes theirs. You keep your colour and your side of the screen. Whoever moved last before the swap also moves first after it.' },
  ];
  EVENTS.push({ id: 'army', name: 'Army Builder', short: 'Buy your own army', desc: 'You both get 39 points to buy any army you like: queens cost 9, rooks 5, bishops and knights 3, pawns 1. Your king and the pawn in front of him stay put. Armies are secret until both of you are ready. No castling.' });
  EVENTS.push({ id: 'dspin', name: 'Double Spin', short: 'Two twists at once', desc: 'The wheel spins twice more and both twists apply at the same time. The twists come from the events you have switched on.' });
  const EV = Object.fromEntries(EVENTS.map(e => [e.id, e]));

  // Double Spin: "a+b" is an event of its own that follows the rules of both. Pairs that contradict each other are left out.
  const ONLY = {
    duck: ['portal', 'zombie', 'gravity', 'kaboom', 'turbo', 'mighty', 'relay', 'vampire', 'shuffle', 'koth'],
    anti: ['kaboom', 'shuffle', 'turbo', 'relay', 'vampire', 'mighty'],
  };
  const CLASH = {
    fog: ['onecheck', 'threecheck', 'atomic', 'blind'], onecheck: ['threecheck'], shatranj: ['shuffle', 'mystery', 'turbo'],
    army: ['shuffle', 'shatranj', 'anti', 'onecheck', 'atomic'], shrink: ['atomic'], mystery: ['zombie', 'vampire'], swap: ['double'],
  };
  const fits = (a, b) => (!ONLY[a] || ONLY[a].includes(b)) && (!ONLY[b] || ONLY[b].includes(a)) && !(CLASH[a] || []).includes(b) && !(CLASH[b] || []).includes(a);
  const PART = {}, PAIRS = [];
  {
    const one = EVENTS.filter(e => e.id !== 'classic' && e.id !== 'dspin');
    one.forEach((a, i) => one.slice(i + 1).forEach(b => {
      if (!fits(a.id, b.id)) return;
      const id = a.id + '+' + b.id;
      PAIRS.push([a.id, b.id]); PART[id] = { [a.id]: true, [b.id]: true };
      EV[id] = { id, name: a.name + ' + ' + b.name, short: 'Double Spin', desc: a.name + ': ' + a.desc + ' ' + b.name + ': ' + b.desc, parts: [a, b] };
    }));
  }
  const is = (ev, id) => ev === id || !!(PART[ev] && PART[ev][id]);

  // What the wheel shows: Double Spin gets a second slot when there are plenty of others.
  function slots(deck) {
    const i = deck.indexOf('dspin');
    if (i < 0 || deck.length < 8) return deck;
    const out = deck.slice();
    out.splice((i + (deck.length >> 1)) % deck.length, 0, 'dspin');
    return out;
  }
  function pickEvent(deck, seed) {
    const R = rng(seed), w = slots(deck), ev = w[Math.floor(R() * w.length)] || 'classic';
    if (ev !== 'dspin') return ev;
    let pool = PAIRS.filter(p => deck.includes(p[0]) && deck.includes(p[1]));
    if (!pool.length) pool = PAIRS.filter(p => deck.includes(p[0]) || deck.includes(p[1]));
    if (!pool.length) pool = PAIRS;
    return pool[Math.floor(R() * pool.length)].join('+');
  }

  const N = [-17, -15, -10, -6, 6, 10, 15, 17];
  const KD = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const FILES = 'abcdefgh';

  const rowOf = s => s >> 3, colOf = s => s & 7;
  const on = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const sqName = s => FILES[colOf(s)] + (8 - rowOf(s));
  const opp = c => (c === 'w' ? 'b' : 'w');

  // Shrinking Board: stage k (every 16 plies) removes ranks 1+8, files a+h, ranks 2+7, files b+g, ...
  const SHRINK_EVERY = 16, SHRINK_WARN = 6;
  const GONE = [];
  for (let st = 0; st <= 6; st++) {
    const g = Array(64).fill(false);
    for (let k = 0; k < st; k++) {
      const d = k >> 1;
      for (let i = 0; i < 64; i++) {
        const r = i >> 3, f = i & 7;
        if (k % 2 === 0 ? (r === d || r === 7 - d) : (f === d || f === 7 - d)) g[i] = true;
      }
    }
    GONE.push(g);
  }
  const shrinkStage = ply => Math.min(6, Math.floor(ply / SHRINK_EVERY));
  const goneMap = s => (is(s.ev, 'shrink') ? GONE[shrinkStage(s.ply)] : null);
  function shrinkInfo(s) {
    if (!is(s.ev, 'shrink')) return null;
    const st = shrinkStage(s.ply);
    const left = st >= 6 ? Infinity : SHRINK_EVERY - (s.ply % SHRINK_EVERY);
    const next = st < 6 ? GONE[st + 1].map((g, i) => g && !GONE[st][i]) : null;
    return { gone: GONE[st], warn: left <= SHRINK_WARN ? next : null, next, left };
  }

  // Deterministic RNG so both online players get the same chaos.
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Portals: one linked pair per game, opposite each other so it is fair for both sides.
  function portalPair(seed) {
    const R = rng(seed ^ 0x9047a1);
    const a = (2 + Math.floor(R() * 2)) * 8 + [0, 1, 2, 5, 6, 7][Math.floor(R() * 6)];
    return [a, 63 - a];
  }

  const RISE = 6, GRAV = 4, SWAP = 20; // Zombie: plies until a grave opens. Gravity: every 4th move. Body Swap: every 20 plies.

  // How many of its owner's moves until a grave opens (1 = on their next move).
  function graveIn(s, g) {
    let t = s.turn, sub = s.sub, n = 0;
    for (let p = s.ply; n < 20; p++) {
      if (t === g.p[0]) { n++; if (p >= g.at) return n; }
      if (is(s.ev, 'double') && sub === 0 && p > 0) sub = 1; else { sub = 0; t = opp(t); }
    }
    return n;
  }
  // Moves until the next pawn slide or army swap (1 = this move).
  function countdown(s, id) {
    if (id === 'gravity' && is(s.ev, id)) return GRAV - (s.ply >> 1) % GRAV;
    if (id === 'swap' && is(s.ev, id)) return Math.ceil((SWAP - s.ply % SWAP) / 2);
    return 0;
  }

  // Body Swap: mirror the board and recolour it, so each player takes over the other army.
  function swapArmies(n) {
    const b = Array(64).fill(null);
    for (let i = 0; i < 64; i++) if (n.b[i]) b[i ^ 56] = opp(n.b[i][0]) + n.b[i][1];
    n.b = b;
    if (n.v) n.v = n.v.map((x, i) => n.v[i ^ 56]);
    if (n.z) n.z = n.z.map(g => ({ q: g.q ^ 56, p: opp(g.p[0]) + g.p[1], at: g.at }));
    n.checks = { w: n.checks.b, b: n.checks.w };
    n.castle = ['K', 'Q', 'k', 'q'].filter(x => n.castle.includes(x === x.toUpperCase() ? x.toLowerCase() : x.toUpperCase())).join('');
    if (n.ep >= 0) n.ep ^= 56;
    n.last = { from: n.last.from ^ 56, to: n.last.to ^ 56 };
    n.turn = opp(n.turn);
    n.swapped = true;
    n.raw = { warp: n.warp, rose: n.rose }; // for the notation
    const flip = l => l && l.map(x => (Array.isArray(x) ? x.map(y => y ^ 56) : x ^ 56));
    n.warp = flip(n.warp); n.rose = flip(n.rose); n.slid = flip(n.slid); n.fx = flip(n.fx);
  }

  // Gravity: slide all pawns of colour c one square, front ones first.
  function slidePawns(n, c, m, rnd) {
    const G0 = goneMap(Object.assign({}, n, { ply: n.ply - 1 })), b = n.b, v = n.v, dr = c === 'w' ? -8 : 8, k = findKing(n, c), o = opp(c);
    n.slid = [];
    for (let i = 8; i < 56; i++) {
      const sq = c === 'w' ? i : 63 - i, to = sq + dr;
      if (b[sq] !== c + 'p' || b[to] || (G0 && G0[to])) continue;
      // a pawn on a line with its king must not open that line
      const dR = Math.abs(rowOf(sq) - rowOf(k)), dF = Math.abs(colOf(sq) - colOf(k));
      const guard = k >= 0 && (dR === 0 || dR === dF) && !attacked(n, k, o);
      b[sq] = null; b[to] = c + (rowOf(to) === promoRow(c, n.ev) ? (is(n.ev, 'mystery') ? rnd() : is(n.ev, 'shatranj') ? 'f' : 'q') : 'p');
      if (v) { v[to] = v[sq]; v[sq] = null; }
      if (guard && attacked(n, k, o)) { b[to] = null; b[sq] = c + 'p'; if (v) { v[sq] = v[to]; v[to] = null; } continue; }
      n.slid.push([sq, to]);
      if (sq === m.to) { n.ep = -1; n.last.to = to; }
    }
    if (n.slid.length) n.half = 0;
  }

  function shuffleRank(R) {
    // Chess960-style: bishops on opposite colours, king between rooks.
    const rank = Array(8).fill(null);
    const pick = arr => arr[Math.floor(R() * arr.length)];
    rank[pick([0, 2, 4, 6])] = 'b';
    rank[pick([1, 3, 5, 7])] = 'b';
    let free = () => rank.map((v, i) => (v ? -1 : i)).filter(i => i >= 0);
    rank[pick(free())] = 'q';
    rank[pick(free())] = 'n';
    rank[pick(free())] = 'n';
    const f = free();
    rank[f[0]] = 'r'; rank[f[1]] = 'k'; rank[f[2]] = 'r';
    return rank;
  }

  // Army Builder. An army is 16 letters: your back row from file a to h, then the row in front of it. "." is an empty
  // square. The king stays on e, and the pawn in front of him keeps him safe from an attack on the very first move.
  const COST = { p: 1, n: 3, b: 3, r: 5, q: 9 }, ARMY_MAX = 39, KING_AT = 4, GUARD_AT = 12;
  const CLASSIC = 'rnbqkbnrpppppppp';
  const armyCost = a => [...a].reduce((n, t) => n + (COST[t] || 0), 0);
  const armyOk = a => typeof a === 'string' && /^[nbrq.]{4}k[nbrq.]{3}[pnbrq.]{4}p[pnbrq.]{3}$/.test(a) && armyCost(a) <= ARMY_MAX;
  const ARMIES = [
    ['Classic', CLASSIC],
    ['Queens', '.nqqkq..pppppppp'],
    ['Towers', 'rrr.krrrpppppppp'],
    ['Knights', 'nnnnknnnnnpnpnpn'],
    ['Bishops', 'bbbbkbbbbbpbpbpb'],
  ];
  // A random army that still makes some sense: a few pawns around the king first, then whatever the dice say.
  function randomArmy(R) {
    const a = [...'....k.......p...'], pickOf = l => l[Math.floor(R() * l.length)];
    for (const i of [11, 13]) a[i] = 'p';
    for (const i of [10, 14, 9, 15, 8]) if (R() < 0.6) a[i] = 'p';
    for (let n = 0; n < 60; n++) {
      const left = ARMY_MAX - armyCost(a.join('')), free = a.map((t, i) => (t === '.' ? i : -1)).filter(i => i >= 0), can = ['q', 'r', 'r', 'b', 'b', 'n', 'n'].filter(t => COST[t] <= left);
      if (!left || !free.length) break;
      const back = free.filter(i => i < 8);
      if (can.length) a[pickOf(back.length ? back : free)] = pickOf(can);
      else { const f = free.filter(i => i > 7); if (!f.length) break; a[pickOf(f)] = 'p'; }
    }
    return a.join('');
  }

  function newGame(evId, seed, army) {
    const ev = evId || 'classic';
    let back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
    if (is(ev, 'shatranj')) back = ['r', 'n', 'a', 'f', 'k', 'a', 'n', 'r'];
    if (is(ev, 'shuffle')) back = shuffleRank(rng(seed ^ 0x5eed));
    const b = Array(64).fill(null);
    for (let c = 0; c < 8; c++) {
      b[c] = 'b' + back[c];
      b[8 + c] = 'bp';
      b[48 + c] = 'wp';
      b[56 + c] = 'w' + back[c];
    }
    // "army" holds both armies, or only the ones that are known so far
    if (is(ev, 'army') && army) for (let i = 0; i < 16; i++) for (const c of ['w', 'b']) {
      const t = (army[c] || '................')[i];
      b[c === 'w' ? (i < 8 ? 56 + i : 40 + i) : i] = t === '.' ? null : c + t;
    }
    const castle = is(ev, 'shatranj') || is(ev, 'shuffle') || is(ev, 'army') ? '' : 'KQkq';
    return {
      b, turn: 'w', castle, ep: -1, half: 0, ply: 0, sub: 0, ev, seed: seed >>> 0,
      checks: { w: 0, b: 0 }, over: null, last: null, fx: [], v: is(ev, 'vampire') ? Array(64).fill(null) : null,
      pt: is(ev, 'portal') ? portalPair(seed >>> 0) : null, z: is(ev, 'zombie') ? [] : null,
    };
  }

  const royal = s => !is(s.ev, 'fog') && !is(s.ev, 'anti') && !is(s.ev, 'duck');
  const findKing = (s, c) => s.b.indexOf(c + 'k');

  // Squares a piece of type t and colour c on sq attacks (captures only, no castling).
  function attacksOf(s, sq, c, t, out) {
    const r = rowOf(sq), f = colOf(sq), G0 = goneMap(s);
    const slide = dirs => { for (const [dr, df] of dirs) { let rr = r + dr, ff = f + df; while (on(rr, ff)) { const q = rr * 8 + ff; if (G0 && G0[q]) break; out.push(q); if (s.b[q]) break; rr += dr; ff += df; } } };
    const step = dirs => { for (const [dr, df] of dirs) { const rr = r + dr, ff = f + df; if (on(rr, ff) && !(G0 && G0[rr * 8 + ff])) out.push(rr * 8 + ff); } };
    if (t === 'p') { const dr = c === 'w' ? -1 : 1; step([[dr, -1], [dr, 1]]); }
    else if (t === 'n') step(KN);
    else if (t === 'b') slide(DIAG);
    else if (t === 'r') slide(ORTH);
    else if (t === 'q') { slide(DIAG); slide(ORTH); }
    else if (t === 'k') { step(KD); if (is(s.ev, 'mighty')) step(KN); }
    else if (t === 'f') step(DIAG);
    else if (t === 'a') step(DIAG.map(([a, b]) => [a * 2, b * 2]));
    return out;
  }

  function knightGuard(s, sq, c) {
    const r = rowOf(sq), f = colOf(sq);
    for (const [dr, df] of KN) if (on(r + dr, f + df) && s.b[(r + dr) * 8 + f + df] === c + 'n') return true;
    return false;
  }
  const relayJump = (s, sq, t, c) => is(s.ev, 'relay') && t !== 'k' && t !== 'p' && t !== 'n' && knightGuard(s, sq, c);

  // Every square the piece on sq attacks, including borrowed powers.
  function attacksFrom(s, sq, out) {
    const p = s.b[sq]; if (!p || p[0] === 'x') return out;
    const c = p[0], t = p[1];
    attacksOf(s, sq, c, t, out);
    const g = s.v && s.v[sq];
    if (g && g !== t) attacksOf(s, sq, c, g, out);
    if (relayJump(s, sq, t, c)) attacksOf(s, sq, c, 'n', out);
    return out;
  }

  function attacked(s, sq, by) {
    const tmp = [];
    for (let i = 0; i < 64; i++) {
      const p = s.b[i];
      if (!p || p[0] !== by) continue;
      tmp.length = 0;
      attacksFrom(s, i, tmp);
      if (tmp.includes(sq)) return true;
    }
    return false;
  }

  function inCheck(s, c) {
    const k = findKing(s, c);
    return k >= 0 && attacked(s, k, opp(c));
  }

  function promoRow(c, ev) {
    if (is(ev, 'mystery')) return c === 'w' ? 2 : 5; // 6th rank
    return c === 'w' ? 0 : 7;
  }

  function promoOptions(ev) {
    if (is(ev, 'shatranj')) return ['f'];
    if (is(ev, 'mystery')) return ['?'];
    if (is(ev, 'anti')) return ['q', 'r', 'b', 'n', 'k'];
    return ['q', 'r', 'b', 'n'];
  }

  function pseudo(s, c) {
    const moves = [], b = s.b, ev = s.ev;
    const add = (from, to, extra) => {
      const p = b[from];
      const m = { from, to, cap: !!b[to] || (extra && extra.ep) };
      if (extra) Object.assign(m, extra);
      if (p[1] === 'p' && rowOf(to) === promoRow(c, ev) && !(extra && extra.castle)) {
        for (const pr of promoOptions(ev)) moves.push(Object.assign({}, m, { promo: pr }));
      } else moves.push(m);
    };
    const G0 = goneMap(s);
    const free = q => !b[q] && !(G0 && G0[q]);
    const enemy = q => b[q] && b[q][0] !== c && b[q][0] !== 'x';
    for (let sq = 0; sq < 64; sq++) {
      const p = b[sq];
      if (!p || p[0] !== c) continue;
      const t = p[1], r = rowOf(sq), f = colOf(sq), dr = c === 'w' ? -1 : 1;
      const seen = new Set();
      const tryAdd = (to, extra) => { if (seen.has(to)) return; seen.add(to); add(sq, to, extra); };
      const pawnSteps = real => {
        const one = sq + dr * 8;
        if (on(r + dr, f) && free(one)) {
          tryAdd(one);
          const startRow = c === 'w' ? 6 : 1;
          const canDouble = real && (is(ev, 'turbo') || (r === startRow && !is(ev, 'shatranj')));
          const two = one + dr * 8;
          if (canDouble && on(r + 2 * dr, f) && free(two) && rowOf(one) !== promoRow(c, ev)) tryAdd(two, { dbl: true });
        }
        for (const df of [-1, 1]) {
          if (!on(r + dr, f + df)) continue;
          const to = (r + dr) * 8 + f + df;
          if (enemy(to)) tryAdd(to);
          else if (real && to === s.ep && free(to)) tryAdd(to, { ep: true });
        }
      };
      const g = s.v && s.v[sq];
      if (t === 'p') pawnSteps(true);
      else {
        const own = attacksOf(s, sq, c, t, []);
        if (relayJump(s, sq, t, c)) attacksOf(s, sq, c, 'n', own);
        for (const to of own) if (!b[to] || enemy(to)) tryAdd(to);
      }
      if (g && g !== t) {
        if (g === 'p') pawnSteps(false);
        else for (const to of attacksOf(s, sq, c, g, [])) if (!b[to] || enemy(to)) tryAdd(to);
      }
      if (t === 'p') continue;
      if (t === 'k' && s.castle) {
        const home = c === 'w' ? 60 : 4;
        if (sq !== home) continue;
        const rights = c === 'w' ? ['K', 'Q'] : ['k', 'q'];
        const rk = royal(s);
        for (const right of rights) {
          if (!s.castle.includes(right)) continue;
          const kside = right.toLowerCase() === 'k';
          const rookSq = kside ? home + 3 : home - 4;
          if (b[rookSq] !== c + 'r') continue;
          const between = kside ? [home + 1, home + 2] : [home - 1, home - 2, home - 3];
          if (between.some(x => b[x])) continue;
          if (rk) {
            const pass = kside ? [home, home + 1, home + 2] : [home, home - 1, home - 2];
            if (pass.some(x => attacked(s, x, opp(c)))) continue;
          }
          moves.push({ from: sq, to: kside ? home + 2 : home - 2, castle: kside ? 'k' : 'q', cap: false });
        }
      }
    }
    return moves;
  }

  // Apply a move without legality checks; returns new state (no result computed).
  function applyRaw(s, m) {
    const n = {
      b: s.b.slice(), turn: s.turn, castle: s.castle, ep: -1, half: s.half + 1, ply: s.ply + 1, sub: s.sub,
      ev: s.ev, seed: s.seed, checks: { w: s.checks.w, b: s.checks.b }, over: null, last: { from: m.from, to: m.to }, fx: [],
      v: s.v ? s.v.slice() : null, pt: s.pt || null, z: s.z ? s.z.slice() : null,
    };
    const b = n.b, v = n.v, p = b[m.from], c = p[0], t = p[1];
    let captured = b[m.to];
    if (m.ep) { const capSq = m.to + (c === 'w' ? 8 : -8); captured = b[capSq]; b[capSq] = null; if (v) v[capSq] = null; }
    b[m.to] = p; b[m.from] = null;
    if (v) { const had = v[m.from]; v[m.from] = null; v[m.to] = captured ? (captured[1] === t ? null : captured[1]) : had; }
    if (m.castle) {
      const home = c === 'w' ? 60 : 4;
      const [rf, rt] = m.castle === 'k' ? [home + 3, home + 1] : [home - 4, home - 1];
      b[rt] = b[rf]; b[rf] = null;
      if (v) { v[rt] = v[rf]; v[rf] = null; }
    }
    const RP = rng(s.seed + s.ply * 7919 + 13), rnd = () => ['q', 'r', 'b', 'n'][Math.floor(RP() * 4)];
    let promoted = null;
    if (m.promo) {
      let pr = m.promo;
      if (pr === '?') pr = rnd();
      b[m.to] = c + pr; promoted = pr;
    }
    if (t === 'p' || captured) n.half = 0;
    if (m.dbl) n.ep = (m.from + m.to) >> 1;
    // castling rights
    if (n.castle) {
      let cr = n.castle;
      const strip = ch => { cr = cr.replace(ch, ''); };
      if (t === 'k') { if (c === 'w') { strip('K'); strip('Q'); } else { strip('k'); strip('q'); } }
      for (const sq of [m.from, m.to]) {
        if (sq === 63) strip('K'); if (sq === 56) strip('Q'); if (sq === 7) strip('k'); if (sq === 0) strip('q');
      }
      n.castle = cr;
    }
    // Portals: come out of the other one, unless it is occupied or the piece started there
    if (n.pt && n.pt.includes(m.to)) {
      const out = n.pt[0] === m.to ? n.pt[1] : n.pt[0];
      if (!b[out] && out !== m.from) {
        b[out] = b[m.to]; b[m.to] = null;
        if (v) { v[out] = v[m.to]; v[m.to] = null; }
        if (b[out] === c + 'p' && rowOf(out) === promoRow(c, s.ev)) { promoted = rnd(); b[out] = c + promoted; }
        n.warp = [m.to, out]; n.last.to = out; n.ep = -1;
      }
    }
    // Zombie Chess: dig a grave, then open the mover's graves that are due
    if (n.z) {
      if (captured && captured[1] !== 'k') n.z.push({ q: m.ep ? m.to + (c === 'w' ? 8 : -8) : m.to, p: c + captured[1], at: s.ply + RISE });
      n.rose = [];
      n.z = n.z.filter(g => {
        if (g.p[0] !== c || s.ply < g.at || b[g.q]) return true;
        b[g.q] = g.p; if (v) v[g.q] = null;
        n.rose.push(g.q); n.half = 0;
        return false;
      });
    }
    if (is(s.ev, 'gravity') && (s.ply >> 1) % GRAV === GRAV - 1) slidePawns(n, c, m, rnd);
    // event effects on capture; with zombies about, whatever explodes will rise for the other side
    const kill = q => {
      if (n.z && b[q][1] !== 'k' && b[q][0] !== 'x') n.z.push({ q, p: opp(b[q][0]) + b[q][1], at: s.ply + RISE });
      b[q] = null; if (v) v[q] = null; n.fx.push(q);
    };
    if (captured) {
      if (is(s.ev, 'atomic')) {
        const hit = n.warp ? n.warp[1] : n.last.to, r = rowOf(hit), f = colOf(hit); // it goes off where the piece ended up
        if (b[hit]) kill(hit);
        for (const [dr, df] of KD) {
          if (!on(r + dr, f + df)) continue;
          const q = (r + dr) * 8 + f + df;
          if (b[q] && b[q][1] !== 'p') kill(q);
        }
      }
      if (is(s.ev, 'kaboom')) {
        const R = rng(s.seed + s.ply * 104729 + 7);
        for (const col of ['w', 'b']) {
          const list = [];
          for (let i = 0; i < 64; i++) if (b[i] && b[i][0] === col && b[i][1] !== 'k') list.push(i);
          if (list.length) { kill(list[Math.floor(R() * list.length)]); }
        }
      }
    }
    // Shrinking Board: the next ring collapses
    if (is(s.ev, 'shrink')) {
      const a = shrinkStage(s.ply), z = shrinkStage(n.ply);
      if (z > a) {
        for (let i = 0; i < 64; i++) {
          if (!GONE[z][i] || GONE[a][i]) continue;
          if (b[i]) { b[i] = null; n.fx.push(i); }
          if (v) v[i] = null;
        }
        if (n.z) n.z = n.z.filter(g => !GONE[z][g.q]);
        n.collapsed = true;
        if (n.ep >= 0 && GONE[z][n.ep]) n.ep = -1;
      }
    }
    // Duck Chess: move the duck (without a duck square, it stays put; the bot's search uses that)
    if (m.duck != null && m.duck >= 0) {
      const old = b.indexOf('xd');
      if (old >= 0) b[old] = null;
      b[m.duck] = 'xd';
      n.duck = m.duck;
    }
    n.captured = captured || null;
    n.promoted = promoted;
    return n;
  }

  // Empty squares the duck may go to after move state n (not where it already sits).
  function duckSquares(n) {
    const out = [];
    for (let i = 0; i < 64; i++) if (!n.b[i]) out.push(i);
    return out;
  }

  function endTurn(s, n, m) {
    // decides whose turn it is next (double move logic) and counts checks
    const c = s.turn, o = opp(c);
    const givesCheck = royal(n) && findKing(n, o) >= 0 && inCheck(n, o);
    if (givesCheck) n.checks[c]++;
    n.gaveCheck = givesCheck;
    if (is(s.ev, 'double')) {
      if (s.sub === 0 && s.ply > 0 && !givesCheck) { n.sub = 1; n.turn = c; }
      else { n.sub = 0; n.turn = o; }
    } else n.turn = o;
    if (n.turn !== c && n.ep >= 0 && is(s.ev, 'double') && n.sub === 0) { /* ep stays valid for opponent */ }
    if (n.turn === c) n.ep = -1; // no en passant on your own second move
    if (is(s.ev, 'swap') && n.ply % SWAP === 0 && !judge(n, c)) swapArmies(n);
    return n;
  }

  function legalMoves(s) {
    if (s.over) return [];
    const c = s.turn, o = opp(c);
    let moves = pseudo(s, c);
    if (is(s.ev, 'atomic')) moves = moves.filter(m => !(s.b[m.from][1] === 'k' && m.cap));
    if (royal(s)) {
      moves = moves.filter(m => {
        const n = applyRaw(s, m);
        const myK = findKing(n, c);
        if (myK < 0) return is(s.ev, 'shrink') && n.collapsed; // can't blow up own king; may let it fall
        if (is(s.ev, 'atomic') && findKing(n, o) < 0) return true; // blowing up their king wins
        return !attacked(n, myK, o);
      });
    }
    if (is(s.ev, 'anti')) {
      const caps = moves.filter(m => m.cap);
      if (caps.length) moves = caps;
    }
    return moves;
  }

  function material(s, c) {
    let n = 0; for (const p of s.b) if (p && p[0] === c) n++; return n;
  }

  // After a move by `mover`, decide if the game is over. `pre` = legal moves of n if already known.
  function judge(n, mover, pre) {
    const other = opp(mover), ev = n.ev;
    const win = (w, why) => ({ winner: w, reason: why });
    const kM = findKing(n, mover), kO = findKing(n, other);
    if (!is(ev, 'anti')) {
      const fell = is(ev, 'shrink') && n.collapsed;
      if (kO < 0 && kM < 0) return { winner: null, reason: 'Both kings fell into the void' };
      if (kO < 0) return win(mover, fell ? 'The king fell into the void' : is(ev, 'atomic') ? 'King blown up' : 'King captured');
      if (kM < 0) return win(other, fell ? 'The king fell into the void' : 'King lost');
    }
    if (is(ev, 'anti')) {
      for (const col of [n.turn, opp(n.turn)]) if (material(n, col) === 0) return win(col, 'Lost every piece');
      if (!(pre || legalMoves(n)).length) return win(n.turn, 'No moves left');
      if (n.half >= 100) return { winner: null, reason: '50-move rule' };
      return null;
    }
    if (is(ev, 'onecheck') && n.checks[mover] >= 1) return win(mover, 'Check! The glass crown shattered');
    if (is(ev, 'threecheck') && n.checks[mover] >= 3) return win(mover, 'Third check');
    if (is(ev, 'koth') && [27, 28, 35, 36].includes(kM)) return win(mover, 'King reached the hill');
    if (is(ev, 'shatranj') && material(n, other) === 1 && material(n, mover) > 1) return win(mover, 'Bare king');
    const moves = pre || legalMoves(n);
    if (!moves.length) {
      if (royal(n) && inCheck(n, n.turn)) return win(opp(n.turn), 'Checkmate');
      if (is(ev, 'shatranj')) return win(opp(n.turn), 'Stalemate (wins in ancient chess)');
      if (is(ev, 'fog')) return win(opp(n.turn), 'No moves left');
      if (is(ev, 'duck')) return win(n.turn, 'No moves left (that wins in Duck Chess)');
      return { winner: null, reason: 'Stalemate' };
    }
    if (n.half >= 100) return { winner: null, reason: '50-move rule' };
    if (n.z && n.z.length) return null; // the dead may still rise
    const left = n.b.filter(p => p && p[0] !== 'x');
    if (left.length === 2 && left.every(p => p[1] === 'k')) return { winner: null, reason: 'Only kings left' };
    if (left.length === 3 && left.some(p => p[1] === 'n' || p[1] === 'b')) return { winner: null, reason: 'Not enough material' };
    return null;
  }

  function sanOf(s, m, n) {
    const p = s.b[m.from], t = p[1], { warp, rose } = n.raw || n;
    if (m.castle) return (m.castle === 'k' ? 'O-O' : 'O-O-O') + (n.gaveCheck ? '+' : '');
    let str = '';
    if (t === 'p') { if (m.cap) str = FILES[colOf(m.from)]; }
    else {
      str = t.toUpperCase();
      const twins = pseudo(s, s.turn).filter(x => x.to === m.to && x.from !== m.from && s.b[x.from] === p);
      if (twins.length) {
        if (twins.every(x => colOf(x.from) !== colOf(m.from))) str += FILES[colOf(m.from)];
        else if (twins.every(x => rowOf(x.from) !== rowOf(m.from))) str += 8 - rowOf(m.from);
        else str += sqName(m.from);
      }
    }
    if (m.cap) str += 'x';
    str += sqName(m.to);
    if (n.promoted) str += '=' + n.promoted.toUpperCase();
    if (warp) str += '→' + sqName(warp[1]);
    if (n.slid && n.slid.length) str += '↑';
    if (n.fx.length) str += '*';
    if (n.over && n.over.winner && n.over.reason === 'Checkmate') str += '#';
    else if (n.gaveCheck) str += '+';
    if (m.duck != null && m.duck >= 0) str += '@' + sqName(m.duck);
    if (rose && rose.length) str += ' ☠' + rose.map(sqName).join(',');
    if (n.swapped) str += ' ⇄';
    return str;
  }

  function uciOf(m) { return sqName(m.from) + sqName(m.to) + (m.promo && m.promo !== '?' ? m.promo.replace('f', 'q') : ''); }

  // Full move: legality must already be known. Returns new state with result + san.
  function play(s, m) {
    const raw = applyRaw(s, m);
    const n = endTurn(s, raw, m);
    n.over = judge(n, s.turn);
    n.san = sanOf(s, m, n);
    n.uci = uciOf(m) + (n.promoted ? '' : '');
    const w = (n.raw || n).warp;
    if (w) n.uci = sqName(m.from) + sqName(w[1]);
    if (m.promo === '?' && n.promoted) n.uci = sqName(m.from) + sqName(m.to) + n.promoted;
    return n;
  }

  // FEN as Stockfish sees it (ancient pieces mapped to their closest modern cousin).
  function fen(s) {
    const rows = [];
    for (let r = 0; r < 8; r++) {
      let row = '', e = 0;
      for (let f = 0; f < 8; f++) {
        const p = s.b[r * 8 + f];
        if (!p) { e++; continue; }
        if (e) { row += e; e = 0; }
        let t = p[1]; if (t === 'f') t = 'q'; if (t === 'a') t = 'b';
        row += p[0] === 'w' ? t.toUpperCase() : t;
      }
      if (e) row += e;
      rows.push(row);
    }
    return rows.join('/') + ' ' + s.turn + ' ' + (s.castle || '-') + ' ' + (s.ep >= 0 ? sqName(s.ep) : '-') + ' ' + s.half + ' ' + (Math.floor(s.ply / 2) + 1);
  }

  // Is this position something standard Stockfish can safely analyse?
  function sfValid(s) {
    const wk = s.b.filter(p => p === 'wk').length, bk = s.b.filter(p => p === 'bk').length;
    if (wk !== 1 || bk !== 1) return false;
    if (s.b.includes('xd')) return false;
    for (let f = 0; f < 8; f++) { const a = s.b[f], z = s.b[56 + f]; if ((a && a[1] === 'p') || (z && z[1] === 'p')) return false; }
    const std = Object.assign({}, s, { ev: 'classic' });
    if (inCheck(std, opp(s.turn))) return false;
    for (const c of ['w', 'b']) if (material(s, c) > 16 || s.b.filter(p => p === c + 'p').length > 8) return false;
    return true;
  }

  // Cheap move for the bot search: no notation, no game-over check.
  function step(s, m) { return endTurn(s, applyRaw(s, m), m); }

  G.CR = { COST, ARMY_MAX, KING_AT, GUARD_AT, ARMIES, armyCost, armyOk, randomArmy, is, slots, pickEvent, PAIRS, step, judge, EVENTS, EV, newGame, legalMoves, play, inCheck, findKing, fen, sfValid, sqName, rowOf, colOf, opp, rng, pseudo, royal, attacksFrom, duckSquares, shrinkInfo, graveIn, countdown };
})(typeof window !== 'undefined' ? window : self);
