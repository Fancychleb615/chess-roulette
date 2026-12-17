// Chess Roulette: connection to our own game server, and checks on everything that other players send.
if (window.Photon && Photon.PhotonPeer) Photon.PhotonPeer.setWebSocketImpl(window.WebSocket);
var module = undefined, exports = undefined; window.require = undefined; // set in shim.js, only needed while Photon loads
(function (W) {
  'use strict';

  /* ---------- our own server ---------- */
  // Looks like the parts of Photon's client that the game uses, so the rest of the game does not care which one it is.
  class Relay {
    constructor(url) {
      this.url = url; this.uid = ''; this.room = null; this.me = 0; this.seats = {}; this.boot = ''; this.closeCode = 0;
      for (const k of ['onStateChange', 'onError', 'onOperationResponse', 'onJoinRoom', 'onActorJoin', 'onActorSuspend', 'onActorLeave', 'onEvent']) this[k] = () => {};
    }
    setUserId(u) { this.uid = u; }
    connect() {
      let ws;
      try { ws = this.ws = new WebSocket(this.url); } catch (e) { setTimeout(() => this.down(0), 0); return; }
      const late = setTimeout(() => { if (!this.boot) { this.down(0); ws.close(); } }, 6000);
      ws.onopen = () => this.say({ o: 'hi', v: 8, u: this.uid });
      ws.onclose = e => { clearTimeout(late); this.down(e.code); };
      ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } if (this.ws) this.got(m); };
    }
    say(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
    down(code) {
      if (!this.ws && this.off) return;
      this.off = true; this.ws = null; this.room = null; this.closeCode = code; clearInterval(this.beat);
      this.onStateChange('off');
    }
    disconnect() { const ws = this.ws; if (ws) ws.close(); this.down(1000); }
    got(m) {
      if (m.o === 'ev') { if (this.room) this.onEvent(m.c, m.d, m.f); return; }
      if (m.o === 'hb') { this.quiet = false; return; }
      if (m.o === 'hi') {
        this.boot = String(m.b);
        // notice a dead line even if the browser does not
        this.beat = setInterval(() => {
          if (this.quiet) { const ws = this.ws; this.down(0); if (ws) ws.close(); return; }
          this.quiet = true; this.say({ o: 'hb' });
        }, 20000);
        this.onStateChange('lobby');
      } else if (m.o === 'joined') {
        this.room = { name: String(m.r) }; this.me = m.me; this.seats = {};
        for (const [n, away] of m.a) this.seats[n] = { actorNr: n, suspended: !!away };
        this.onStateChange('room'); this.onJoinRoom();
      } else if (m.o === 'left') { this.room = null; this.onStateChange('lobby'); }
      else if (m.o === 'err') this.onOperationResponse(m.c, '');
      else if (!this.room) return;
      else if (m.o === 'in') { const a = this.seats[m.n] = { actorNr: m.n, suspended: false }; this.onActorJoin(a); }
      else if (m.o === 'away' && this.seats[m.n]) { this.seats[m.n].suspended = true; this.onActorSuspend(this.seats[m.n]); }
      else if (m.o === 'out' && this.seats[m.n]) { const a = this.seats[m.n]; delete this.seats[m.n]; this.onActorLeave(a); }
    }
    isJoinedToRoom() { return !!this.room; }
    myRoom() { return this.room || { name: '' }; }
    myActor() { return { actorNr: this.room ? this.me : 0 }; }
    myRoomActors() { return this.seats; }
    createRoom(name) { this.say({ o: 'create', r: name }); }
    joinRoom(name, opts) { this.say({ o: 'join', r: name, again: opts && opts.rejoin ? 1 : 0 }); }
    joinRandomOrCreateRoom() { this.say({ o: 'quick' }); }
    leaveRoom() { this.say({ o: 'leave' }); }
    raiseEvent(c, d, o) { this.say(o && o.targetActors ? { o: 'ev', c, d, to: o.targetActors } : { o: 'ev', c, d, all: o && o.receivers === 1 ? 1 : 0 }); }
  }

  /* ---------- checks ---------- */
  // Other players' browsers can send anything. These rebuild what came in, so only known words and real numbers get
  // through. null = not usable.
  const CLOCKS = ['none', '1+0', '3+2', '5+0', '10+0'];
  const int = (v, lo, hi, or) => (Number.isInteger(v) && v >= lo && v <= hi ? v : or);
  const nr = v => int(v, 0, 1e6, 0), seed = v => (Number.isFinite(v) ? v | 0 : 0);
  const word = (v, n) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, n) : '');
  const arr = v => (Array.isArray(v) ? v : []);
  const clock = v => (CLOCKS.includes(v) ? v : 'none');
  const isEv = id => { const e = typeof id === 'string' && W.CR.EV[id]; return !!e && e.id === id; };
  const deck = v => arr(v).slice(0, 60).filter(isEv);
  const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const tm = v => (v && typeof v === 'object' ? { s: seed(v.s), r: int(v.r, 0, 99, 0), m: int(v.m, 0, 99, 0), g: int(v.g, 0, 1, 0), a: nr(v.a) } : null);
  const move = v => { const m = obj(v); return { f: int(m.f, 0, 63, -1), t: int(m.t, 0, 63, -1), pr: /^[a-z]$/.test(m.pr) ? m.pr : '', dk: int(m.dk, 0, 63, -1) }; };
  const ms = v => Math.max(-1e4, Math.min(36e5, Number.isFinite(v) ? v : 0));

  // the start of a game
  const start = v => { const d = obj(v); return { unknown: typeof d.ev === 'string' && !!d.ev && !isEv(d.ev), seed: seed(d.seed), ev: isEv(d.ev) ? d.ev : 'classic', deck: deck(d.deck), white: nr(d.white), black: nr(d.black), duck: nr(d.duck), tc: clock(d.tc), tm: tm(d.tm) }; };
  // a copy of a game that is going on
  function game(v) {
    const d = obj(v);
    if (d.four) { const f = four(d.four); return f ? { four: f } : { lobby: true }; }
    if (d.lobby || !d.white || !d.black) return { lobby: true };
    const o = obj(d.over), c = obj(d.clk), a = obj(d.army), ok = W.CR.armyOk;
    return Object.assign(start(d), {
      army: ok(a.w) && ok(a.b) ? { w: a.w, b: a.b } : null,
      away: !!d.away, gone: !!d.gone, wait: d.wait ? move(d.wait) : null, moves: arr(d.moves).slice(0, 1500).map(move),
      over: d.over ? { winner: ['w', 'b', 'd'].includes(o.winner) ? o.winner : null, reason: word(o.reason, 80) } : null,
      clk: d.clk ? { w: ms(c.w), b: ms(c.b), inc: ms(c.inc), live: !!c.live } : null,
    });
  }
  const seats = v => { const l = arr(v).slice(0, 4).map(x => ({ nr: nr(obj(x).nr), name: word(obj(x).name, 16) })); return l.length === 4 ? l : null; };
  function four(v) {
    const d = obj(v), s = seats(d.seats), gone = {}, g = obj(d.gone);
    if (!s) return null;
    for (let i = 0; i < 4; i++) if (Number.isFinite(g[i])) gone[i] = g[i];
    return { team: d.team ? 1 : 0, seats: s, gone, elos: [0, 1, 2, 3].map(i => int(arr(d.elos)[i], 100, 4000, 0)), log: arr(d.log).slice(0, 4000).map(e => [int(arr(e)[0], -1, 400, 999), int(arr(e)[1], 0, 400, 999)]) };
  }
  // a whole tournament
  function tour(v) {
    const t = obj(v), ps = arr(t.ps).slice(0, 8).map(p => ({ nr: nr(obj(p).nr), name: word(obj(p).name, 16) })), n = ps.length, ko = t.fmt === 'ko';
    if (n < 3) return null;
    const total = ko ? Math.ceil(Math.log2(n)) : n % 2 ? n : n - 1;
    const rounds = arr(t.rounds).slice(0, total).map(r => arr(r).slice(0, 4).map(x => {
      const m = obj(x), o = { a: int(m.a, 0, n - 1, -1), b: int(m.b, -1, n - 1, -2), w: m.w === null ? null : int(m.w, -2, 1, null), g: int(m.g, 0, 1, 0) };
      if (m.coin) o.coin = true;
      return o;
    }));
    const cur = int(t.cur, 0, rounds.length - 1, -1);
    if (cur < 0 || rounds.some(r => !r.length || r.some(m => m.a < 0 || m.b < -1)) || ((!ko || t.over) && rounds.length !== total)) return null;
    const dk = deck(t.deck);
    return { fmt: ko ? 'ko' : 'rr', seed: seed(t.seed), tc: clock(t.tc), deck: dk.length ? dk : ['classic'], ps, rounds, cur, live: !!t.live, over: !!t.over, total };
  }
  // a whole Roulette Run
  function run(v) {
    const t = obj(v), dk = deck(t.deck), ps = arr(t.ps).slice(0, 8).map(x => { const p = obj(x); return { nr: nr(p.nr), name: word(p.name, 16), lives: int(p.lives, 0, 4, 0), sh: p.sh ? 1 : 0, log: typeof p.log === 'string' && /^[Wwlsdx]{0,400}$/.test(p.log) ? p.log : '', w: int(p.w, 0, 400, 0), out: int(p.out, 0, 8, 0) }; });
    if (!ps.length) return null;
    return { seed: seed(t.seed), lim: [180, 300, 600].includes(t.lim) ? t.lim : 300, lvl: int(t.lvl, 0, 2, 0), deck: dk.length ? dk : ['classic'], ps, cur: int(t.cur, 0, 400, 0), live: !!t.live, over: !!t.over, first: int(t.first, -1, 7, -1), n: int(t.n, 0, 1e5, 0), dead: int(t.dead, 0, 8, 0), left: Math.max(0, ms(t.left)) };
  }

  W.CRRelay = Relay;
  W.CRSafe = { start, game, four, seats, tour, run, move, clock, deck, seed, word };
})(window);
