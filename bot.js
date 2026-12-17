// Chess Roulette bot: variant-aware alpha-beta search, runs in a Web Worker.
importScripts('engine.js?v=12');
const E = self.CR;
const VAL = { p: 100, n: 310, b: 325, r: 500, q: 900, k: 0, f: 160, a: 130 };
const WIN = 100000;

// Personalities bend how the bot judges a position. ME is the bot's colour while it thinks.
//   mine/theirs: how much it cares about its own and the enemy's pieces. push: bonus per row a piece has advanced.
//   pawns: extra bonus per row for its pawns. kingWalk: bonus per row its king has walked up the board. home: bonus for staying back.
const PERSONAS = {
  classic: {},
  coward: { mine: 1.3, home: 14, kingHome: 40 },
  kamikaze: { mine: 0.75, theirs: 1.15, push: 12 },
  pawnstorm: { pawns: 34 },
  showoff: { kingWalk: 55 },
  copycat: {},
};
let P = PERSONAS.classic, ME = 'w';

function evaluate(s) {
  let sc = 0;
  const sh = E.is(s.ev, 'shrink') || E.is(s.ev, 'lava') ? E.shrinkInfo(s) : null;
  for (let i = 0; i < 64; i++) {
    const p = s.b[i]; if (!p || p[0] === 'x') continue;
    const t = p[1], sign = p[0] === 'w' ? 1 : -1, r = i >> 3, f = i & 7;
    let v = VAL[t];
    const centre = 3.5 - Math.max(Math.abs(r - 3.5), Math.abs(f - 3.5));
    if (t === 'n' || t === 'b' || t === 'f' || t === 'a') v += centre * 8;
    if (t === 'p') v += (p[0] === 'w' ? 6 - r : r - 1) * 6 + (f > 1 && f < 6 ? centre * 3 : 0);
    if (t === 'q' || t === 'r') v += centre * 2;
    if (t === 'k' && E.is(s.ev, 'koth')) v += centre * 60;
    const ahead = p[0] === 'w' ? 7 - r : r; // rows from its own back rank
    if (p[0] === ME) {
      if (P.mine) v *= P.mine;
      if (P.push && t !== 'k') v += ahead * P.push;
      if (P.pawns && t === 'p') v += ahead * P.pawns;
      if (P.kingWalk && t === 'k') v += ahead * P.kingWalk + centre * 15;
      if (P.home && t !== 'k' && ahead < 4) v += P.home;
      if (P.kingHome && t === 'k' && ahead === 0) v += P.kingHome;
    } else if (P.theirs) v *= P.theirs;
    if (s.v && s.v[i]) v += VAL[s.v[i]] * 0.35;
    if (sh) {
      if (E.is(s.ev, 'shrink')) v += centre * (t === 'k' ? 25 : 10);
      if (sh.next && sh.next[i]) {
        if (t === 'k') {
          // a king on doomed ground wants an open square to step to
          let exits = 0;
          for (const [dr, df] of [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]]) {
            const rr = r + dr, ff = f + df, q = rr * 8 + ff;
            if (rr >= 0 && rr < 8 && ff >= 0 && ff < 8 && !sh.gone[q] && !sh.next[q] && !s.b[q]) exits++;
          }
          v -= (6000 / Math.max(1, sh.left)) * (exits ? 0.55 : 1);
        } else if (sh.warn) v -= VAL[t] * 0.8;
      }
    }
    sc += sign * v;
  }
  if (s.z) for (const g of s.z) sc += (g.p[0] === 'w' ? 0.6 : -0.6) * VAL[g.p[1]];
  // Bounty Hunter: guard your marked piece with your life
  if (s.hunt) for (const x of ['w', 'b']) { const q = s.hunt[x], p = q >= 0 && s.b[q]; if (p) sc += (p[0] === 'w' ? 1 : -1) * 1500; }
  // Hot Potato: the closer the blast, the less the bomb piece and its neighbours are worth
  if (s.bomb && s.bomb.q >= 0 && s.b[s.bomb.q]) {
    const left = s.bomb.at - s.ply, d = left <= 2 ? 0.9 : left <= 6 ? 0.45 : 0.15, q0 = s.bomb.q, r0 = q0 >> 3, f0 = q0 & 7;
    for (let dr = -1; dr <= 1; dr++) for (let df = -1; df <= 1; df++) {
      const rr = r0 + dr, ff = f0 + df, q = rr * 8 + ff, p = rr >= 0 && rr < 8 && ff >= 0 && ff < 8 && s.b[q];
      if (p && p[0] !== 'x' && p[1] !== 'k') sc -= (p[0] === 'w' ? 1 : -1) * VAL[p[1]] * d;
    }
  }
  if (E.is(s.ev, 'anti')) sc = -sc;
  if (E.is(s.ev, 'threecheck')) sc += (s.checks.w - s.checks.b) * 260;
  return sc;
}

function order(s, moves) {
  return moves.map(m => {
    let k = 0;
    if (m.cap) { const v = s.b[m.to]; k = 10 * (v ? VAL[v[1]] || 100 : 100) - (VAL[s.b[m.from][1]] || 0) / 10; }
    if (m.promo) k += 800;
    return [k, m];
  }).sort((a, b) => b[0] - a[0]).map(x => x[1]);
}

let nodes = 0, deadline = 0;
function search(s, mover, depth, alpha, beta, ply) {
  nodes++;
  const moves = E.legalMoves(s);
  if (ply > 0) {
    const res = E.judge(s, mover, moves);
    if (res) return res.winner ? (res.winner === 'w' ? WIN - ply : -WIN + ply) : 0;
  }
  if (depth <= 0 || !moves.length || Date.now() > deadline) return evaluate(s);
  const max = s.turn === 'w';
  let best = max ? -Infinity : Infinity;
  for (const m of order(s, moves)) {
    const n = E.step(s, m);
    const v = search(n, s.turn, depth - 1, alpha, beta, ply + 1);
    if (max) { if (v > best) best = v; if (v > alpha) alpha = v; }
    else { if (v < best) best = v; if (v < beta) beta = v; }
    if (alpha >= beta) break;
  }
  return best;
}

// Duck Chess: put the duck where it hurts the opponent most.
function placeDuck(s, m) {
  const n = E.step(s, m);
  if (E.judge(n, s.turn)) return -1;
  const me = s.turn, them = E.opp(me);
  let best = [], bestScore = Infinity;
  for (const d of E.duckSquares(n)) {
    const t = E.step(s, Object.assign({}, m, { duck: d }));
    let score = 0;
    for (const om of E.legalMoves(t)) {
      const victim = t.b[om.to];
      if (victim && victim[1] === 'k') score += 100000;
      else if (victim) score += VAL[victim[1]] || 100;
      score += 2;
    }
    for (const mm of E.pseudo(t, me)) { const vv = t.b[mm.to]; if (vv && vv[0] === them) score -= (vv[1] === 'k' ? 50000 : VAL[vv[1]] / 4); }
    if (score < bestScore) { bestScore = score; best = [d]; } else if (score === bestScore) best.push(d);
  }
  return best.length ? best[Math.floor(Math.random() * best.length)] : -1;
}

function think(s, level, persona) {
  P = PERSONAS[persona] || PERSONAS.classic; ME = s.turn;
  // depth: moves to look ahead. noise: how blurry its judgement is. slip: how often it plays carelessly.
  const L = { easy: { depth: 1, noise: 320, slip: 0.3 }, normal: { depth: 2, noise: 200, slip: 0.3 }, hard: { depth: 2, noise: 30, slip: 0 }, expert: { depth: 3, noise: 0, slip: 0 } }[level] || { depth: 2, noise: 30, slip: 0 };
  const slip = Math.random() < L.slip, depth = slip ? 1 : L.depth, noise = slip ? 400 : L.noise;
  deadline = Date.now() + (level === 'expert' ? 4000 : 2000);
  nodes = 0;
  const moves = E.legalMoves(s);
  const max = s.turn === 'w';
  const scored = [];
  for (const m of order(s, moves)) {
    const n = E.step(s, m);
    let v = search(n, s.turn, depth - 1, -Infinity, Infinity, 1);
    v += (Math.random() - 0.5) * noise;
    scored.push([max ? v : -v, m]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  if (!scored.length) return null;
  let pick = scored[0][1];
  // Copycat: play the mirror image of your last move whenever it is not a blunder
  if (persona === 'copycat' && s.last) {
    const twin = scored.find(([, m]) => m.from === (s.last.from ^ 56) && m.to === (s.last.to ^ 56));
    if (twin && twin[0] > scored[0][0] - 250) pick = twin[1];
  }
  if (E.is(s.ev, 'duck')) {
    const d = placeDuck(s, pick);
    if (d >= 0) return Object.assign({}, pick, { duck: d });
  }
  return pick;
}

onmessage = e => {
  const { s, level, persona, id } = e.data;
  postMessage({ id, move: think(s, level, persona) });
};
