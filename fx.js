// Chess Roulette: effects on the board (explosions, zombies, portals, fog, falling squares, body swap) and the card at the end of a game.
(function (W) {
  'use strict';
  const $ = id => document.getElementById(id), esc = s => W.CRX.esc(s);
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rnd = (a, b) => a + Math.random() * (b - a);

  /* Effects live in a layer over the page, so they survive the board being redrawn and can fly past its edge. */
  function layer(ms) {
    const l = document.createElement('div');
    l.className = 'fxLayer';
    document.body.appendChild(l);
    setTimeout(() => l.remove(), ms);
    return l;
  }
  function put(l, cls, x, y, size, html) {
    const e = document.createElement('div');
    e.className = cls;
    e.style.cssText = `left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px`;
    if (html) e.innerHTML = html;
    l.appendChild(e);
    return e;
  }
  // A cartoon burst: a star with n points.
  function star(n, inner, turn) {
    let p = '';
    for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n + turn, r = i % 2 ? inner * rnd(0.85, 1.1) : 50 * rnd(0.82, 1); p += `${(50 + r * Math.cos(a)).toFixed(1)},${(50 + r * Math.sin(a)).toFixed(1)} `; }
    return p;
  }
  const burst = () => `<svg viewBox="0 0 100 100"><polygon points="${star(11, 30, 0)}" fill="#c8102e"/><g transform="translate(13 13) scale(.74)"><polygon points="${star(10, 30, 0.3)}" fill="#ff8a1c"/></g><g transform="translate(28 28) scale(.44)"><polygon points="${star(9, 32, 0.1)}" fill="#ffe27a"/></g></svg>`;

  // blasts: [{x, y, size, piece}] in page pixels. big = one huge blast with a shock wave.
  function explode(blasts, big, shake) {
    if (calm() || !blasts.length) return;
    const l = layer(2400), DELAY = 150;
    for (const b of blasts.concat(big || [])) {
      const huge = b === big, s = b.size;
      const scorch = put(l, 'fxScorch', b.x, b.y, s * (huge ? 2.6 : 0.95), `<svg viewBox="0 0 100 100"><polygon points="${star(13, 36, 0)}" fill="#160d05"/></svg>`);
      scorch.animate([{ opacity: 0 }, { opacity: 0.42, offset: 0.12 }, { opacity: 0.42, offset: 0.5 }, { opacity: 0 }], { duration: 2100, delay: DELAY, fill: 'both' });
      if (huge || !big) {
        const e = put(l, 'fxBurst', b.x, b.y, s * (huge ? 4 : 1.9), burst());
        e.animate([{ transform: 'scale(0) rotate(-25deg)', easing: 'cubic-bezier(.1,.9,.3,1)' }, { transform: 'scale(1) rotate(0)', offset: 0.3 }, { transform: 'scale(.96) rotate(5deg)', offset: 0.62, easing: 'ease-in' }, { transform: 'scale(0) rotate(40deg)' }], { duration: huge ? 780 : 560, delay: DELAY, fill: 'both' });
      }
      if (huge) {
        const r = put(l, 'fxRing', b.x, b.y, s * 7);
        r.animate([{ transform: 'scale(.1)', opacity: 1 }, { transform: 'scale(1)', opacity: 0 }], { duration: 800, delay: DELAY + 60, easing: 'cubic-bezier(.1,.7,.4,1)', fill: 'both' });
      }
      const n = huge ? 18 : 10, col = ['#ffd23f', '#ff8a1c', '#c8102e'].concat(b.piece ? Array(4).fill(b.piece === 'w' ? 'var(--pw)' : 'var(--pb)') : []);
      for (let i = 0; i < n; i++) {
        const z = s * rnd(0.08, huge ? 0.26 : 0.2), e = put(l, 'fxBit', b.x, b.y, z), a = rnd(0, Math.PI * 2), d = s * rnd(0.8, huge ? 3.4 : 1.9), dx = Math.cos(a) * d, dy = Math.sin(a) * d - s * 0.5, spin = rnd(-540, 540);
        e.style.background = col[i % col.length];
        e.style.clipPath = i % 3 ? 'polygon(10% 0,100% 25%,80% 100%,0 70%)' : 'polygon(50% 0,100% 100%,0 80%)';
        e.animate([{ transform: 'translate(0,0) rotate(0)', opacity: 1, easing: 'cubic-bezier(.1,.8,.4,1)' }, { transform: `translate(${dx.toFixed(0)}px,${dy.toFixed(0)}px) rotate(${(spin * 0.6).toFixed(0)}deg)`, opacity: 1, offset: 0.45, easing: 'cubic-bezier(.5,0,.9,.6)' }, { transform: `translate(${(dx * 1.35).toFixed(0)}px,${(dy + s * rnd(1.6, 3)).toFixed(0)}px) rotate(${spin.toFixed(0)}deg)`, opacity: 0 }], { duration: rnd(750, 1150), delay: DELAY, fill: 'both' });
      }
    }
    const k = big ? 11 : Math.min(8, 4 + blasts.length), f = [{ transform: 'none' }];
    for (let i = 0; i < 8; i++) { const m = k * (1 - i / 8); f.push({ transform: `translate(${(i % 2 ? -m : m).toFixed(1)}px,${rnd(-m, m).toFixed(1)}px) rotate(${(rnd(-0.07, 0.07) * m).toFixed(2)}deg)` }); }
    f.push({ transform: 'none' });
    shake.animate(f, { duration: big ? 560 : 400, delay: DELAY });
  }

  const HAND = '<svg viewBox="0 0 48 60"><g fill="#76b34a" stroke="#1d3a14" stroke-width="2.4" stroke-linejoin="round"><rect x="11" y="9" width="7" height="20" rx="3.500"/><rect x="18" y="3" width="7" height="24" rx="3.500"/><rect x="25" y="5" width="7" height="22" rx="3.500"/><rect x="32" y="12" width="6.500" height="17" rx="3.200"/><path d="M13 27L4.500 20.500a3.600 3.600 0 0 0-4 5.500L12 39z"/><path d="M11 25h27.500v12q-2 7-6.500 8v15H17V45q-6-3-6-10z"/></g><path d="M16 50l3.500 4 3.500-4 3.500 4 3.500-4 3.500 4V61H16z" fill="#4b3a63" stroke="#1d3a14" stroke-width="2"/><path d="M18 34q6 4 14 0M21 33v4M25 34v4M29 33v4" fill="none" stroke="#1d3a14" stroke-width="1.8" stroke-linecap="round"/></svg>';
  // A hand breaks out of the ground on every square in spots: [{x, y, size}].
  function rise(spots) {
    if (calm() || !spots.length) return;
    const l = layer(1500);
    for (const p of spots) {
      const box = put(l, 'fxHand', p.x, p.y - p.size * 0.2, p.size * 1.4, HAND), h = box.firstChild;
      h.animate([{ transform: 'translateY(105%)', easing: 'cubic-bezier(.2,1.2,.4,1)' }, { transform: 'translateY(0) rotate(-9deg)', offset: 0.24, easing: 'ease-in-out' }, { transform: 'translateY(4%) rotate(10deg)', offset: 0.42 }, { transform: 'translateY(0) rotate(-7deg)', offset: 0.6, easing: 'ease-in' }, { transform: 'translateY(105%)' }], { duration: 1000, fill: 'both' });
      for (let i = 0; i < 9; i++) {
        const z = p.size * rnd(0.07, 0.16), e = put(l, 'fxBit', p.x + rnd(-0.25, 0.25) * p.size, p.y + p.size * 0.4, z), dx = rnd(-0.7, 0.7) * p.size, up = rnd(0.4, 1) * p.size;
        e.style.background = i % 3 ? '#4a2f18' : '#76b34a'; e.style.borderRadius = '35%';
        e.animate([{ transform: 'translate(0,0)', opacity: 1, easing: 'ease-out' }, { transform: `translate(${(dx * 0.6).toFixed(0)}px,${(-up).toFixed(0)}px)`, opacity: 1, offset: 0.4, easing: 'ease-in' }, { transform: `translate(${dx.toFixed(0)}px,${(p.size * 0.15).toFixed(0)}px)`, opacity: 0 }], { duration: rnd(520, 780), fill: 'both' });
      }
    }
  }

  /* Effects that sit on the board itself. Squares here are places on the screen: 0 is top left, 63 bottom right. */
  function onBoard(cls, ms) {
    const l = document.createElement('div');
    l.className = 'fxIn ' + cls;
    $('boardWrap').appendChild(l);
    setTimeout(() => l.remove(), ms);
    return l;
  }
  const pct = d => [(d & 7) * 12.5, (d >> 3) * 12.5];
  function place(el, d) { const [x, y] = pct(d); el.style.left = x + '%'; el.style.top = y + '%'; }

  // Portals: flat spirals.
  const spiral = (dark, mid, light) => {
    let h = `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="${mid}" stroke="${dark}" stroke-width="4"/>`;
    for (let k = 0; k < 3; k++) {
      const out = [], back = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14, a = k * Math.PI * 2 / 3 + t * 4.2, r = 6 + 40 * t, w = 0.25 + 0.75 * t;
        out.push(`${(50 + r * Math.cos(a)).toFixed(1)},${(50 + r * Math.sin(a)).toFixed(1)}`);
        back.unshift(`${(50 + r * Math.cos(a - w)).toFixed(1)},${(50 + r * Math.sin(a - w)).toFixed(1)}`);
      }
      h += `<polygon points="${out.concat(back).join(' ')}" fill="${light}"/>`;
    }
    return h + `<circle cx="50" cy="50" r="11" fill="${dark}"/></svg>`;
  };
  const HOLE = [spiral('#05121f', '#0a5ad6', '#7fe3ff'), spiral('#1f0d05', '#e05a00', '#ffd27f')];
  // The board is redrawn on every click, so the spin picks up where the clock says it should be.
  const portal = two => `<span class="ptl" style="animation-delay:-${Math.round(performance.now() % 4000)}ms">${HOLE[two ? 1 : 0]}</span>`;
  // A copy of the piece glides from 'from' to portal 'a' (from = -1: it is there already), is sucked in, and comes out of 'b'.
  function warp(piece, from, a, b, two) {
    const l = onBoard('', 900), g = document.createElement('div'), far = from >= 0;
    g.className = 'fxTile'; place(g, a);
    const c = piece.cloneNode(true); c.style.cssText = ''; c.classList.remove('warpIn');
    g.appendChild(c); l.appendChild(g);
    const dx = far ? ((from & 7) - (a & 7)) * 100 : 0, dy = far ? ((from >> 3) - (a >> 3)) * 100 : 0, IN = far ? 170 : 0;
    g.animate([{ transform: `translate(${dx}%,${dy}%)`, easing: 'cubic-bezier(.3,.7,.4,1)' }, { transform: 'none', offset: far ? 0.4 : 0, easing: 'ease-in' }, { transform: 'scale(0) rotate(400deg)' }], { duration: IN + 260, fill: 'both' });
    for (const [d, i, t] of [[a, two ? 1 : 0, IN + 120], [b, two ? 0 : 1, IN + 260]]) {
      const r = document.createElement('div');
      r.className = 'fxTile'; place(r, d); r.innerHTML = `<i class="pulse${i ? ' two' : ''}"></i>`; l.appendChild(r);
      r.animate([{ transform: 'scale(.5)', opacity: 1 }, { transform: 'scale(1.7)', opacity: 0 }], { duration: 480, delay: t, easing: 'ease-out', fill: 'both' });
    }
    piece.style.animationDelay = IN + 240 + 'ms';
  }

  // Body Swap: the old board (a copy) turns over and the new one is on the other side.
  // move: {from, to} slides on the old board first. lost: places where a piece blew up before the swap.
  function flip(old, move, lost) {
    const wrap = $('boardWrap'), l = onBoard('flip', 2200), wait = lost.length ? 750 : move ? 260 : 60, pc = d => old.children[d] && old.children[d].querySelector('.pc');
    old.removeAttribute('id'); old.setAttribute('aria-hidden', 'true');
    l.appendChild(old);
    const p = move && pc(move.from);
    if (p) {
      const size = wrap.clientWidth / 8, to = `translate(${((move.to & 7) - (move.from & 7)) * size}px,${((move.to >> 3) - (move.from >> 3)) * size}px)`;
      p.style.zIndex = 8; p.style.opacity = '';
      p.animate([{ transform: 'none' }, { transform: to }], { duration: move.drop ? 1 : 170, easing: 'cubic-bezier(.3,.7,.4,1)', fill: 'forwards' });
    }
    for (const d of lost) for (const x of [pc(d), p && move.to === d ? p : null]) if (x) x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 60, delay: 190, fill: 'both' });
    const P = 'perspective(1400px) ';
    wrap.animate([{ transform: P + 'rotateX(0) scale(1)', easing: 'cubic-bezier(.5,0,.9,.6)' }, { transform: P + 'rotateX(-90deg) scale(.86)', offset: 0.46 }, { transform: P + 'rotateX(90deg) scale(.86)', offset: 0.4601, easing: 'cubic-bezier(.1,.6,.3,1.15)' }, { transform: P + 'rotateX(0) scale(1)' }], { duration: 760, delay: wait });
    l.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1, delay: wait + 350, fill: 'both' });
  }

  // Shrinking Board: copies of the lost squares drop into the pit. tiles: [[place, element]]
  function fall(tiles) {
    const l = onBoard('', 1500);
    for (const [d, el] of tiles) {
      const g = document.createElement('div');
      g.className = 'fxTile fall'; place(g, d);
      el.classList.remove('last', 'sel', 'tgt', 'cap', 'mv'); el.removeAttribute('data-sq');
      g.appendChild(el); l.appendChild(g);
      const a = rnd(-70, 70);
      g.animate([{ transform: 'none', opacity: 1 }, { transform: `rotate(${(rnd(-9, 9)).toFixed(0)}deg) scale(.95)`, opacity: 1, offset: 0.25, easing: 'cubic-bezier(.6,0,1,.7)' }, { transform: `translate(${rnd(-18, 18).toFixed(0)}%,${rnd(10, 45).toFixed(0)}%) rotate(${a.toFixed(0)}deg) scale(.12)`, opacity: 0.2 }], { duration: rnd(620, 820), delay: 170 + rnd(0, 320), fill: 'both' });
    }
    const f = [{ transform: 'none' }];
    for (let i = 0; i < 12; i++) f.push({ transform: `translate(${(i % 2 ? -3.5 : 3.5) * (1 - i / 14)}px,${rnd(-2, 2).toFixed(1)}px)` });
    f.push({ transform: 'none' });
    $('boardWrap').animate(f, { duration: 650, delay: 120 });
  }

  // Fog: one drifting layer of clouds over every hidden square. It stays in place while the board is redrawn.
  const puffs = (fill, list) => list.map(([x, y, r]) => [[0, 0, 1], [-1, 0.25, 0.72], [1.05, 0.2, 0.78], [0.45, -0.35, 0.8]].map(([a, b, c]) => `<circle cx="${(x + a * r).toFixed(1)}" cy="${(y + b * r).toFixed(1)}" r="${(r * c).toFixed(1)}" fill="${fill}"/>`).join('')).join('');
  const cloudBg = (fill, list) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${puffs(fill, list)}</svg>`)}")`;
  function fog(hidden) {
    let l = $('fogLay');
    if (!hidden.length) { if (l) l.hidden = true; return; }
    if (!l) {
      l = document.createElement('div');
      l.id = 'fogLay'; l.innerHTML = '<i></i><i></i>';
      l.children[0].style.backgroundImage = cloudBg('#6d7b73', [[48, 46, 22], [146, 88, 24], [62, 148, 20]]);
      l.children[1].style.backgroundImage = cloudBg('#8b9990', [[128, 38, 14], [46, 98, 15], [140, 154, 16]]);
      $('boardWrap').appendChild(l);
    }
    l.hidden = false;
    // one outline that visits every run of hidden squares
    const on = new Set(hidden), p = [];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      if (!on.has(y * 8 + x)) continue;
      const x0 = x; while (x < 7 && on.has(y * 8 + x + 1)) x++;
      const L = x0 * 12.5, R = (x + 1) * 12.5, T = y * 12.5, B = T + 12.5;
      p.push('0 0', `${L}% ${T}%`, `${R}% ${T}%`, `${R}% ${B}%`, `${L}% ${B}%`, `${L}% ${T}%`);
    }
    l.style.clipPath = `polygon(evenodd,${p.join(',')},0 0)`;
  }
  // Clouds that blow away from squares you can see now.
  function clear(places) {
    if (calm() || !places.length) return;
    const l = onBoard('', 1100), svg = `<svg viewBox="0 0 100 100">${puffs('#6d7b73', [[50, 54, 30]])}${puffs('#8b9990', [[44, 46, 17]])}</svg>`;
    for (const d of places) {
      const g = document.createElement('div');
      g.className = 'fxTile'; place(g, d); g.innerHTML = svg; l.appendChild(g);
      g.animate([{ transform: 'scale(1.15)', opacity: 1 }, { transform: `translate(${rnd(25, 70).toFixed(0)}%,${rnd(-35, 5).toFixed(0)}%) scale(.35)`, opacity: 0 }], { duration: rnd(480, 760), delay: rnd(0, 120), easing: 'ease-out', fill: 'both' });
    }
  }

  /* The card at the end of a game.
     o: {tone: 'win'|'lose'|'draw'|'none', title, why, kings: [{html, name, down}], chips: [{icon, text}], rating: text, ach: [[id, emoji, name, what]]} */
  function end(o) {
    const card = $('over').querySelector('.endCard');
    card.dataset.tone = o.tone;
    $('overTop').innerHTML = o.kings.map(k => `<figure class="${k.down ? 'down' : 'up'}"><span>${k.html}</span><figcaption>${esc(k.name)}</figcaption></figure>`).join('');
    $('overTop').classList.toggle('many', o.kings.length > 2);
    $('overTitle').textContent = o.title;
    $('overWhy').textContent = o.why;
    $('overChips').innerHTML = o.chips.map(c => `<span>${c.icon || ''}${esc(c.text)}</span>`).join('');
    // "Your rating: 1216 (+16)" becomes a number that counts up or down
    const box = $('overElo'), m = /^(.*): (\d+) \(([+-]\d+)\)$/.exec(o.rating || '');
    box.hidden = !o.rating;
    box.classList.toggle('plain', !m);
    if (!m) box.textContent = o.rating || '';
    else {
      const to = +m[2], d = +m[3], from = to - d;
      box.innerHTML = `<small>${esc(m[1])}</small><b>${calm() ? to : from}</b><em class="${d < 0 ? 'minus' : 'plus'}">${d < 0 ? '−' + -d : '+' + d}</em>`;
      const num = box.querySelector('b'), t0 = performance.now() + 500;
      const step = now => {
        const t = Math.min(1, Math.max(0, (now - t0) / 900));
        num.textContent = Math.round(from + d * (1 - (1 - t) ** 3));
        if (t < 1 && num.isConnected) requestAnimationFrame(step);
      };
      if (!calm()) { requestAnimationFrame(step); setTimeout(() => { num.textContent = to; }, 1600); }
    }
    $('overAch').hidden = !o.ach.length;
    $('overAch').innerHTML = o.ach.length ? `<small>Achievement${o.ach.length > 1 ? 's' : ''} unlocked</small>` + o.ach.map(a => `<div><i>${a[1]}</i><span><b>${esc(a[2])}</b>${esc(a[3])}</span></div>`).join('') : '';
    $('over').hidden = false;
    card.scrollTop = 0;
    if (o.tone === 'win') W.CRWheel.confetti($('overTop'));
  }

  W.CRFx = { explode, rise, end, portal, warp, flip, fall, fog, clear };
})(window);
