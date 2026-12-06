(() => {
  'use strict';

  const canvas = document.getElementById('scene');
  const ctx = canvas.getContext('2d', { alpha: false });
  const themeBtn = document.getElementById('theme-btn');
  const themeNameEl = document.getElementById('theme-name');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const TAU = Math.PI * 2;
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const mix = (a, b, t) => a + (b - a) * t;

  const THEMES = [
    {
      name: '经典彩灯',
      colors: ['#ff4d4d', '#ffc247', '#48d17f', '#4cc9f0', '#ff7ab8'],
      star: '#ffd98a',
      halo: '#ffcf7d',
    },
    {
      name: '极光微光',
      colors: ['#5eead4', '#38bdf8', '#818cf8', '#a7f3d0', '#e879f9'],
      star: '#a5f3fc',
      halo: '#8fe9ff',
    },
    {
      name: '暖冬烛火',
      colors: ['#ffd166', '#ff9f43', '#ff6b6b', '#ffe8a3', '#f78fb3'],
      star: '#ffe4a3',
      halo: '#ffbd70',
    },
    {
      name: '冰晶蓝调',
      colors: ['#f0f9ff', '#bae6fd', '#a5b4fc', '#e0f2fe', '#7dd3fc'],
      star: '#e8f7ff',
      halo: '#bfe7ff',
    },
  ];

  const ORNAMENT_COLORS = [
    '#e63946',
    '#ffb703',
    '#2a9d8f',
    '#3d7eff',
    '#c77dff',
    '#eef2ff',
    '#ff7b9c',
  ];

  let W = 0;
  let H = 0;
  let dpr = 1;
  let scene = null;

  let stars = [];
  let snow = [];
  let lights = [];
  let ornaments = [];
  let sparkles = [];

  let bgLayer = null;
  let treeLayer = null;
  let lightSprites = [];
  let ornamentSprites = [];
  let ornamentGlows = [];
  let starSprite = null;
  let snowSprite = null;

  let themeIndex = 0;
  let starFlash = 0;
  let shootingStar = null;
  let nextShootingAt = 9;
  let elapsed = 0;
  let lastTs = 0;
  let hoverTarget = null;

  /* ------------------------------------------------------------------ */
  /* Helpers                                                             */
  /* ------------------------------------------------------------------ */

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hexToRgb(hex) {
    let h = hex.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgba(hex, a) {
    const [r, g, b] = hexToRgb(hex);
    return `rgba(${r},${g},${b},${a})`;
  }

  function shade(hex, amount) {
    const [r, g, b] = hexToRgb(hex);
    const target = amount >= 0 ? 255 : 0;
    const p = Math.abs(amount);
    return `rgb(${Math.round(mix(r, target, p))},${Math.round(mix(g, target, p))},${Math.round(mix(b, target, p))})`;
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  function makeLayer() {
    const c = makeCanvas(W * dpr, H * dpr);
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return c;
  }

  function roundRectPath(g, x, y, w, h, r) {
    const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    g.beginPath();
    g.moveTo(x + rr, y);
    g.lineTo(x + w - rr, y);
    g.quadraticCurveTo(x + w, y, x + w, y + rr);
    g.lineTo(x + w, y + h - rr);
    g.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    g.lineTo(x + rr, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - rr);
    g.lineTo(x, y + rr);
    g.quadraticCurveTo(x, y, x + rr, y);
    g.closePath();
  }

  function makeGlowSprite(color, size = 64) {
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    const h = size / 2;
    const grd = g.createRadialGradient(h, h, 0, h, h, h);
    grd.addColorStop(0, 'rgba(255,255,255,0.98)');
    grd.addColorStop(0.13, rgba(color, 0.95));
    grd.addColorStop(0.34, rgba(color, 0.34));
    grd.addColorStop(0.68, rgba(color, 0.07));
    grd.addColorStop(1, rgba(color, 0));
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    return c;
  }

  function makeSoftGlow(color, size = 64) {
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    const h = size / 2;
    const grd = g.createRadialGradient(h, h, 0, h, h, h);
    grd.addColorStop(0, rgba(color, 0.5));
    grd.addColorStop(0.4, rgba(color, 0.22));
    grd.addColorStop(1, rgba(color, 0));
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    return c;
  }

  function makeSnowSprite() {
    const size = 48;
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    const h = size / 2;
    const grd = g.createRadialGradient(h, h, 0, h, h, h);
    grd.addColorStop(0, 'rgba(255,255,255,0.95)');
    grd.addColorStop(0.3, 'rgba(226,240,255,0.55)');
    grd.addColorStop(0.65, 'rgba(205,228,255,0.12)');
    grd.addColorStop(1, 'rgba(205,228,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    return c;
  }

  function makeOrnamentSprite(color) {
    const S = 128;
    const C = 64;
    const R = 52;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');

    const ball = g.createRadialGradient(
      C - R * 0.34,
      C - R * 0.4,
      R * 0.06,
      C,
      C,
      R * 1.08
    );
    ball.addColorStop(0, shade(color, 0.62));
    ball.addColorStop(0.24, shade(color, 0.16));
    ball.addColorStop(0.62, color);
    ball.addColorStop(0.88, shade(color, -0.38));
    ball.addColorStop(1, shade(color, -0.62));
    g.fillStyle = ball;
    g.beginPath();
    g.arc(C, C, R, 0, TAU);
    g.fill();

    // soft bounce light around the lower rim
    const rim = g.createRadialGradient(
      C + R * 0.18,
      C + R * 0.32,
      R * 0.25,
      C,
      C,
      R
    );
    rim.addColorStop(0, 'rgba(255,255,255,0)');
    rim.addColorStop(0.72, 'rgba(255,255,255,0)');
    rim.addColorStop(0.92, rgba(ORNAMENT_COLORS[1], 0.22));
    rim.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rim;
    g.beginPath();
    g.arc(C, C, R, 0, TAU);
    g.fill();

    // glossy highlight
    g.save();
    g.translate(C - R * 0.34, C - R * 0.42);
    g.rotate(-0.55);
    g.scale(1, 0.62);
    const hi = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.4);
    hi.addColorStop(0, 'rgba(255,255,255,0.88)');
    hi.addColorStop(0.5, 'rgba(255,255,255,0.28)');
    hi.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hi;
    g.beginPath();
    g.arc(0, 0, R * 0.4, 0, TAU);
    g.fill();
    g.restore();

    // tiny specular dot
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    g.arc(C - R * 0.47, C - R * 0.5, R * 0.085, 0, TAU);
    g.fill();

    return c;
  }

  function buildSprites() {
    const theme = THEMES[themeIndex];
    lightSprites = theme.colors.map((c) => makeGlowSprite(c));
    starSprite = makeGlowSprite(theme.star, 256);
    if (!snowSprite) snowSprite = makeSnowSprite();
    if (!ornamentSprites.length) {
      ornamentSprites = ORNAMENT_COLORS.map((c) => makeOrnamentSprite(c));
      ornamentGlows = ORNAMENT_COLORS.map((c) => makeSoftGlow(c, 64));
    }
  }

  /* ------------------------------------------------------------------ */
  /* Layout                                                              */
  /* ------------------------------------------------------------------ */

  function computeLayout() {
    const minSide = Math.min(W, H);
    const cx = W * 0.5;
    const narrow = W < 820;
    const bottomGap = narrow
      ? clamp(H * 0.17, 104, 160)
      : clamp(H * 0.115, 82, 132);
    const heroH = document.querySelector('.hero')
      ? document.querySelector('.hero').offsetHeight
      : 110;
    const controlsEl = document.querySelector('.controls');
    let controlsTop = H - 100;
    if (controlsEl) {
      const bottomOffset = parseFloat(getComputedStyle(controlsEl).bottom) || 14;
      controlsTop = H - bottomOffset - controlsEl.offsetHeight;
    }
    const groundY = Math.min(H - bottomGap, controlsTop - 36);
    const starTarget = heroH + 58;
    const available = Math.max(180, (groundY - starTarget) / 1.01);
    const treeH = Math.min(H * 0.65, W * 1.28, available);
    const treeW = treeH * 0.64;
    const baseY = groundY - treeH * 0.006;

    const tiers = [];
    const tierH = treeH * 0.32;
    const gap = treeH * 0.158;
    for (let i = 0; i < 5; i++) {
      const bottom = baseY - i * gap;
      const half = (treeW * 0.5) * Math.pow(1 - i / 5.25, 1.15);
      tiers.push({
        index: i,
        apex: bottom - tierH,
        bottom,
        half,
      });
    }

    const treeTop = tiers[4].apex;
    const starR = clamp(treeW * 0.062, 11, 27);

    const moonR = clamp(minSide * 0.038, 16, 44);

    const giftDefs = [
      { dx: -0.62, dy: 6, w: 0.235, h: 0.15, color: '#8b2e3f', ribbon: '#edc76d', rot: -0.07 },
      { dx: 0.64, dy: 9, w: 0.185, h: 0.112, color: '#206b58', ribbon: '#f1d7a4', rot: 0.06 },
      { dx: 0.4, dy: 18, w: 0.14, h: 0.086, color: '#2c4a7a', ribbon: '#e8b86a', rot: -0.04 },
      { dx: -0.37, dy: 20, w: 0.128, h: 0.076, color: '#7b2f63', ribbon: '#f2cf87', rot: 0.08 },
    ];

    scene = {
      cx,
      W,
      H,
      groundY,
      baseY,
      treeH,
      treeW,
      treeTop,
      tiers,
      span: baseY - treeTop,
      star: { x: cx, y: treeTop - treeH * 0.052, r: starR },
      moon: {
        x: W * 0.82,
        y: H * 0.165,
        r: moonR,
      },
      unit: clamp(Math.min(W / 430, H / 790), 0.68, 1.5),
      gifts: giftDefs.map((g) => ({
        ...g,
        x: cx + g.dx * treeW,
        y: groundY + g.dy,
        w: g.w * treeW,
        h: g.h * treeW,
      })),
    };
  }

  function halfWidthAt(y) {
    if (!scene) return 0;
    let best = 0;
    const tiers = scene.tiers;
    for (let i = 0; i < tiers.length; i++) {
      const tier = tiers[i];
      if (y >= tier.apex && y <= tier.bottom + scene.treeH * 0.012) {
        const t = clamp((y - tier.apex) / (tier.bottom - tier.apex), 0, 1);
        const w = tier.half * Math.pow(t, 0.9);
        if (w > best) best = w;
      }
    }
    return best;
  }

  /* ------------------------------------------------------------------ */
  /* Background                                                          */
  /* ------------------------------------------------------------------ */

  function drawFarPine(g, x, base, h) {
    g.fillStyle = 'rgba(5,16,27,0.94)';
    g.fillRect(x - h * 0.013, base - h * 0.12, h * 0.026, h * 0.14);
    for (let i = 0; i < 3; i++) {
      const y = base - h * 0.1 - i * h * 0.23;
      const half = h * 0.33 * (1 - i * 0.23);
      const top = y - h * 0.44;
      g.beginPath();
      g.moveTo(x, top);
      g.quadraticCurveTo(x + half * 0.3, top + h * 0.26, x + half, y);
      g.quadraticCurveTo(x, y + h * 0.045, x - half, y);
      g.quadraticCurveTo(x - half * 0.3, top + h * 0.26, x, top);
      g.closePath();
      g.fill();

      g.strokeStyle = 'rgba(178,210,240,0.16)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x - half, y);
      g.quadraticCurveTo(x, y + h * 0.045, x + half, y);
      g.stroke();
    }
  }

  function buildBackground() {
    bgLayer = makeLayer();
    const g = bgLayer.getContext('2d');
    const { cx, groundY, treeW, treeH, baseY, moon } = scene;

    // Night sky
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#02040d');
    sky.addColorStop(0.3, '#061229');
    sky.addColorStop(0.55, '#091f3a');
    sky.addColorStop(0.74, '#0d2a47');
    sky.addColorStop(0.88, '#0b2138');
    sky.addColorStop(1, '#071323');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);

    // Soft nebula / aurora washes
    g.save();
    g.translate(W * 0.18, H * 0.24);
    g.scale(1.9, 0.85);
    let neb = g.createRadialGradient(0, 0, 0, 0, 0, W * 0.34);
    neb.addColorStop(0, 'rgba(91,66,176,0.15)');
    neb.addColorStop(0.45, 'rgba(74,58,150,0.07)');
    neb.addColorStop(1, 'rgba(74,58,150,0)');
    g.fillStyle = neb;
    g.beginPath();
    g.arc(0, 0, W * 0.34, 0, TAU);
    g.fill();
    g.restore();

    g.save();
    g.translate(W * 0.84, H * 0.32);
    g.scale(1.6, 0.8);
    neb = g.createRadialGradient(0, 0, 0, 0, 0, W * 0.3);
    neb.addColorStop(0, 'rgba(24,132,150,0.1)');
    neb.addColorStop(0.5, 'rgba(24,132,150,0.04)');
    neb.addColorStop(1, 'rgba(24,132,150,0)');
    g.fillStyle = neb;
    g.beginPath();
    g.arc(0, 0, W * 0.3, 0, TAU);
    g.fill();
    g.restore();

    // Warm halo behind the tree crown
    const behind = g.createRadialGradient(
      cx,
      scene.treeTop + treeH * 0.18,
      0,
      cx,
      scene.treeTop + treeH * 0.18,
      treeH * 0.62
    );
    behind.addColorStop(0, 'rgba(255,196,110,0.12)');
    behind.addColorStop(0.5, 'rgba(255,170,90,0.04)');
    behind.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = behind;
    g.fillRect(
      cx - treeH * 0.7,
      scene.treeTop - treeH * 0.5,
      treeH * 1.4,
      treeH * 1.4
    );

    // Moon and halo
    g.save();
    const halo = g.createRadialGradient(moon.x, moon.y, moon.r * 0.5, moon.x, moon.y, moon.r * 7.5);
    halo.addColorStop(0, 'rgba(255,241,205,0.22)');
    halo.addColorStop(0.22, 'rgba(255,228,174,0.1)');
    halo.addColorStop(0.6, 'rgba(255,220,160,0.025)');
    halo.addColorStop(1, 'rgba(255,220,160,0)');
    g.fillStyle = halo;
    g.fillRect(moon.x - moon.r * 7.5, moon.y - moon.r * 7.5, moon.r * 15, moon.r * 15);

    const disc = g.createLinearGradient(
      moon.x - moon.r,
      moon.y - moon.r,
      moon.x + moon.r,
      moon.y + moon.r
    );
    disc.addColorStop(0, '#fffdf4');
    disc.addColorStop(0.55, '#f6ecd2');
    disc.addColorStop(1, '#d9c69e');
    g.fillStyle = disc;
    g.beginPath();
    g.arc(moon.x, moon.y, moon.r, 0, TAU);
    g.fill();

    g.fillStyle = 'rgba(150,128,92,0.11)';
    const craters = [
      [-0.3, -0.18, 0.2],
      [0.16, 0.26, 0.14],
      [0.34, -0.3, 0.09],
      [-0.42, 0.32, 0.08],
    ];
    for (const [dx, dy, cr] of craters) {
      g.beginPath();
      g.arc(moon.x + dx * moon.r, moon.y + dy * moon.r, cr * moon.r, 0, TAU);
      g.fill();
    }

    const moonShade = g.createRadialGradient(
      moon.x - moon.r * 0.3,
      moon.y - moon.r * 0.35,
      moon.r * 0.2,
      moon.x,
      moon.y,
      moon.r
    );
    moonShade.addColorStop(0, 'rgba(255,255,255,0)');
    moonShade.addColorStop(0.78, 'rgba(120,98,66,0)');
    moonShade.addColorStop(1, 'rgba(80,62,38,0.22)');
    g.fillStyle = moonShade;
    g.beginPath();
    g.arc(moon.x, moon.y, moon.r, 0, TAU);
    g.fill();
    g.restore();

    // Distant hills
    g.beginPath();
    g.moveTo(0, H * 0.745);
    g.bezierCurveTo(W * 0.16, H * 0.7, W * 0.31, H * 0.8, W * 0.5, H * 0.76);
    g.bezierCurveTo(W * 0.69, H * 0.715, W * 0.84, H * 0.79, W, H * 0.75);
    g.lineTo(W, H);
    g.lineTo(0, H);
    g.closePath();
    const farHill = g.createLinearGradient(0, H * 0.7, 0, H * 0.9);
    farHill.addColorStop(0, '#0a1a30');
    farHill.addColorStop(1, '#06111f');
    g.fillStyle = farHill;
    g.fill();

    g.beginPath();
    g.moveTo(0, H * 0.815);
    g.bezierCurveTo(W * 0.18, H * 0.785, W * 0.35, H * 0.84, W * 0.53, H * 0.815);
    g.bezierCurveTo(W * 0.7, H * 0.79, W * 0.85, H * 0.845, W, H * 0.81);
    g.lineTo(W, H);
    g.lineTo(0, H);
    g.closePath();
    const midHill = g.createLinearGradient(0, H * 0.78, 0, H * 0.94);
    midHill.addColorStop(0, '#102942');
    midHill.addColorStop(1, '#09182b');
    g.fillStyle = midHill;
    g.fill();

    // Distant pines on both sides
    const pineData = [
      [0.035, 0.115],
      [0.095, 0.085],
      [0.155, 0.14],
      [0.215, 0.07],
      [0.785, 0.075],
      [0.85, 0.13],
      [0.91, 0.09],
      [0.965, 0.12],
    ];
    for (const [px, ph] of pineData) {
      drawFarPine(g, W * px, groundY - H * 0.012, H * ph);
    }

    // Snow field
    const snowTop = groundY - H * 0.014;
    g.beginPath();
    g.moveTo(0, snowTop + 12);
    g.bezierCurveTo(W * 0.18, snowTop - 12, W * 0.34, snowTop + 10, W * 0.5, snowTop - 3);
    g.bezierCurveTo(W * 0.66, snowTop - 16, W * 0.81, snowTop + 12, W, snowTop - 5);
    g.lineTo(W, H);
    g.lineTo(0, H);
    g.closePath();
    const snowGrad = g.createLinearGradient(0, snowTop, 0, H);
    snowGrad.addColorStop(0, '#2c4f6d');
    snowGrad.addColorStop(0.22, '#1c3954');
    snowGrad.addColorStop(0.62, '#102337');
    snowGrad.addColorStop(1, '#08131f');
    g.fillStyle = snowGrad;
    g.fill();

    // Snow rim light
    g.strokeStyle = 'rgba(186,220,255,0.22)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, snowTop + 12);
    g.bezierCurveTo(W * 0.18, snowTop - 12, W * 0.34, snowTop + 10, W * 0.5, snowTop - 3);
    g.bezierCurveTo(W * 0.66, snowTop - 16, W * 0.81, snowTop + 12, W, snowTop - 5);
    g.stroke();

    // Light pool under the tree
    g.save();
    g.translate(cx, groundY + H * 0.025);
    g.scale(1, 0.3);
    const pool = g.createRadialGradient(0, 0, 0, 0, 0, treeW * 1.25);
    pool.addColorStop(0, 'rgba(255,205,130,0.16)');
    pool.addColorStop(0.45, 'rgba(255,190,110,0.07)');
    pool.addColorStop(1, 'rgba(255,190,110,0)');
    g.fillStyle = pool;
    g.beginPath();
    g.arc(0, 0, treeW * 1.25, 0, TAU);
    g.fill();
    g.restore();

    // Subtle cool sheen on the snow
    g.save();
    g.translate(W * 0.72, groundY + H * 0.06);
    g.scale(2.1, 0.35);
    const sheen = g.createRadialGradient(0, 0, 0, 0, 0, W * 0.24);
    sheen.addColorStop(0, 'rgba(155,200,255,0.06)');
    sheen.addColorStop(1, 'rgba(155,200,255,0)');
    g.fillStyle = sheen;
    g.beginPath();
    g.arc(0, 0, W * 0.24, 0, TAU);
    g.fill();
    g.restore();

    // Tree shadow on snow
    g.save();
    g.translate(cx, baseY + H * 0.012);
    g.scale(1, 0.24);
    const shadow = g.createRadialGradient(0, 0, 0, 0, 0, treeW * 0.66);
    shadow.addColorStop(0, 'rgba(1,5,12,0.6)');
    shadow.addColorStop(0.55, 'rgba(1,5,12,0.28)');
    shadow.addColorStop(1, 'rgba(1,5,12,0)');
    g.fillStyle = shadow;
    g.beginPath();
    g.arc(0, 0, treeW * 0.66, 0, TAU);
    g.fill();
    g.restore();

    // Sparkling snow grains
    const rng = mulberry32(77123);
    const grains = clamp(Math.round(W * H * 0.00022), 60, 220);
    for (let i = 0; i < grains; i++) {
      const x = rng() * W;
      const y = snowTop + 6 + rng() * (H - snowTop - 6);
      const a = 0.05 + rng() * 0.16;
      g.fillStyle = `rgba(210,235,255,${a})`;
      g.beginPath();
      g.arc(x, y, 0.4 + rng() * 1.2, 0, TAU);
      g.fill();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Tree                                                                */
  /* ------------------------------------------------------------------ */

  function tierPath(g, tier) {
    const { cx } = scene;
    const { apex, bottom, half } = tier;
    const height = bottom - apex;
    const n = tier.index === 0 || tier.index === 1 ? 5 : tier.index === 2 ? 4 : 3;
    const seg = (half * 2) / n;
    const sag = height * 0.075;

    g.beginPath();
    g.moveTo(cx, apex);
    g.bezierCurveTo(
      cx + half * 0.2,
      apex + height * 0.36,
      cx + half * 0.9,
      apex + height * 0.8,
      cx + half,
      bottom
    );

    let x = cx + half;
    for (let k = 0; k < n; k++) {
      const nx = x - seg;
      const dip = sag * (0.78 + 0.22 * Math.sin(k * 2.2 + tier.index * 1.7));
      g.quadraticCurveTo(x - seg * 0.5, bottom + dip, nx, bottom);
      x = nx;
    }

    g.bezierCurveTo(
      cx - half * 0.9,
      apex + height * 0.8,
      cx - half * 0.2,
      apex + height * 0.36,
      cx,
      apex
    );
    g.closePath();
    return { n, seg, sag };
  }

  function scallopOutline(g, tier, n, seg, sag) {
    const { cx } = scene;
    const { bottom, half } = tier;
    g.beginPath();
    let x = cx + half;
    g.moveTo(x, bottom);
    for (let k = 0; k < n; k++) {
      const nx = x - seg;
      const dip = sag * (0.78 + 0.22 * Math.sin(k * 2.2 + tier.index * 1.7));
      g.quadraticCurveTo(x - seg * 0.5, bottom + dip, nx, bottom);
      x = nx;
    }
  }

  function cubicPoint(p0, p1, p2, p3, t) {
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const d = t * t * t;
    return {
      x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
      y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
    };
  }

  function drawNeedleTexture(g, tier, rng) {
    const { cx } = scene;
    const h = tier.bottom - tier.apex;
    const count = clamp(Math.round((tier.half * h) / 32), 90, 1250);
    const greens = [
      ['#3aa674', 0.16],
      ['#2b8a5e', 0.18],
      ['#176044', 0.22],
      ['#0a3a2b', 0.24],
      ['#062a20', 0.2],
      ['#57c48c', 0.08],
    ];

    g.save();
    tierPath(g, tier);
    g.clip();
    g.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const x = cx + (rng() * 2 - 1) * tier.half;
      const y = tier.apex + rng() * h;
      const pick = greens[Math.floor(rng() * greens.length)];
      const len = 1.5 + rng() * 5.2;
      const angle = (rng() < 0.5 ? -1 : 1) * (0.15 + rng() * 1.05);
      g.strokeStyle = rgba(pick[0], pick[1] * (0.55 + rng() * 0.7));
      g.lineWidth = 0.55 + rng() * 0.9;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len * 0.82 + 0.6);
      g.stroke();
    }

    // a few darker branch shadows and lighter branch crests
    for (let b = 0; b < 3; b++) {
      const u = 0.58 + b * 0.135;
      const y = tier.apex + h * u;
      const w = tier.half * Math.pow(u, 0.9) * 0.96;
      if (w < 5) continue;
      g.beginPath();
      g.moveTo(cx - w, y);
      for (let k = 0; k < 4; k++) {
        const x0 = cx - w + (2 * w * k) / 4;
        const x1 = cx - w + (2 * w * (k + 1)) / 4;
        g.quadraticCurveTo((x0 + x1) / 2, y + 2.5 + rng() * 4, x1, y);
      }
      g.strokeStyle = 'rgba(3,28,20,0.16)';
      g.lineWidth = clamp(scene.treeH * 0.005, 1.5, 4);
      g.stroke();

      g.beginPath();
      g.moveTo(cx - w, y - 2);
      for (let k = 0; k < 4; k++) {
        const x0 = cx - w + (2 * w * k) / 4;
        const x1 = cx - w + (2 * w * (k + 1)) / 4;
        g.quadraticCurveTo((x0 + x1) / 2, y - 2 + 2 + rng() * 3, x1, y - 2);
      }
      g.strokeStyle = 'rgba(112,206,154,0.09)';
      g.lineWidth = 1.1;
      g.stroke();
    }
    g.restore();
  }

  function drawTierEdgeFuzz(g, tier, rng) {
    const { cx } = scene;
    const h = tier.bottom - tier.apex;
    g.lineCap = 'round';
    for (const side of [-1, 1]) {
      const p0 = { x: cx, y: tier.apex };
      const p1 = { x: cx + side * tier.half * 0.2, y: tier.apex + h * 0.36 };
      const p2 = { x: cx + side * tier.half * 0.9, y: tier.apex + h * 0.8 };
      const p3 = { x: cx + side * tier.half, y: tier.bottom };
      for (let i = 0; i < 22; i++) {
        const t = 0.42 + (i / 22) * 0.58;
        const pt = cubicPoint(p0, p1, p2, p3, t);
        const len = (2 + rng() * 7) * clamp(scene.unit, 0.8, 1.3);
        const angle =
          side > 0
            ? 0.25 + rng() * 0.75
            : Math.PI - 0.25 - rng() * 0.75;
        g.strokeStyle =
          rng() < 0.3 ? 'rgba(78,184,130,0.4)' : 'rgba(5,38,28,0.72)';
        g.lineWidth = 0.8 + rng() * 0.9;
        g.beginPath();
        g.moveTo(pt.x, pt.y);
        g.lineTo(pt.x + Math.cos(angle) * len, pt.y + Math.sin(angle) * len);
        g.stroke();
      }
    }
  }

  function buildTreeLayer() {
    treeLayer = makeLayer();
    const g = treeLayer.getContext('2d');
    const { cx, tiers, treeW, treeH, baseY, treeTop } = scene;

    // Trunk
    const trunkW = treeW * 0.105;
    const trunkTop = baseY - treeH * 0.1;
    const trunkBottom = baseY + treeH * 0.045;
    const trunkGrad = g.createLinearGradient(cx - trunkW / 2, 0, cx + trunkW / 2, 0);
    trunkGrad.addColorStop(0, '#2b1a10');
    trunkGrad.addColorStop(0.45, '#5b3b24');
    trunkGrad.addColorStop(0.72, '#432a19');
    trunkGrad.addColorStop(1, '#1c100a');
    g.fillStyle = trunkGrad;
    roundRectPath(g, cx - trunkW / 2, trunkTop, trunkW, trunkBottom - trunkTop, trunkW * 0.18);
    g.fill();

    // Bark grain
    g.strokeStyle = 'rgba(20,10,5,0.35)';
    g.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const x = cx - trunkW * 0.28 + i * trunkW * 0.28;
      g.beginPath();
      g.moveTo(x, trunkTop + 4);
      g.lineTo(x + (i - 1) * 2, trunkBottom);
      g.stroke();
    }

    // Stacked branch tiers
    for (let i = 0; i < tiers.length; i++) {
      const tier = tiers[i];
      const height = tier.bottom - tier.apex;
      const tierGrad = g.createLinearGradient(0, tier.apex, 0, tier.bottom);
      const lift = i * 0.02;
      tierGrad.addColorStop(0, shade('#1d6f4c', 0.02 + lift));
      tierGrad.addColorStop(0.5, shade('#12513a', 0.02 + lift));
      tierGrad.addColorStop(1, shade('#08281f', 0.02 + lift));

      const info = tierPath(g, tier);
      g.fillStyle = tierGrad;
      g.fill();

      const rng = mulberry32(9001 + i * 411);
      drawNeedleTexture(g, tier, rng);
      drawTierEdgeFuzz(g, tier, rng);

      // needle fringe along the scalloped edge
      const { n, seg, sag } = info;
      g.lineCap = 'round';
      let x = cx + tier.half;
      for (let k = 0; k < n; k++) {
        const nx = x - seg;
        const dip = sag * (0.78 + 0.22 * Math.sin(k * 2.2 + i * 1.7));
        const p0x = x;
        const p0y = tier.bottom;
        const p1x = x - seg * 0.5;
        const p1y = tier.bottom + dip;
        const p2x = nx;
        const p2y = tier.bottom;
        for (let s = 1; s <= 7; s++) {
          const u = s / 8;
          const px = (1 - u) * (1 - u) * p0x + 2 * (1 - u) * u * p1x + u * u * p2x;
          const py = (1 - u) * (1 - u) * p0y + 2 * (1 - u) * u * p1y + u * u * p2y;
          const strands = rng() < 0.55 ? 2 : 1;
          for (let q = 0; q < strands; q++) {
            const ang = Math.PI / 2 + (u - 0.5) * 0.85 + (rng() - 0.5) * 0.6;
            const len = (2.5 + rng() * 7) * clamp(scene.unit, 0.8, 1.35);
            g.strokeStyle =
              rng() < 0.32
                ? 'rgba(74,170,120,0.34)'
                : 'rgba(6,38,28,0.7)';
            g.lineWidth = 0.9 + rng() * 0.7;
            g.beginPath();
            g.moveTo(px, py - 0.5);
            g.lineTo(px + Math.cos(ang) * len * 0.28, py + Math.sin(ang) * len);
            g.stroke();
          }
        }
        x = nx;
      }

      // snow on branch edges
      scallopOutline(g, tier, n, seg, sag);
      g.strokeStyle = 'rgba(201,231,255,0.44)';
      g.lineWidth = clamp(treeH * 0.0075, 1.8, 4.8);
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.stroke();

      g.strokeStyle = 'rgba(255,255,255,0.4)';
      g.lineWidth = Math.max(0.9, g.lineWidth * 0.3);
      g.stroke();

      // little snow clumps at the scallop valleys
      let sx = cx + tier.half;
      for (let k = 0; k < n; k++) {
        const nx = sx - seg;
        const dip = sag * (0.78 + 0.22 * Math.sin(k * 2.2 + i * 1.7));
        const mx = sx - seg * 0.5;
        const my = tier.bottom + dip;
        g.fillStyle = 'rgba(230,246,255,0.55)';
        g.beginPath();
        g.ellipse(mx, my - 0.5, seg * 0.12, 1.8 + rng() * 1.5, 0, 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.32)';
        g.beginPath();
        g.ellipse(mx - seg * 0.04, my - 0.2, seg * 0.05, 1 + rng() * 0.7, 0, 0, TAU);
        g.fill();
        sx = nx;
      }
    }

    // Faint snow dusting clipped to the foliage
    const dustRng = mulberry32(5150);
    for (const tier of tiers) {
      g.save();
      tierPath(g, tier);
      g.clip();
      const dots = clamp(Math.round(tier.half * 1.1), 14, 70);
      for (let i = 0; i < dots; i++) {
        const x = cx + (dustRng() * 2 - 1) * tier.half;
        const y = tier.apex + dustRng() * (tier.bottom - tier.apex);
        g.fillStyle = `rgba(226,244,255,${0.04 + dustRng() * 0.16})`;
        g.beginPath();
        g.arc(x, y, 0.5 + dustRng() * 1.5, 0, TAU);
        g.fill();
      }
      g.restore();
    }

    // A few snow specks near the crown
    const crownDots = mulberry32(606);
    for (let i = 0; i < 4; i++) {
      const cy = treeTop + treeH * (0.022 + crownDots() * 0.05);
      const spread = treeW * 0.004 + (cy - treeTop) * 0.035;
      g.fillStyle = `rgba(235,249,255,${0.35 + crownDots() * 0.35})`;
      g.beginPath();
      g.ellipse(
        cx + (crownDots() * 2 - 1) * spread,
        cy,
        1 + crownDots() * 1.8,
        0.8 + crownDots() * 1.1,
        0,
        0,
        TAU
      );
      g.fill();
    }

    // Moonlit sheen from the upper right
    g.globalCompositeOperation = 'source-atop';
    const sheen = g.createRadialGradient(
      cx + treeW * 0.22,
      treeTop + treeH * 0.22,
      0,
      cx + treeW * 0.22,
      treeTop + treeH * 0.22,
      treeH * 0.8
    );
    sheen.addColorStop(0, 'rgba(122,222,166,0.16)');
    sheen.addColorStop(0.5, 'rgba(54,140,98,0.05)');
    sheen.addColorStop(1, 'rgba(0,8,6,0.05)');
    g.fillStyle = sheen;
    g.fillRect(cx - treeW, treeTop - treeH * 0.1, treeW * 2, treeH * 1.2);

    const topGlow = g.createRadialGradient(
      cx,
      treeTop + treeH * 0.045,
      0,
      cx,
      treeTop + treeH * 0.045,
      treeH * 0.42
    );
    topGlow.addColorStop(0, 'rgba(255,231,172,0.22)');
    topGlow.addColorStop(0.4, 'rgba(255,214,140,0.07)');
    topGlow.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = topGlow;
    g.fillRect(cx - treeW, treeTop - treeH * 0.1, treeW * 2, treeH * 1.2);

    const sideShade = g.createLinearGradient(cx - treeW * 0.5, 0, cx + treeW * 0.5, 0);
    sideShade.addColorStop(0, 'rgba(0,10,8,0.28)');
    sideShade.addColorStop(0.42, 'rgba(0,10,8,0)');
    sideShade.addColorStop(1, 'rgba(255,235,190,0.045)');
    g.fillStyle = sideShade;
    g.fillRect(cx - treeW, treeTop - treeH * 0.1, treeW * 2, treeH * 1.2);
    g.globalCompositeOperation = 'source-over';
  }

  /* ------------------------------------------------------------------ */
  /* Lights, ornaments, gifts                                            */
  /* ------------------------------------------------------------------ */

  function buildLights() {
    lights = [];
    const rng = mulberry32(20261225);
    const count = clamp(Math.round(scene.treeH / 4.9), 78, 142);
    const paletteCount = THEMES[0].colors.length;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const y = scene.treeTop + scene.span * (0.035 + 0.89 * t);
      const half = Math.max(2, halfWidthAt(y) * 0.86);
      const angle = t * TAU * 5.15 + 0.65;
      const depth = Math.cos(angle);
      const x = scene.cx + Math.sin(angle) * half + (rng() - 0.5) * 2.2;
      const warmth = rng();
      lights.push({
        x,
        y: y + (rng() - 0.5) * 2,
        slot: Math.floor(rng() * paletteCount),
        phase: rng() * TAU,
        speed: 1.1 + rng() * 1.9,
        size:
          clamp(scene.treeW * 0.0072, 1.5, 3.5) *
          (0.8 + warmth * 0.7),
        front: depth >= 0 ? 1 : 0.48,
      });
    }
  }

  const INITIAL_ORNAMENTS = [
    [-0.56, 0.17, 1, 1.02],
    [0.5, 0.26, 0, 1.15],
    [-0.64, 0.36, 3, 0.9],
    [0.34, 0.45, 2, 1.08],
    [-0.28, 0.52, 4, 0.94],
    [0.62, 0.58, 1, 0.86],
    [-0.15, 0.65, 5, 1.0],
    [0.5, 0.72, 0, 1.12],
    [-0.66, 0.78, 2, 0.92],
    [0.16, 0.82, 3, 0.88],
    [-0.34, 0.86, 6, 1.05],
  ];

  function seedInitialOrnaments() {
    const rng = mulberry32(31415);
    ornaments = INITIAL_ORNAMENTS.map(([u, t, color, size], i) => ({
      u,
      t,
      color,
      rFrac: 0.0195 * size,
      phase: rng() * TAU,
      swaySpeed: 0.6 + rng() * 0.7,
      original: true,
      born: 0,
      settle: 1,
    }));
  }

  function addOrnament(x, y, isUser = true) {
    if (!scene) return;
    const t = clamp((y - scene.treeTop) / scene.span, 0.07, 0.9);
    const yy = scene.treeTop + t * scene.span;
    const half = Math.max(4, halfWidthAt(yy));
    const u = clamp((x - scene.cx) / half, -0.82, 0.82);
    const color = Math.floor(Math.random() * ORNAMENT_COLORS.length);
    const size = 0.85 + Math.random() * 0.55;
    const rFrac = 0.0195 * size;

    if (ornaments.length > 46) {
      const idx = ornaments.findIndex((o) => !o.original);
      ornaments.splice(idx >= 0 ? idx : 0, 1);
    }

    ornaments.push({
      u,
      t,
      color,
      rFrac,
      phase: Math.random() * TAU,
      swaySpeed: 0.7 + Math.random() * 0.9,
      original: false,
      born: elapsed,
      settle: 0,
    });

    if (isUser) {
      const px = scene.cx + u * half;
      burst(px, yy, ORNAMENT_COLORS[color], 16, 0.75);
    }
  }

  function drawLights(t) {
    const theme = THEMES[themeIndex];
    const g = ctx;
    for (let i = 0; i < lights.length; i++) {
      const light = lights[i];
      const color = theme.colors[light.slot % theme.colors.length];
      const sprite = lightSprites[light.slot % lightSprites.length];
      if (!sprite) continue;
      const wave = 0.5 + 0.5 * Math.sin(t * light.speed + light.phase);
      const twinkle = 0.5 + 0.5 * wave * wave;
      const alpha = twinkle * light.front;
      const r = light.size;

      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.62 * alpha;
      const gs = r * (12 + wave * 5);
      g.drawImage(sprite, light.x - gs / 2, light.y - gs / 2, gs, gs);

      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = alpha;
      g.fillStyle = color;
      g.beginPath();
      g.arc(light.x, light.y, r, 0, TAU);
      g.fill();

      g.globalAlpha = alpha * 0.95;
      g.fillStyle = 'rgba(255,255,255,0.95)';
      g.beginPath();
      g.arc(light.x - r * 0.25, light.y - r * 0.28, r * 0.46, 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  function drawOrnaments(t) {
    const g = ctx;
    for (let i = 0; i < ornaments.length; i++) {
      const o = ornaments[i];
      const y = scene.treeTop + o.t * scene.span;
      const half = Math.max(4, halfWidthAt(y));
      const x = scene.cx + o.u * half;
      const r = o.rFrac * scene.treeH;
      const len = r * 2.35 + 5;
      const settle = o.settle < 1 ? 1 - Math.pow(1 - clamp((elapsed - o.born) / 0.5, 0, 1), 3) : 1;
      const sway =
        Math.sin(t * o.swaySpeed + o.phase) * 0.035 * (o.original ? 1 : settle);

      g.save();
      g.translate(x, y);
      g.rotate(sway);
      g.lineCap = 'round';

      // hanging thread
      g.strokeStyle = 'rgba(214,232,255,0.34)';
      g.lineWidth = Math.max(0.7, r * 0.07);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, len - r * 0.92);
      g.stroke();

      // little gold cap and ring
      g.strokeStyle = 'rgba(255,225,150,0.75)';
      g.lineWidth = Math.max(0.8, r * 0.09);
      g.beginPath();
      g.arc(0, len - r * 1.03, r * 0.15, Math.PI * 0.15, Math.PI * 1.05);
      g.stroke();

      const capGrad = g.createLinearGradient(-r * 0.24, 0, r * 0.24, 0);
      capGrad.addColorStop(0, '#a8792e');
      capGrad.addColorStop(0.45, '#f4d68d');
      capGrad.addColorStop(1, '#9a6a24');
      g.fillStyle = capGrad;
      roundRectPath(g, -r * 0.23, len - r * 0.98, r * 0.46, r * 0.3, r * 0.07);
      g.fill();

      // soft colored bloom
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.28 + 0.08 * Math.sin(t * 0.9 + o.phase);
      const glow = ornamentGlows[o.color];
      const gs = r * 5.6;
      g.drawImage(glow, -gs / 2, len - gs / 2, gs, gs);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';

      // glass ball
      const sprite = ornamentSprites[o.color];
      const halfImg = (r * 64) / 52;
      g.drawImage(sprite, -halfImg, len - halfImg, halfImg * 2, halfImg * 2);

      g.restore();
    }
  }

  function drawGifts() {
    const g = ctx;
    for (const gift of scene.gifts) {
      const { x, y, w, h, color, ribbon, rot } = gift;
      g.save();
      g.translate(x, y);
      g.rotate(rot);

      // shadow
      g.save();
      g.scale(1, 0.22);
      const sh = g.createRadialGradient(0, 6, 0, 0, 6, w * 0.78);
      sh.addColorStop(0, 'rgba(0,3,8,0.55)');
      sh.addColorStop(1, 'rgba(0,3,8,0)');
      g.fillStyle = sh;
      g.beginPath();
      g.arc(0, 6, w * 0.78, 0, TAU);
      g.fill();
      g.restore();

      const depth = h * 0.32;
      const offX = w * 0.13;

      // top face
      g.beginPath();
      g.moveTo(-w / 2, -h);
      g.lineTo(-w / 2 + offX, -h - depth);
      g.lineTo(w / 2 + offX, -h - depth);
      g.lineTo(w / 2, -h);
      g.closePath();
      const topGrad = g.createLinearGradient(0, -h - depth, 0, -h);
      topGrad.addColorStop(0, shade(color, 0.3));
      topGrad.addColorStop(1, shade(color, 0.08));
      g.fillStyle = topGrad;
      g.fill();

      // right side
      g.beginPath();
      g.moveTo(w / 2, -h);
      g.lineTo(w / 2 + offX, -h - depth);
      g.lineTo(w / 2 + offX, -depth);
      g.lineTo(w / 2, 0);
      g.closePath();
      g.fillStyle = shade(color, -0.34);
      g.fill();

      // front face
      const frontGrad = g.createLinearGradient(-w / 2, -h, w / 2, 0);
      frontGrad.addColorStop(0, shade(color, 0.1));
      frontGrad.addColorStop(0.55, color);
      frontGrad.addColorStop(1, shade(color, -0.25));
      g.fillStyle = frontGrad;
      roundRectPath(g, -w / 2, -h, w, h, Math.min(4, w * 0.06));
      g.fill();

      // ribbons
      const vw = Math.max(3, w * 0.115);
      const ribbonGrad = g.createLinearGradient(-vw / 2, 0, vw / 2, 0);
      ribbonGrad.addColorStop(0, shade(ribbon, -0.18));
      ribbonGrad.addColorStop(0.4, shade(ribbon, 0.28));
      ribbonGrad.addColorStop(1, shade(ribbon, -0.1));
      g.fillStyle = ribbonGrad;
      g.fillRect(-vw / 2, -h, vw, h);
      g.fillRect(-w / 2, -h * 0.52, w, h * 0.085);

      // ribbon across the top face
      g.beginPath();
      g.moveTo(-vw / 2, -h);
      g.lineTo(-vw / 2 + offX, -h - depth);
      g.lineTo(vw / 2 + offX, -h - depth);
      g.lineTo(vw / 2, -h);
      g.closePath();
      g.fillStyle = shade(ribbon, 0.1);
      g.fill();

      // bow
      g.save();
      g.translate(offX * 0.5, -h - depth * 0.8);
      g.fillStyle = ribbon;
      g.strokeStyle = shade(ribbon, -0.28);
      g.lineWidth = Math.max(0.8, w * 0.016);
      const lw = w * 0.17;
      const lh = h * 0.11;
      g.beginPath();
      g.ellipse(-lw * 0.65, -lh * 0.35, lw, lh, -0.45, 0, TAU);
      g.fill();
      g.stroke();
      g.beginPath();
      g.ellipse(lw * 0.65, -lh * 0.35, lw, lh, 0.45, 0, TAU);
      g.fill();
      g.stroke();
      g.fillStyle = shade(ribbon, 0.25);
      g.beginPath();
      g.arc(0, 0, Math.max(2, w * 0.045), 0, TAU);
      g.fill();
      g.restore();

      // frost / snow dusting on top
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = 'rgba(225,243,255,0.22)';
      g.beginPath();
      g.ellipse(offX * 0.3, -h - depth * 0.62, w * 0.34, Math.max(1.5, h * 0.05), -0.03, 0, TAU);
      g.fill();
      g.restore();

      g.restore();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Star, sky decor, sparkles, snow                                     */
  /* ------------------------------------------------------------------ */

  function starPath(g, x, y, outer, inner, rotation = -Math.PI / 2) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? outer : inner;
      const a = rotation + (i * Math.PI) / 5;
      const px = x + Math.cos(a) * rad;
      const py = y + Math.sin(a) * rad;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
  }

  function drawStar(t) {
    const g = ctx;
    const { x, y, r } = scene.star;
    const theme = THEMES[themeIndex];
    const pulse = 0.5 + 0.5 * Math.sin(t * 1.5);
    const flash = starFlash;

    g.save();
    g.globalCompositeOperation = 'lighter';

    const haloSize = r * (12 + pulse * 2.2 + flash * 8);
    g.globalAlpha = 0.55 + pulse * 0.18 + flash * 0.25;
    if (starSprite) {
      g.drawImage(starSprite, x - haloSize / 2, y - haloSize / 2, haloSize, haloSize);
    }

    // long rays
    const rayCount = 8;
    for (let i = 0; i < rayCount; i++) {
      const angle = (i * TAU) / rayCount + Math.PI / 8;
      const len = r * (i % 2 === 0 ? 3.6 : 2.1) * (0.9 + pulse * 0.25 + flash * 0.5);
      g.save();
      g.translate(x, y);
      g.rotate(angle);
      const ray = g.createLinearGradient(r * 0.25, 0, len, 0);
      ray.addColorStop(0, rgba('#ffffff', 0.7));
      ray.addColorStop(0.25, rgba(theme.star, 0.38));
      ray.addColorStop(1, rgba(theme.star, 0));
      g.fillStyle = ray;
      g.globalAlpha = 0.55 + flash * 0.3;
      g.beginPath();
      g.moveTo(r * 0.2, -r * 0.07);
      g.lineTo(len, 0);
      g.lineTo(r * 0.2, r * 0.07);
      g.closePath();
      g.fill();
      g.restore();
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';

    // star body
    starPath(g, x, y, r * (1 + pulse * 0.035), r * 0.44);
    const starFill = g.createRadialGradient(x, y - r * 0.2, 0, x, y, r * 1.05);
    starFill.addColorStop(0, '#ffffff');
    starFill.addColorStop(0.35, '#fffbea');
    starFill.addColorStop(0.75, theme.star);
    starFill.addColorStop(1, shade(theme.star, -0.15));
    g.fillStyle = starFill;
    g.shadowColor = rgba(theme.halo, 0.85);
    g.shadowBlur = r * 1.35;
    g.fill();
    g.shadowBlur = 0;
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = Math.max(0.8, r * 0.035);
    g.stroke();

    // core glint
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.beginPath();
    g.arc(x - r * 0.12, y - r * 0.16, r * 0.18, 0, TAU);
    g.fill();
    g.restore();
  }

  function buildStars() {
    const rng = mulberry32(987654);
    const count = clamp(Math.round((W * H) / 8200), 70, 210);
    stars = [];
    for (let i = 0; i < count; i++) {
      const big = rng() > 0.94;
      stars.push({
        x: rng() * W,
        y: rng() * Math.min(H * 0.8, scene.groundY - 30),
        r: big ? 1.3 + rng() * 1.3 : 0.4 + rng() * 1.0,
        phase: rng() * TAU,
        speed: 0.4 + rng() * 1.5,
        base: big ? 0.55 + rng() * 0.35 : 0.24 + rng() * 0.45,
        big,
      });
    }
  }

  function drawSkyStars(t) {
    const g = ctx;
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const tw = Math.pow(0.5 + 0.5 * Math.sin(t * s.speed + s.phase), 2);
      const a = s.base * (0.45 + 0.55 * tw);
      g.fillStyle = `rgba(214,232,255,${a})`;
      g.beginPath();
      g.arc(s.x, s.y, s.r, 0, TAU);
      g.fill();
      if (s.big) {
        g.strokeStyle = `rgba(220,236,255,${a * 0.5})`;
        g.lineWidth = 0.7;
        g.beginPath();
        g.moveTo(s.x - s.r * 3, s.y);
        g.lineTo(s.x + s.r * 3, s.y);
        g.moveTo(s.x, s.y - s.r * 3);
        g.lineTo(s.x, s.y + s.r * 3);
        g.stroke();
      }
    }
  }

  function updateShootingStar(dt, t) {
    if (reduceMotion.matches) return;
    if (!shootingStar && t > nextShootingAt) {
      const angle = Math.PI * (0.12 + Math.random() * 0.1);
      const speed = Math.min(W, H) * (0.95 + Math.random() * 0.45);
      shootingStar = {
        x: W * (0.1 + Math.random() * 0.55),
        y: H * (0.06 + Math.random() * 0.16),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife: 0.75 + Math.random() * 0.4,
      };
    }
    if (shootingStar) {
      const s = shootingStar;
      s.life += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.life > s.maxLife) {
        shootingStar = null;
        nextShootingAt = t + 9 + Math.random() * 13;
      }
    }
  }

  function drawShootingStar() {
    if (!shootingStar) return;
    const g = ctx;
    const s = shootingStar;
    const progress = s.life / s.maxLife;
    const alpha = Math.sin(Math.PI * clamp(progress, 0, 1)) * 0.85;
    const len = Math.min(W, H) * 0.16;
    const mag = Math.hypot(s.vx, s.vy) || 1;
    const tx = s.x - (s.vx / mag) * len;
    const ty = s.y - (s.vy / mag) * len;

    g.save();
    g.globalCompositeOperation = 'lighter';
    const trail = g.createLinearGradient(s.x, s.y, tx, ty);
    trail.addColorStop(0, `rgba(255,255,255,${alpha})`);
    trail.addColorStop(0.18, `rgba(190,230,255,${alpha * 0.6})`);
    trail.addColorStop(1, 'rgba(160,210,255,0)');
    g.strokeStyle = trail;
    g.lineWidth = 1.8;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(s.x, s.y);
    g.lineTo(tx, ty);
    g.stroke();

    g.fillStyle = `rgba(255,255,255,${alpha})`;
    g.shadowColor = 'rgba(160,220,255,0.9)';
    g.shadowBlur = 10;
    g.beginPath();
    g.arc(s.x, s.y, 1.7, 0, TAU);
    g.fill();
    g.restore();
  }

  function burst(x, y, color, count, power = 1) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * TAU;
      const speed = (35 + Math.random() * 115) * power;
      const life = 0.45 + Math.random() * 0.65;
      sparkles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 20,
        life: 0,
        maxLife: life,
        size: (1.1 + Math.random() * 2.3) * clamp(scene.unit, 0.8, 1.3),
        color,
        twinkle: Math.random() * TAU,
      });
    }
    if (sparkles.length > 240) sparkles.splice(0, sparkles.length - 240);
  }

  function updateSparkles(dt) {
    for (let i = sparkles.length - 1; i >= 0; i--) {
      const s = sparkles[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        sparkles.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 60 * dt;
      s.vx *= 1 - 1.4 * dt;
      s.vy *= 1 - 0.6 * dt;
    }
  }

  function drawSparkles(t) {
    if (!sparkles.length) return;
    const g = ctx;
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const s of sparkles) {
      const p = s.life / s.maxLife;
      const a = Math.pow(1 - p, 1.6);
      const tw = 0.6 + 0.4 * Math.sin(t * 16 + s.twinkle);
      g.fillStyle = rgba(s.color, a * 0.9 * tw);
      g.beginPath();
      g.arc(s.x, s.y, s.size * (1 - p * 0.4), 0, TAU);
      g.fill();
      g.fillStyle = `rgba(255,255,255,${a * 0.55 * tw})`;
      g.beginPath();
      g.arc(s.x, s.y, s.size * 0.45, 0, TAU);
      g.fill();
    }
    g.restore();
  }

  function buildSnow() {
    const rng = mulberry32(112358);
    const density = reduceMotion.matches ? 0.55 : 1;
    const count = clamp(
      Math.round((W * H) / 7800) * density,
      48,
      190
    );
    const unit = clamp(scene.unit, 0.8, 1.35);
    snow = [];
    for (let i = 0; i < count; i++) {
      const near = i < count * 0.055;
      const r = near
        ? (2.7 + rng() * 2.4) * unit
        : (0.9 + Math.pow(rng(), 1.7) * 2.9) * unit;
      snow.push({
        x: rng() * W,
        y: rng() * H,
        r,
        vy: near ? 48 + rng() * 42 : 14 + rng() * 42,
        swayAmp: near ? 14 + rng() * 26 : 6 + rng() * 22,
        swaySpeed: 0.3 + rng() * 1.1,
        phase: rng() * TAU,
        alpha: near ? 0.16 + rng() * 0.16 : 0.28 + rng() * 0.5,
        twinkle: 0.5 + rng() * 1.5,
      });
    }
  }

  function updateSnow(dt, t) {
    for (const f of snow) {
      f.y += f.vy * dt;
      f.x += Math.sin(t * f.swaySpeed + f.phase) * f.swayAmp * dt + 4 * dt;
      if (f.y > H + 12) {
        f.y = -12;
        f.x = Math.random() * W;
      }
      if (f.x > W + 14) f.x = -14;
      else if (f.x < -14) f.x = W + 14;
    }
  }

  function drawSnow(t) {
    const g = ctx;
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const f of snow) {
      const a = f.alpha * (0.78 + 0.22 * Math.sin(t * f.twinkle + f.phase));
      if (f.r > 2.4) {
        g.globalAlpha = a * 0.25;
        const bs = f.r * 14;
        if (snowSprite) g.drawImage(snowSprite, f.x - bs / 2, f.y - bs / 2, bs, bs);
      }
      g.globalAlpha = a * 0.7;
      const s = f.r * 7.5;
      if (snowSprite) g.drawImage(snowSprite, f.x - s / 2, f.y - s / 2, s, s);
      g.globalAlpha = a;
      g.fillStyle = '#eef7ff';
      g.beginPath();
      g.arc(f.x, f.y, f.r * 0.54, 0, TAU);
      g.fill();
    }
    g.restore();
    g.globalAlpha = 1;
  }

  /* ------------------------------------------------------------------ */
  /* Theme                                                               */
  /* ------------------------------------------------------------------ */

  function applyTheme(index, withBurst = true) {
    themeIndex = ((index % THEMES.length) + THEMES.length) % THEMES.length;
    const theme = THEMES[themeIndex];
    buildSprites();
    starFlash = 1;

    themeNameEl.textContent = theme.name;
    themeBtn.style.setProperty(
      '--dot-bg',
      `conic-gradient(${theme.colors.concat(theme.colors[0]).join(',')})`
    );
    const dot = themeBtn.querySelector('.btn-dot');
    if (dot) dot.style.background = `conic-gradient(${theme.colors.concat(theme.colors[0]).join(',')})`;

    if (themeNameEl.animate) {
      themeNameEl.animate(
        [
          { opacity: 0, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 360, easing: 'ease-out' }
      );
    }

    if (withBurst && scene) {
      burst(scene.star.x, scene.star.y, theme.star, 30, 1.25);
    }
  }

  function cycleTheme(origin) {
    applyTheme(themeIndex + 1, false);
    if (origin && scene) burst(origin.x, origin.y, THEMES[themeIndex].star, 26, 1.15);
  }

  /* ------------------------------------------------------------------ */
  /* Interaction                                                         */
  /* ------------------------------------------------------------------ */

  function pointInStar(x, y) {
    if (!scene) return false;
    const s = scene.star;
    const reach = Math.max(s.r * 2.3, 24 * scene.unit);
    return Math.hypot(x - s.x, y - s.y) <= reach;
  }

  function pointInTree(x, y) {
    if (!scene) return false;
    if (y < scene.treeTop - scene.treeH * 0.01 || y > scene.baseY + scene.treeH * 0.02) {
      return false;
    }
    return Math.abs(x - scene.cx) <= halfWidthAt(y) + 3;
  }

  function updateHover(x, y) {
    let target = null;
    if (pointInStar(x, y)) target = 'star';
    else if (pointInTree(x, y)) target = 'tree';
    if (target !== hoverTarget) {
      hoverTarget = target;
      canvas.style.cursor = target ? 'pointer' : 'default';
    }
  }

  function handlePointerDown(event) {
    if (!scene) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    if (pointInStar(x, y)) {
      cycleTheme(scene.star);
      return;
    }
    if (pointInTree(x, y)) {
      addOrnament(x, y, true);
    }
  }

  canvas.addEventListener('pointerdown', handlePointerDown, { passive: true });
  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'mouse' || event.pointerType === 'pen') {
        const rect = canvas.getBoundingClientRect();
        updateHover(event.clientX - rect.left, event.clientY - rect.top);
      }
    },
    { passive: true }
  );
  canvas.addEventListener('pointerleave', () => {
    hoverTarget = null;
    canvas.style.cursor = 'default';
  });

  themeBtn.addEventListener('click', () => {
    if (!scene) return;
    cycleTheme(scene.star);
  });

  /* ------------------------------------------------------------------ */
  /* Resize & main loop                                                  */
  /* ------------------------------------------------------------------ */

  let resizeQueued = false;

  function requestResize() {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      resize();
    });
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const nw = Math.max(1, Math.round(rect.width));
    const nh = Math.max(1, Math.round(rect.height));
    if (nw === W && nh === H && scene) return;

    W = nw;
    H = nh;
    const maxPixels = 10000000;
    const pixelCap = Math.sqrt(maxPixels / (W * H));
    dpr = clamp(Math.min(window.devicePixelRatio || 1, 2.5, pixelCap), 1, 2.5);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    computeLayout();
    buildBackground();
    buildTreeLayer();
    buildStars();
    buildSnow();
    buildLights();
    if (!ornaments.length) seedInitialOrnaments();
    hoverTarget = null;
    canvas.style.cursor = 'default';
  }

  function update(dt, t) {
    updateSnow(dt, t);
    updateSparkles(dt);
    updateShootingStar(dt, t);
    if (starFlash > 0) starFlash = Math.max(0, starFlash - dt * 2.4);
  }

  function render(t) {
    if (!bgLayer || !treeLayer) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    ctx.drawImage(bgLayer, 0, 0, W, H);
    drawSkyStars(t);
    drawShootingStar();
    ctx.drawImage(treeLayer, 0, 0, W, H);
    drawGifts();
    drawLights(t);
    drawOrnaments(t);
    drawStar(t);
    drawSparkles(t);
    drawSnow(t);
  }

  function frame(ts) {
    const t = ts / 1000;
    if (!lastTs) lastTs = t;
    const dt = Math.min(0.05, t - lastTs);
    lastTs = t;
    elapsed = t;
    update(dt, t);
    render(t);
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', requestResize);
  window.addEventListener('orientationchange', requestResize);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', requestResize);
  }

  buildSprites();
  applyTheme(0, false);
  resize();
  requestAnimationFrame(frame);
})();
