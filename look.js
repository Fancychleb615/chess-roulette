// Chess Roulette: board themes, custom colours and player stats. Everything is kept in this browser (localStorage).
(function (W) {
  'use strict';
  const $ = id => document.getElementById(id), root = document.documentElement;
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };

  /* ---------- themes ---------- */
  // lt/dk: squares, fr: frame, w/b: piece colours, ws/bs: piece outlines, set: piece style, glow: neon pieces
  const THEMES = {
    casino: { name: 'Casino', lt: '#eed9b0', dk: '#a8774f', fr: '#5b3a22', w: '#fffdf6', b: '#161616', ws: '#1a1a1a', bs: '#000000', set: 'solid' },
    meadow: { name: 'Meadow', lt: '#eaf0cf', dk: '#5d8a54', fr: '#2c4a2a', w: '#ffffff', b: '#1d2b1c', ws: '#22331f', bs: '#0c140b', set: 'solid' },
    ocean: { name: 'Ocean', lt: '#d9ebf5', dk: '#4b84ad', fr: '#16384f', w: '#ffffff', b: '#0c2536', ws: '#15405c', bs: '#06151f', set: 'solid' },
    marble: { name: 'Marble', lt: '#f3f2ee', dk: '#98a1ab', fr: '#3a4048', w: '#ffffff', b: '#22262b', ws: '#3a4048', bs: '#0d0f11', set: 'outline' },
    candy: { name: 'Candy', lt: '#ffe4ef', dk: '#f39bc0', fr: '#b83b76', w: '#ffffff', b: '#6d1f51', ws: '#b83b76', bs: '#4a1237', set: 'tokens' },
    neon: { name: 'Neon', lt: '#33215c', dk: '#180e33', fr: '#ff2e9a', w: '#7ff6ff', b: '#ff62bd', ws: '#0a3a44', bs: '#4d0a34', set: 'solid', glow: true },
    midnight: { name: 'Midnight', lt: '#66779a', dk: '#2d3953', fr: '#0f1522', w: '#f6e8bd', b: '#0a0d15', ws: '#1b2233', bs: '#8ea2c8', set: 'solid' },
    paper: { name: 'Newspaper', lt: '#faf7ec', dk: '#cfc8b4', fr: '#262420', w: '#ffffff', b: '#1c1a17', ws: '#1c1a17', bs: '#1c1a17', set: 'letters' },
  };
  const SETS = { solid: 'Solid', outline: 'Outline', letters: 'Letters', tokens: 'Tokens' };
  const SOLID = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟', f: '♛', a: '♝' };
  const OPEN = { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙', f: '♕', a: '♗' };
  const LETTER = { k: 'K', q: 'Q', r: 'R', b: 'B', n: 'N', p: 'P', f: 'F', a: 'A' };
  const FIELDS = [['lt', 'Light squares'], ['dk', 'Dark squares'], ['fr', 'Board frame'], ['w', 'White pieces'], ['b', 'Black pieces']];

  // Saved as { theme, set?, lt?, dk?, fr?, w?, b? }: only what differs from the theme.
  let look = read('cr.look', {});
  if (!THEMES[look.theme]) look = { theme: 'casino' };
  const hex = v => /^#[0-9a-f]{6}$/i.test(v || '');
  function current() {
    const t = Object.assign({}, THEMES[look.theme]);
    for (const [k] of FIELDS) if (hex(look[k])) t[k] = look[k];
    if (SETS[look.set]) t.set = look.set;
    return t;
  }
  function apply() {
    const t = current(), st = root.style;
    for (const [k, v] of [['--lt', t.lt], ['--dk', t.dk], ['--frame', t.fr], ['--pw', t.w], ['--pb', t.b], ['--pws', t.ws], ['--pbs', t.bs]]) st.setProperty(k, v);
    root.dataset.set = t.set;
    root.toggleAttribute('data-glow', !!t.glow);
    root.toggleAttribute('data-custom', look.theme !== 'casino' || hex(look.lt) || hex(look.dk));
  }
  const glyph = (c, t) => {
    if (t === 'd') return '🦆';
    const s = root.dataset.set;
    return s === 'letters' || s === 'tokens' ? LETTER[t] : (s === 'outline' && c === 'w' ? OPEN : SOLID)[t] + '︎';
  };
  W.CRLook = {
    glyph,
    four: (seat, t, dead) => `<span class="pc ${dead ? 'grey' : 'p' + seat}">${glyph('b', t)}</span>`,
  };
  apply();

  /* ---------- stats ---------- */
  const blank = () => ({ g: 0, w: 0, l: 0, d: 0 });
  const stats = () => Object.assign({ streak: 0, best: 0, acc: 0, modes: {}, ev: {} }, read('cr.stats', {}));
  function bump(row, score) { row.g++; row[score === 1 ? 'w' : score === 0 ? 'l' : 'd']++; return row; }
  W.CRStats = {
    add(mode, ev, score) {
      const s = stats();
      s.modes[mode] = bump(s.modes[mode] || blank(), score);
      if (ev !== 'four') s.ev[ev] = bump(s.ev[ev] || blank(), score);
      s.streak = score === 1 ? s.streak + 1 : 0;
      s.best = Math.max(s.best, s.streak);
      write('cr.stats', s);
    },
    accuracy(a) { const s = stats(); if (a > s.acc) { s.acc = a; write('cr.stats', s); } },
    html() {
      const s = stats(), M = { online: 'Online', bot: 'Vs bot', duck: 'Three-player duck', four: 'Four-player', team: '2v2 teams' };
      const all = Object.keys(M).reduce((t, k) => { const m = s.modes[k] || blank(); for (const x in t) t[x] += m[x]; return t; }, blank());
      if (!all.g) return '<p class="dim">Play a game and your wins, streaks and favourite events show up here.</p>';
      const pct = m => (m.g ? Math.round(100 * m.w / m.g) + '%' : '-');
      const row = (n, m) => `<tr><td>${n}</td><td>${m.g}</td><td>${m.w} / ${m.l} / ${m.d}</td><td>${pct(m)}</td></tr>`;
      const head = t => `<thead><tr><th>${t}</th><th>Games</th><th>W / L / D</th><th>Won</th></tr></thead>`;
      const evs = Object.keys(s.ev).filter(k => W.CR.EV[k]).sort((a, b) => s.ev[b].g - s.ev[a].g);
      return `<div class="statRow"><div><b>${all.g}</b>games</div><div><b>${pct(all)}</b>won</div><div><b>${s.streak}</b>win streak</div><div><b>${s.best}</b>best streak</div><div><b>${s.acc ? s.acc.toFixed(0) + '%' : '-'}</b>best accuracy</div></div>
        <table class="ranks stat">${head('Mode')}<tbody>${Object.keys(M).filter(k => s.modes[k]).map(k => row(M[k], s.modes[k])).join('')}</tbody></table>
        ${evs.length ? `<table class="ranks stat">${head('Event')}<tbody>${evs.map(k => row(W.CR.EV[k].name, s.ev[k])).join('')}</tbody></table>` : ''}`;
    },
  };

  /* ---------- Customise page ---------- */
  function preview() {
    const back = 'rnbqkbnr', rows = { 0: i => 'b' + back[i], 1: () => 'bp', 6: () => 'wp', 7: i => 'w' + back[i] };
    let h = '';
    for (let q = 0; q < 64; q++) {
      const r = q >> 3, f = q & 7, p = rows[r] ? rows[r](f) : null;
      h += `<div class="sq${(r + f) % 2 ? ' d' : ''}">${p ? `<span class="pc ${p[0]}">${glyph(p[0], p[1])}</span>` : ''}</div>`;
    }
    $('lookBoard').innerHTML = h;
  }
  function controls() {
    const t = current();
    $('themes').innerHTML = Object.keys(THEMES).map(k => {
      const x = THEMES[k];
      return `<button type="button" class="theme" data-k="${k}" aria-pressed="${look.theme === k}"><i style="background:conic-gradient(${x.lt} 25%,${x.dk} 0 50%,${x.lt} 0 75%,${x.dk} 0);border-color:${x.fr}"></i>${x.name}</button>`;
    }).join('');
    $('pieceSet').innerHTML = Object.keys(SETS).map(k => `<option value="${k}"${t.set === k ? ' selected' : ''}>${SETS[k]}</option>`).join('');
    $('lookColors').innerHTML = FIELDS.map(([k, n]) => `<label><input type="color" data-k="${k}" value="${t[k]}">${n}</label>`).join('');
  }
  function change(full) { write('cr.look', look); apply(); preview(); if (full) controls(); }
  W.CRLook.open = () => { preview(); controls(); };
  document.addEventListener('DOMContentLoaded', () => {
    $('themes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { look = { theme: b.dataset.k }; change(true); $('themes').querySelector(`[data-k="${look.theme}"]`).focus(); } });
    $('pieceSet').addEventListener('change', e => { look.set = e.target.value; change(); });
    $('lookColors').addEventListener('input', e => { look[e.target.dataset.k] = e.target.value; change(); });
    $('lookReset').addEventListener('click', () => { look = { theme: 'casino' }; change(true); });
  });
})(window);
