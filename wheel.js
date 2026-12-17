// Chess Roulette: the wheel. Draws it, spins it, and throws the confetti. Also the little toy wheel in the header.
(function (W) {
  'use strict';
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const snd = k => { if (W.CRX) W.CRX.snd.play(k); };

  /* One line icon per event, drawn on a 24x24 grid. */
  const ICONS = {
    classic: 'M9 11h6M10.500 11c0 4-1.500 5.500-3.500 9h10c-2-3.500-3.500-5-3.500-9M15 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
    onecheck: 'M4 18h16l1.500-10-5.500 4-4-7-4 7-5.500-4zM12.500 9.500l-2 3.500 3 1.500-1.500 3.500',
    shatranj: 'M6 3h12M6 21h12M8 3v3.500l8 11V21M16 3v3.500l-8 11V21',
    kaboom: 'M16.500 14.500a6.500 6.500 0 1 1-13 0 6.500 6.500 0 0 1 13 0zM14.800 9.700L17 7.500M17 7.500c0-3 2.500-4 4-2M20 9.500l1.500 1M17.500 2.500l.5 1.200',
    atomic: 'M13.500 12a1.500 1.500 0 1 1-3 0 1.500 1.500 0 0 1 3 0zM2 12c0-5 20-5 20 0s-20 5-20 0zM7 3.300c4.300-2.500 14.300 14.800 10 17.400S2.700 5.800 7 3.300zM17 3.300c-4.300-2.500-14.300 14.800-10 17.400S21.300 5.800 17 3.300z',
    threecheck: 'M4 4l4 16M10 4l4 16M16 4l4 16',
    koth: 'M2 21c5 0 6-8 10-8s5 8 10 8zM12 13V3l7 2.700L12 8.500',
    double: 'M4 5l7 7-7 7M13 5l7 7-7 7',
    shuffle: 'M2 7h4l10 10h5M18 14l3 3-3 3M2 17h4l3-3M13 10l3-3h5M18 4l3 3-3 3',
    fog: 'M7 14a4 4 0 0 1 0-8 5.500 5.500 0 0 1 10.300 1.200A3.500 3.500 0 0 1 17 14zM4 17.500h16M8 21h9',
    anti: 'M4 12h16v9H4zM3 7.500h18V12H3zM12 7.500V21M12 7.500C8.500 7.500 6.500 3 9 3s3 4.500 3 4.500S12.500 3 15 3s.5 4.500-3 4.500z',
    mighty: 'M12 2v6M9.500 4.500h5M12 8c-5-3-9.500 1.500-6.500 6L7 17h10l1.500-3c3-4.500-1.500-9-6.500-6zM6 21h12',
    mystery: 'M7.500 8.500a4.500 4.500 0 1 1 7 3.700c-1.700 1.100-2.500 2-2.500 4M12 20.500v.2',
    turbo: 'M13.500 2L5 14h6l-1 8 9-13h-6.500z',
    duck: 'M3 12.500c1 5 4 7.500 9 7.500s9-3 9-8c-3 2-6 1.500-8.500.5 2-1.500 3-3.500 2.300-6A4.300 4.300 0 0 0 6.500 7L3 8l3.500 2.200c.3 1.300-1 2.300-3.500 2.300zM10.500 6.800v.2',
    relay: 'M7 21h12c0-8-1-14-7.500-16L10 2.500 9 6C6 8 5 11 3.500 14L6 16.500l4.500-3C11 17 8 18 7 21zM10.700 9v.2',
    shrink: 'M3 3l6 6M9 4.500V9H4.500M21 3l-6 6M15 4.500V9h4.500M3 21l6-6M4.500 15H9v4.500M21 21l-6-6M19.500 15H15v4.500',
    vampire: 'M2 8c3-2 5.500-1.500 7.500.5L10.500 5l1.500 1.500L13.500 5l1 3.500c2-2 4.500-2.500 7.500-.5-2 1.500-2.500 3.500-2.500 6-2-1-3.700-.5-4.500 1L12 19.500 9 15c-.8-1.500-2.500-2-4.500-1 0-2.500-.5-4.500-2.500-6z',
    blind: 'M2 12c3-5 6.500-7 10-7s7 2 10 7c-3 5-6.500 7-10 7s-7-2-10-7zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM4 21L20 3',
    portal: 'M12 12c0-2 3-2 3 .5s-3 4.500-5.500 3.500S6 11 8 8.500s7-3 9.500 0 2 8-1 10.500-9 2.500-12-1.500-2.500-9 .5-12.500',
    zombie: 'M6 21V10a6 6 0 0 1 12 0v11M3 21h18M12 8v7M9.500 10.500h5',
    gravity: 'M12 2v13M6.500 9.500L12 15l5.500-5.500M4 20h16',
    swap: 'M3 8h17M16 4l4 4-4 4M21 16H4M8 12l-4 4 4 4',
    ice: 'M12 2v20M3.300 7l17.400 10M3.300 17L20.700 7M9 3.500l3 2.500 3-2.500M9 20.500l3-2.500 3 2.500',
    potato: 'M14 14.500a5.500 5.500 0 1 1-11 0 5.500 5.500 0 0 1 11 0zM12.500 10.500L15 8M15 8c.5-2.500 2.500-4 5-3M19.500 1.500v2M22.500 5h-2M21.500 2.500l-1.200 1.200',
    bounty: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0zM15.500 12a3.500 3.500 0 1 1-7 0 3.500 3.500 0 0 1 7 0zM12 1.500V6M12 18v4.500M1.500 12H6M18 12h4.500',
    lava: 'M2 21l6.500-10h7L22 21zM8.500 11l2 3 1.500-2 1.500 2 2-3M10.500 8c0-2 1-3.500 2.500-4.500M14 7.500c.3-1.500 1.300-2.500 2.500-3',
    army: 'M3 21V9l3 2 2-4 2 4 3-2v12zM17.500 3v9M13.500 7.500h8M16 21h5.500M16 17h5.500',
    dspin: 'M20 10a8.300 8.300 0 0 0-15.500-1M4 4v5h5M4 14a8.300 8.300 0 0 0 15.500 1M20 20v-5h-5',
  };
  const path = (id, w) => `<path d="${ICONS[id] || ICONS.classic}" fill="none" stroke="currentColor" stroke-width="${w || 2}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const icon = id => `<svg class="evIcon" viewBox="0 0 24 24" aria-hidden="true">${path(id)}</svg>`;

  // Long event names get a short version on the wheel itself.
  const SHORT = { shatranj: '1000 AD', blind: 'Blindfold', mystery: 'Mystery', atomic: 'Nuclear', koth: 'King of the Hill' };
  const DISC = 190;

  function draw(deck) {
    const E = W.CR, ids = E.slots(deck), n = ids.length, seg = 360 / n;
    const at = (a, r) => { const t = (a - 90) * Math.PI / 180; return [(200 + r * Math.cos(t)).toFixed(2), (200 + r * Math.sin(t)).toFixed(2)]; };
    const big = n <= 10, size = n > 16 ? 20 : big ? 28 : 23, ir = 167 - size / 2, tr = ir - size / 2 - 6, room = tr - 44;
    let out = '', studs = '';
    ids.forEach((id, i) => {
      const a0 = i * seg, a1 = a0 + seg, mid = a0 + seg / 2;
      const fill = n % 2 && i === n - 1 ? '#24573f' : i % 2 ? '#161412' : '#a8262b';
      const name = SHORT[id] || E.EV[id].name, fs = Math.min(big ? 15 : 11.5, room / (name.length * 0.6));
      out += `<g class="slice" data-i="${i}" style="color:#fff">` +
        (n === 1 ? `<circle cx="200" cy="200" r="${DISC}" fill="#a8262b"/>` : `<path d="M200 200L${at(a0, DISC).join(' ')}A${DISC} ${DISC} 0 ${seg > 180 ? 1 : 0} 1 ${at(a1, DISC).join(' ')}Z" fill="${fill}" stroke="#ece3cf" stroke-opacity=".45" stroke-width="1.2"/>`) +
        `<g transform="rotate(${mid.toFixed(2)} 200 200) translate(${200 - size / 2} ${200 - ir - size / 2}) scale(${size / 24})">${path(id, 2.2)}</g>` +
        `<text transform="translate(200 200) rotate(${(mid - 90).toFixed(2)}) translate(${tr} 0)" text-anchor="end" dominant-baseline="central" fill="currentColor" font-family="Fraunces,Georgia,serif" font-weight="600" font-size="${fs.toFixed(1)}">${W.CRX ? W.CRX.esc(name) : name}</text></g>`;
    });
    for (let i = 0; i < 24; i++) { const [x, y] = at(i * 15, 194.5); studs += `<circle cx="${x}" cy="${y}" r="2.2" fill="#b8955a"/>`; }
    // The disc is a layer of its own (a span around its svg), so the browser can turn it without redrawing it.
    return `<span class="hole"><span class="disc"><svg viewBox="0 0 400 400" aria-hidden="true"><circle cx="200" cy="200" r="200" fill="#2a1d12"/><circle cx="200" cy="200" r="${DISC}" fill="#0a0a0a"/>${out}${studs}<circle cx="200" cy="200" r="40" fill="#0f0d0b" stroke="#b8955a" stroke-width="3"/><circle cx="200" cy="200" r="22" fill="#ece3cf" stroke="#b8955a" stroke-width="2"/><text x="200" y="202" text-anchor="middle" dominant-baseline="central" font-size="28" fill="#1c1813" font-family="Segoe UI Symbol,Noto Sans Symbols 2,DejaVu Sans,serif">&#9822;&#xFE0E;</text></svg></span></span>` +
      `<svg class="top" viewBox="0 0 400 400" aria-hidden="true"><g class="flap"><path d="M200 31L187 3a14 14 0 1 1 26 0z" fill="#b8955a" stroke="#000" stroke-width="2.2"/><circle cx="200" cy="-2" r="4.300" fill="#141414"/></g></svg>`;
  }

  // Puts the wheel for this deck in el, unless it is already there.
  function set(el, deck) {
    const key = W.CR.slots(deck).join(',');
    if (el.dataset.key === key) return;
    el.dataset.key = key;
    el.classList.remove('won', 'spinning');
    el.innerHTML = draw(deck);
    el._rot = 0;
  }
  function angle(disc) {
    const m = getComputedStyle(disc).transform.match(/matrix\(([^)]+)\)/);
    if (!m) return 0;
    const [a, b] = m[1].split(',').map(Number);
    return (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
  }

  // One turn of the wheel in el that stops on "id" after ms. R is the random source, so that both players see the same spin.
  function turn(el, deck, id, ms, R, then) {
    set(el, deck);
    const ids = W.CR.slots(deck), disc = el.querySelector('.disc'), flap = el.querySelector('.flap'), seg = 360 / ids.length, reduce = calm();
    if (disc.classList.contains('idle')) { el._rot = angle(disc); disc.classList.remove('idle'); }
    el.classList.remove('won'); el.classList.add('spinning');
    for (const x of el.querySelectorAll('.hit')) x.classList.remove('hit');
    const from = el._rot || 0;
    disc.style.transition = 'none'; disc.style.transform = `rotate(${from}deg)`;
    const spots = ids.map((x, k) => (x === id ? k : -1)).filter(k => k >= 0), i = spots.length ? spots[Math.floor(R() * spots.length)] : 0;
    const mid = i * seg + seg / 2 + (R() - 0.5) * seg * 0.6;
    const base = from + 360 * ((ms > 4000 ? 5 : 2) + Math.floor(R() * 3));
    const target = base + ((((-mid - base) % 360) + 360) % 360);
    if (!reduce) {
      requestAnimationFrame(() => requestAnimationFrame(() => { disc.style.transition = `transform ${ms}ms cubic-bezier(.12,.72,.08,1)`; disc.style.transform = `rotate(${target}deg)`; }));
      // every pin that passes pushes the pointer aside, and it springs back
      const endAt = performance.now() + ms + 500;
      let last = null, bend = 0, t0 = performance.now();
      const tick = now => {
        const k = Math.floor(angle(disc) / seg), dt = Math.min(50, now - t0); t0 = now;
        bend *= Math.exp(-dt / 70);
        if (last !== null && k !== last && performance.now() < endAt - 400) { snd('tick'); bend = 24; }
        last = k;
        flap.setAttribute('transform', `rotate(${(-bend).toFixed(1)} 200 -2)`);
        if (now < endAt && disc.isConnected) requestAnimationFrame(tick); else flap.removeAttribute('transform');
      };
      requestAnimationFrame(tick);
    }
    el._rot = target % 360;
    setTimeout(() => {
      disc.style.transition = 'none'; disc.style.transform = `rotate(${target % 360}deg)`;
      el.classList.remove('spinning'); el.classList.add('won');
      const hit = disc.querySelector(`[data-i="${i}"]`); if (hit) hit.classList.add('hit');
      then();
    }, reduce ? 300 : ms + 200);
  }

  /* Confetti that bursts out of the middle of el. */
  function confetti(el) {
    if (calm()) return;
    const r = el.getBoundingClientRect(), c = document.createElement('canvas'), g = c.getContext('2d'), d = Math.min(2, devicePixelRatio || 1);
    c.className = 'confetti'; c.width = innerWidth * d; c.height = innerHeight * d; g.scale(d, d);
    document.body.appendChild(c);
    const COL = ['#b8955a', '#a8262b', '#ece3cf', '#e8d27a', '#161412'], x0 = r.left + r.width / 2, y0 = r.top + r.height / 2;
    const bits = Array.from({ length: 130 }, (_, i) => { const a = Math.random() * Math.PI * 2, v = 260 + Math.random() * 620; return { x: x0, y: y0, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 280, w: 6 + Math.random() * 7, h: 4 + Math.random() * 5, a: Math.random() * 6, s: (Math.random() - 0.5) * 14, c: COL[i % COL.length] }; });
    const t0 = performance.now(), LIFE = 2600;
    let last = t0;
    const step = now => {
      const dt = Math.min(0.04, Math.max(0, now - last) / 1000), age = now - t0; last = now;
      g.clearRect(0, 0, innerWidth, innerHeight);
      g.globalAlpha = Math.min(1, Math.max(0, (LIFE - age) / 600));
      for (const b of bits) {
        b.vy += 900 * dt; b.vx *= 1 - 1.4 * dt; b.vy *= 1 - 0.9 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.s * dt;
        g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.scale(1, Math.abs(Math.cos(b.a * 1.7)) * 0.8 + 0.2); g.fillStyle = b.c; g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); g.restore();
      }
      if (age < LIFE) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    setTimeout(() => c.remove(), LIFE + 200);
  }

  /* The little wheel in the header: click it and it spins. Keep clicking and it falls off. */
  function toy(btn) {
    const svg = btn.querySelector('svg');
    let a = 0, v = 0, heat = 0, on = false, last = 0, gone = false;
    const loop = now => {
      const dt = Math.min(0.04, Math.max(0, now - last) / 1000); last = now;
      a += v * dt; v *= Math.exp(-dt * 0.9); heat = Math.max(0, heat - dt * 1.5);
      const loose = Math.max(0, heat - 3); // it starts to rattle before it goes
      svg.style.transform = `translate(${((Math.random() - 0.5) * loose * 1.6).toFixed(1)}px,${((Math.random() - 0.5) * loose * 1.6).toFixed(1)}px) rotate(${a.toFixed(1)}deg)`;
      if (gone) { on = false; return; }
      if (v > 4 || heat > 0) requestAnimationFrame(loop); else { on = false; v = 0; }
    };
    btn.addEventListener('click', () => {
      if (gone) return;
      snd('tick');
      heat++;
      if (heat > 7.5) { fall(); return; }
      if (calm()) return;
      v = Math.min(2600, v + 520);
      if (!on) { on = true; last = performance.now(); requestAnimationFrame(loop); }
    });
    function fall() {
      gone = true;
      const back = () => { gone = false; heat = 0; v = 0; a = 0; svg.style.transform = ''; svg.style.visibility = ''; btn.classList.remove('back'); void btn.offsetWidth; btn.classList.add('back'); };
      const r = svg.getBoundingClientRect(), f = svg.cloneNode(true), s = r.width;
      svg.style.visibility = 'hidden';
      if (calm()) { setTimeout(back, 2500); return; }
      f.classList.add('fallen'); f.style.width = f.style.height = s + 'px';
      document.body.appendChild(f);
      let x = r.left, y = r.top, vx = 70, vy = -260, w = Math.max(700, v), t = performance.now();
      const end = t + 15000, floor = () => innerHeight - s;
      const step = now => {
        const dt = Math.min(0.04, Math.max(0, now - t) / 1000); t = now;
        vy += 2200 * dt; x += vx * dt; y += vy * dt; a += w * dt;
        if (y >= floor()) {
          y = floor();
          if (vy > 90) { snd('move'); vy *= -0.55; vx += 60; } else vy = 0;
          vx = Math.min(420, vx + 160 * dt); w = vx / (s / 2) * 180 / Math.PI; // it rolls away
        }
        f.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${a.toFixed(1)}deg)`;
        if (x < innerWidth + s && now < end) requestAnimationFrame(step);
        else { f.remove(); setTimeout(back, 1200); }
      };
      requestAnimationFrame(step);
    }
  }

  W.CRWheel = { icon, set, turn, confetti, toy };
})(window);
