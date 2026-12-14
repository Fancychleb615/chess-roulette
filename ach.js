// Chess Roulette: achievements. Kept in this browser (localStorage "cr.ach"), like the stats.
(function (W) {
  'use strict';
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
  const LIST = [
    ['win', '🏅', 'First Win', 'Win any game'],
    ['online', '🌐', 'Real Opponent', 'Win an online game'],
    ['mate', '👑', 'Checkmate!', 'Win by checkmate'],
    ['fast', '⚡', 'Speedrun', 'Win in 10 moves or fewer'],
    ['comeback', '🔥', 'Never Give Up', 'Win after being a queen or more behind'],
    ['lonely', '🧍', 'Last One Standing', 'Win with only your king and one other piece left'],
    ['knight', '🐴', 'Horse Person', 'Promote a pawn to a knight on purpose'],
    ['time', '⏰', 'Tick Tock', 'Win because your opponent ran out of time'],
    ['streak3', '📈', 'On a Roll', 'Win 3 games in a row'],
    ['streak7', '🚀', 'Unstoppable', 'Win 7 games in a row'],
    ['normal', '🤖', 'Bot Beater', 'Beat the Normal bot'],
    ['hard', '🦾', 'Machine Breaker', 'Beat the Hard bot'],
    ['expert', '🧠', 'Grandmaster Energy', 'Beat the Expert bot'],
    ['zombie', '🧟', 'Braaains', 'Checkmate with a piece that rose from a grave'],
    ['swap', '🔀', 'Identity Theft', 'Win within 3 moves of a Body Swap'],
    ['portal', '🌀', 'Thinking with Portals', 'Give check by coming out of a portal'],
    ['gravity', '🍎', 'Falling Upwards', 'Get a new queen from Gravity'],
    ['crown', '💎', 'Handle with Care', 'Win Glass Crown'],
    ['hill', '⛰️', 'King of the Hill', 'Win by walking your king to the centre'],
    ['nuke', '☢️', 'Demolition Expert', 'Win by blowing up the enemy king'],
    ['void', '🕳️', 'Mind the Gap', 'Win because the enemy king fell off the board'],
    ['generous', '🎁', 'Too Generous', 'Win Giveaway'],
    ['army', '🪖', 'General', 'Win with an army you built yourself'],
    ['dspin', '🎰', 'Two for One', 'Win a Double Spin game'],
    ['duck', '🦆', 'Quack', 'Win as the Duck'],
    ['ten', '🎡', 'Jack of All Twists', 'Win with 10 different twists'],
    ['four', '🍀', 'Four-Way Winner', 'Win a four-player game'],
    ['team', '🤝', 'Dream Team', 'Win a 2v2 game'],
    ['tour', '🏆', 'Champion', 'Win a tournament'],
    ['run', '❤️', 'Survivor', 'Win a Roulette Run against friends'],
    ['sharp', '🎯', 'Sharp Shooter', 'Score 90% or more in a Stockfish review'],
    ['watch', '🍿', 'Popcorn', 'Watch a game until the end'],
    ['fifty', '🎲', 'Regular', 'Play 50 games'],
  ];
  const BY = Object.fromEntries(LIST.map(a => [a[0], a]));
  let got = read('cr.ach', {});
  const queue = [];
  let bag = null; // collects what is unlocked at the end of a game
  let busy = false;

  function give(id, quiet) {
    if (!BY[id] || got[id]) return;
    got[id] = Date.now();
    write('cr.ach', got);
    label();
    if (quiet) return;
    if (bag) bag.push(BY[id]); else { queue.push(id); pop(); }
  }
  // One pop-up at a time, at the top so it never covers the result.
  function pop() {
    if (busy || !queue.length) return;
    busy = true;
    const a = BY[queue.shift()], d = document.createElement('div');
    d.className = 'achPop'; d.setAttribute('role', 'status');
    d.innerHTML = `<i>${a[1]}</i><span><small>Achievement unlocked</small><b>${a[2]}</b>${a[3]}</span>`;
    document.body.appendChild(d);
    if (W.CRX) W.CRX.snd.play('promote');
    setTimeout(() => { d.remove(); busy = false; pop(); }, 3600);
  }
  function label() {
    const n = LIST.filter(a => got[a[0]]).length, el = document.getElementById('achBtn');
    if (el) el.innerHTML = `<span>Achievements</span><b>${n} / ${LIST.length}</b><i style="--p:${(100 * n / LIST.length).toFixed(0)}%"></i>`;
  }

  // Follow pieces that rose from a grave through the game, then see whether one of them gives the final check.
  function zombieMate(hist, my) {
    const E = W.CR;
    let z = new Set();
    for (const s of hist.slice(1)) {
      const l = s.last;
      if (s.swapped) { z = new Set([...z].map(q => q ^ 56)); }
      const had = z.has(l.from);
      z.delete(l.from); z.delete(l.to);
      if (had) z.add(l.to);
      for (const [a, b] of s.slid || []) if (z.delete(a)) z.add(b);
      for (const q of s.rose || []) z.add(q);
      for (const q of [...z]) if (!s.b[q]) z.delete(q);
    }
    const s = hist[hist.length - 1], k = E.findKing(s, E.opp(my));
    return [...z].some(q => s.b[q][0] === my && E.attacksFrom(s, q, []).includes(k));
  }
  const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, f: 2, a: 1, k: 0 };

  function fromStats(quiet) {
    const s = read('cr.stats', null);
    if (!s) return;
    const m = s.modes || {}, w = k => (m[k] ? m[k].w : 0);
    const games = Object.values(m).reduce((t, x) => t + x.g, 0), wins = Object.values(m).reduce((t, x) => t + x.w, 0);
    const say = (c, id) => { if (c) give(id, quiet); };
    say(wins, 'win'); say(w('online'), 'online');
    say(s.best >= 3, 'streak3'); say(s.best >= 7, 'streak7'); say(games >= 50, 'fifty');
    say(w('four'), 'four'); say(w('team'), 'team'); say(s.acc >= 90, 'sharp');
    const ev = s.ev || {}, won = id => !!(ev[id] && ev[id].w);
    say(won('onecheck'), 'crown'); say(won('anti'), 'generous'); say(won('dspin'), 'dspin');
    say(Object.keys(ev).filter(k => k !== 'classic' && won(k)).length >= 10, 'ten');
  }

  W.CRAch = {
    give,
    stats: () => fromStats(false),
    // after one of my own moves: n is the new position
    move(n, me, m) {
      if (n.warp && n.gaveCheck) give('portal');
      if (m.promo === 'n') give('knight');
      for (const [, to] of n.slid || []) if (n.b[to] === me + 'q') give('gravity');
    },
    // a two-player game (or Duck Chess for three) ended
    end(G) {
      const E = W.CR, o = G.s.over, my = G.my, hist = G.hist;
      if (hist.length < 3) return; // nobody really played
      if (o.winner === my) {
        const is = id => E.is(G.ev, id), why = o.reason;
        if (my === 'd') give('duck');
        else {
          if (why === 'Checkmate') { give('mate'); if (is('zombie') && zombieMate(hist, my)) give('zombie'); }
          const quit = /resigned|left the game|abandoned/.test(why);
          if (!quit && G.s.ply <= 20) give('fast');
          if (/ran out of time/.test(why)) give('time');
          if (/hill/.test(why)) give('hill');
          if (why === 'King blown up') give('nuke');
          if (why === 'The king fell into the void') give('void');
          if (G.mode === 'bot' && !quit) give(G.level);
          if (is('army') && !quit) give('army');
          if (hist.slice(-6).some(s => s.swapped)) give('swap');
          if (!is('anti')) {
            const army = (s, c) => s.b.reduce((t, p) => t + (p && p[0] === c ? VAL[p[1]] : 0), 0);
            if (!is('swap') && hist.some(s => army(s, E.opp(my)) - army(s, my) >= 9)) give('comeback');
            if (G.s.b.filter(p => p && p[0] === my).length <= 2) give('lonely');
          }
        }
      }
      fromStats(false);
    },
    // collect(true) holds the pop-ups back, collect(false) returns what was unlocked since
    collect(on) { const b = bag || []; bag = on ? [] : null; if (!on && b.length && W.CRX) setTimeout(() => W.CRX.snd.play('promote'), 900); return b; },
    html: () => `<p class="dim">${LIST.filter(a => got[a[0]]).length} of ${LIST.length} unlocked. Pass and play games do not count.</p><div class="achGrid">${
      LIST.map(a => `<div class="${got[a[0]] ? 'got' : ''}"><i>${a[1]}</i><span><b>${a[2]}</b><small>${a[3]}</small></span></div>`).join('')}</div>`,
  };
  fromStats(true); // games played before this update count too
  label();
})(window);
