// The hero's scene: a GnoSwap pool's liquidity as a row of bars, one position's range as a lit
// slab over them, and the price as a marker. The price leaves the range, the range stops earning,
// the owner's wait runs out, and a keeper moves the range back around the price. Then the same
// the other way. Built to site/js/hero-scene.js with `node web-src/build.mjs`.
//
// Markup: <div class="hero__media" data-rk-scene> with an <img class="rk-poster"> (the still the
// page shows before, and instead of, the canvas) and a <p class="rk-status"> the scene keeps in step.
// On a phone and under reduced motion it draws one still frame (the move done, the old range as a
// ghost) and never loops. Without WebGL the poster stays.

import {
  WebGLRenderer, Scene, PerspectiveCamera, InstancedMesh, BoxGeometry, MeshStandardMaterial,
  MeshBasicMaterial, Object3D, Color, HemisphereLight, DirectionalLight, Mesh, PlaneGeometry,
  ShadowMaterial, EdgesGeometry, LineSegments, LineBasicMaterial, LineDashedMaterial, RingGeometry,
  SphereGeometry, Group, PCFShadowMap, SRGBColorSpace, DoubleSide, BufferGeometry,
  Float32BufferAttribute,
} from 'three';

const host = document.querySelector('[data-rk-scene]');
if (host) start(host).catch((e) => console.warn('hero scene:', e.message));

async function start(host) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || innerWidth < 640;
  const status = host.querySelector('.rk-status');
  const css = getComputedStyle(document.documentElement);
  const tok = (name, fallback) => (css.getPropertyValue(name).trim() || fallback);

  // Colours: the lit ground's ink and muted, and the page's sage, deepened to read on sand.
  const C = {
    ink: new Color(tok('--ground-ink', '#2a2622')),
    bar: new Color('#a89b86'),
    barHi: new Color('#8c7f6b'),
    earn: new Color('#4f6e55'),
    earnSoft: new Color('#6f8f72'),
    idle: new Color('#9b8f7c'),
    sky: new Color('#fff8ec'),
    floor: new Color('#b7a990'),
  };

  // ---------------------------------------------------------------- the pool's liquidity
  const N = 40, X0 = -7.2, X1 = 7.2, STEP = (X1 - X0) / N;
  const xs = Array.from({ length: N }, (_, i) => X0 + STEP * (i + 0.5));
  const g = (x, m, s) => Math.exp(-(((x - m) / s) ** 2));
  const heights = xs.map((x, i) => 0.35 + 4.2 * g(x, 0.3, 2.7) + 1.3 * g(x, 4.6, 1.2) + 1.0 * g(x, -4.9, 1.1)
    + 0.22 * Math.sin(i * 2.17) + 0.16 * Math.sin(i * 0.93 + 1.3));

  let renderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch {
    return; // no WebGL: the poster stays
  }
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(28, 1, 0.1, 100);

  scene.add(new HemisphereLight(C.sky, C.floor, 1.6));
  const sun = new DirectionalLight(0xffffff, 1.7);
  sun.position.set(-6, 14, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 8, bottom: -8, near: 1, far: 40 });
  sun.shadow.radius = 6;
  scene.add(sun);

  const floor = new Mesh(new PlaneGeometry(40, 24), new ShadowMaterial({ opacity: 0.16 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Tick marks along the price axis, under the bars.
  const tickPts = [];
  for (let i = 0; i <= N; i += 2) { const x = X0 + STEP * i; tickPts.push(x, 0.002, 1.65, x, 0.002, i % 10 === 0 ? 2.2 : 1.9); }
  tickPts.push(X0, 0.002, 1.65, X1, 0.002, 1.65);
  scene.add(lineSet(tickPts, new LineBasicMaterial({ color: C.ink, transparent: true, opacity: 0.28 })));

  const bars = new InstancedMesh(new BoxGeometry(STEP * 0.8, 1, 2.4), new MeshStandardMaterial({ roughness: 0.78, metalness: 0 }), N);
  bars.castShadow = true;
  bars.receiveShadow = true;
  const o = new Object3D();
  xs.forEach((x, i) => {
    o.position.set(x, heights[i] / 2, 0);
    o.scale.set(1, heights[i], 1);
    o.updateMatrix();
    bars.setMatrixAt(i, o.matrix);
    bars.setColorAt(i, C.bar);
  });
  scene.add(bars);

  // ---------------------------------------------------------------- the range, the ghost, the price
  const HALF = 1.6; // half the range's width
  const TOP = Math.max(...heights) + 0.55;

  const slab = new Group();
  const slabFill = new Mesh(new BoxGeometry(1, 1, 3.1), new MeshBasicMaterial({ color: C.earn, transparent: true, opacity: 0.13, depthWrite: false }));
  const slabEdges = new LineSegments(new EdgesGeometry(new BoxGeometry(1, 1, 3.1)), new LineBasicMaterial({ color: C.earn, transparent: true, opacity: 0.95 }));
  slab.add(slabFill, slabEdges);
  scene.add(slab);

  const ghost = new LineSegments(new EdgesGeometry(new BoxGeometry(1, 1, 3.1)), new LineDashedMaterial({ color: C.ink, dashSize: 0.18, gapSize: 0.14, transparent: true, opacity: 0.45 }));
  ghost.visible = false;
  scene.add(ghost);

  const priceGroup = new Group();
  const stem = new Mesh(new BoxGeometry(0.06, 1, 0.06), new MeshBasicMaterial({ color: C.ink }));
  const head = new Mesh(new SphereGeometry(0.2, 24, 16), new MeshStandardMaterial({ color: C.ink, roughness: 0.35 }));
  head.castShadow = true;
  const waitRing = new Mesh(new RingGeometry(0.34, 0.41, 64, 1, Math.PI / 2, 0), new MeshBasicMaterial({ color: C.ink, side: DoubleSide, transparent: true, opacity: 0.9 }));
  priceGroup.add(stem, head, waitRing);
  scene.add(priceGroup);

  // ---------------------------------------------------------------- state
  const S = { centre: -0.6, price: -0.4, earning: 1, wait: 0, from: -0.6 };
  const setRange = (c, earning) => {
    slab.position.set(c, TOP / 2, 0);
    slab.scale.set(HALF * 2, TOP, 1);
    slabFill.material.color.copy(C.idle).lerp(C.earn, earning);
    slabFill.material.opacity = 0.06 + 0.08 * earning;
    slabEdges.material.color.copy(C.idle).lerp(C.earn, earning);
    xs.forEach((x, i) => {
      const inside = Math.abs(x - c) <= HALF;
      const col = inside ? C.idle.clone().lerp(C.earn, earning) : (i % 7 === 3 ? C.barHi : C.bar);
      bars.setColorAt(i, col);
    });
    bars.instanceColor.needsUpdate = true;
  };
  const setPrice = (p) => {
    priceGroup.position.set(p, 0, 1.25);
    stem.scale.y = TOP + 0.5; stem.position.y = (TOP + 0.5) / 2;
    head.position.y = TOP + 0.5;
    waitRing.position.y = TOP + 0.5;
  };
  const setWait = (k) => {
    waitRing.visible = k > 0;
    if (k > 0) {
      waitRing.geometry.dispose();
      waitRing.geometry = new RingGeometry(0.34, 0.41, 64, 1, Math.PI / 2, -Math.PI * 2 * k);
    }
  };
  const say = (text, on) => {
    if (!status) return;
    if (status.dataset.text !== text) { status.dataset.text = text; status.querySelector('span:last-child').textContent = text; }
    status.classList.toggle('is-out', !on);
  };

  // ---------------------------------------------------------------- the story, one cycle each way
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const wob = (t, a) => a * (Math.sin(t * 2.3) * 0.6 + Math.sin(t * 5.1 + 1) * 0.3 + Math.sin(t * 9.7) * 0.1);
  const PH = [['in', 2.2], ['drift', 1.6], ['out', 2.6], ['move', 1.1], ['hold', 1.6]];
  const CYCLE = PH.reduce((a, [, d]) => a + d, 0);
  let dir = 1, cycleStart = 0, outAt = 0, moveFrom = 0, moveTo = 0;

  function frame(t) {
    let local = t - cycleStart;
    if (local >= CYCLE) { cycleStart += CYCLE; local -= CYCLE; dir = -dir; }
    let acc = 0, phase = 'in', k = 0;
    for (const [name, d] of PH) { if (local < acc + d) { phase = name; k = (local - acc) / d; break; } acc += d; }

    if (phase === 'in' || phase === 'hold') {
      S.price = S.centre + 0.35 * dir * -1 + wob(t, 0.45);
      S.earning = phase === 'hold' ? Math.min(1, S.earning + 0.05) : 1;
      setWait(0);
      say(phase === 'hold' ? 'Moved back · earning again' : 'In range · earning fees', true);
      outAt = S.price;
    } else if (phase === 'drift') {
      const target = S.centre + dir * (HALF + 1.15);
      S.price = outAt + (target - outAt) * ease(k) + wob(t, 0.12);
      const outside = Math.abs(S.price - S.centre) > HALF;
      S.earning = outside ? Math.max(0, S.earning - 0.06) : 1;
      say(outside ? 'Out of range · earning nothing' : 'In range · earning fees', !outside);
      moveFrom = S.centre;
    } else if (phase === 'out') {
      S.price = S.centre + dir * (HALF + 1.15) + wob(t, 0.1);
      S.earning = Math.max(0, S.earning - 0.06);
      setWait(Math.min(1, k * 1.08));
      const left = Math.max(0, 5 * 60 * (1 - k * 1.08));
      say(left > 0 ? `Out of range · your wait, ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')} left` : 'Oracle agrees · a keeper may move it', false);
      moveTo = Math.round((S.price + 0.2 * dir) / STEP) * STEP;
    } else {
      setWait(0);
      S.centre = moveFrom + (moveTo - moveFrom) * ease(k);
      S.price = S.centre - 0.2 * dir + wob(t, 0.08);
      S.earning = k > 0.6 ? (k - 0.6) / 0.4 : 0;
      say('A keeper calls Rebalance', k > 0.6);
    }
    setRange(S.centre, S.earning);
    setPrice(S.price);
  }

  // The still: the move done, the old range left behind as a dashed ghost.
  function stillFrame() {
    S.centre = 1.45; S.earning = 1;
    setRange(S.centre, 1);
    setPrice(1.7);
    setWait(0);
    ghost.visible = true;
    ghost.position.set(-1.45, TOP / 2, 0);
    ghost.scale.set(HALF * 2, TOP, 1);
    ghost.computeLineDistances();
    say('Moved back · earning again', true);
  }

  // ---------------------------------------------------------------- camera, size, pointer
  const look = { az: 0, el: 0, taz: 0, tel: 0 };
  function placeCamera() {
    const w = host.clientWidth, h = host.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Fit the row: further back on a tall frame.
    const dist = 23 + Math.max(0, 1.2 - camera.aspect) * 12;
    const az = -0.5 + look.az, el = 0.4 + look.el;
    camera.position.set(Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist + 0.4, Math.cos(az) * Math.cos(el) * dist);
    camera.lookAt(0.2, 2.1, 0);
    camera.updateProjectionMatrix();
  }

  let running = !still, visible = true, paused = false, t0 = performance.now(), pausedAt = 0;
  const canvas = renderer.domElement;
  canvas.className = 'rk-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.prepend(canvas);
  placeCamera();
  new ResizeObserver(() => { placeCamera(); if (!running) renderer.render(scene, camera); }).observe(host);

  if (still) {
    stillFrame();
    renderer.render(scene, camera);
    host.classList.add('is-drawn');
    return;
  }

  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    host.addEventListener('pointermove', (e) => {
      const r = host.getBoundingClientRect();
      look.taz = ((e.clientX - r.left) / r.width - 0.5) * 0.14;
      look.tel = ((e.clientY - r.top) / r.height - 0.5) * -0.07;
    });
    host.addEventListener('pointerleave', () => { look.taz = 0; look.tel = 0; });
  }

  // ---------------------------------------------------------------- the loop: on a clock from load
  const tick = (now) => {
    if (!running) return;
    requestAnimationFrame(tick);
    if (!visible || document.hidden) return;
    look.az += (look.taz - look.az) * 0.06;
    look.el += (look.tel - look.el) * 0.06;
    if (Math.abs(look.taz - look.az) > 1e-4 || Math.abs(look.tel - look.el) > 1e-4) placeCamera();
    frame((now - t0) / 1000);
    renderer.render(scene, camera);
  };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(host);
  frame(0);
  renderer.render(scene, camera);
  host.classList.add('is-drawn');
  requestAnimationFrame(tick);

  // The kit's pause button (a solid disc in the frame's lower-right corner).
  try {
    const { pausable } = await import(new URL('../assets/ui/ui.js', import.meta.url).href);
    pausable(host, {
      pause() { if (paused) return; paused = true; running = false; pausedAt = performance.now(); },
      resume() { if (!paused) return; paused = false; t0 += performance.now() - pausedAt; running = true; requestAnimationFrame(tick); },
    });
  } catch (e) {
    console.warn('hero scene: no pause button,', e.message);
  }
}

function lineSet(pts, material) {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pts, 3));
  return new LineSegments(geo, material);
}
