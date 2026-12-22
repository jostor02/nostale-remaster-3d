/**
 * Ecos de Capital — base online (provisional).
 * Login local sin servidor + laboratorio de Kaen con PlayCanvas.
 * El motor se carga solo tras entrar, para que el login abra al instante.
 */

const $ = (id) => document.getElementById(id);
const loginScreen = $('login-screen');
const gameScreen = $('game-screen');
const userInput = $('login-user');
const passInput = $('login-pass');

// Recordar solo el nombre (nunca la contraseña).
userInput.value = localStorage.getItem('ecos-user') || '';

let gameStarted = false;
let stopGame = null;

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const user = userInput.value.trim();
  if (!user || !passInput.value) {
    $('login-error').hidden = false;
    return;
  }
  $('login-error').hidden = true;
  localStorage.setItem('ecos-user', user);
  sessionStorage.setItem('ecos-session', user);
  passInput.value = '';
  await enterGame(user);
});

$('logout-button').addEventListener('click', () => {
  sessionStorage.removeItem('ecos-session');
  if (stopGame) stopGame();
  gameScreen.hidden = true;
  loginScreen.hidden = false;
});

async function enterGame(user) {
  loginScreen.hidden = true;
  gameScreen.hidden = false;
  $('hud-greeting').textContent = 'Hola, ' + user;
  if (gameStarted) return;
  gameStarted = true;
  $('loading').hidden = false;
  try {
    $('loading-text').textContent = 'Cargando motor PlayCanvas…';
    const pc = await import('playcanvas');
    $('loading-text').textContent = 'Cargando a Kaen…';
    const { buildKaen } = await import('./kaen.js?v=sprite1');
    const { buildRiggedKaen } = await import('./kaen-riggeado.js?v=sprite1');
    const { buildSpriteKaen } = await import('./kaen-sprite.js?v=sprite1');
    stopGame = await startLab(pc, buildKaen, buildRiggedKaen, buildSpriteKaen);
    $('loading').hidden = true;
  } catch (err) {
    $('loading-text').textContent = 'No se pudo cargar: ' + err.message;
    throw err;
  }
}

async function startLab(pc, buildKaen, buildRiggedKaen, buildSpriteKaen) {
  const canvas = $('game-canvas');
  const app = new pc.Application(canvas, {
    graphicsDeviceOptions: { antialias: true, alpha: false },
  });
  app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
  app.setCanvasResolution(pc.RESOLUTION_AUTO);
  app.scene.ambientLight = new pc.Color(0.42, 0.38, 0.48);

  // Cámara orbital manual.
  const camera = new pc.Entity('camera');
  camera.addComponent('camera', {
    clearColor: new pc.Color(0.13, 0.10, 0.22),
    fov: 42, nearClip: 0.1, farClip: 80,
  });
  app.root.addChild(camera);
  let camYaw = 180, camPitch = 14, camDist = 3.6, camTargetY = 1.02; // de frente al arrancar

  // Luz cálida de estudio + relleno frío.
  const sun = new pc.Entity('sun');
  sun.addComponent('light', {
    type: 'directional', color: new pc.Color(1, 0.86, 0.70), intensity: 1.55,
    castShadows: true, shadowDistance: 18, shadowResolution: 1024,
    shadowBias: 0.12, normalOffsetBias: 0.03,
  });
  sun.setEulerAngles(-52, 38, 0);
  app.root.addChild(sun);
  const fill = new pc.Entity('fill');
  fill.addComponent('light', {
    type: 'directional', color: new pc.Color(0.55, 0.65, 1), intensity: 0.45,
  });
  fill.setEulerAngles(-30, -120, 0);
  app.root.addChild(fill);

  // Disco de estudio (única referencia de suelo; sin entorno ni mapa).
  const discMat = new pc.StandardMaterial();
  discMat.diffuse = new pc.Color(0.30, 0.27, 0.40);
  discMat.gloss = 0.25;
  discMat.update();
  const disc = new pc.Entity('disc');
  disc.addComponent('render', { type: 'cylinder', material: discMat });
  disc.setLocalScale(15, 0.08, 15);
  disc.setPosition(0, -0.045, 0);
  disc.render.receiveShadows = true;
  app.root.addChild(disc);

  // Kaen sprite 2.5D (principal), riggeado 3D y «lego» procedural.
  // Tecla V (o botón del HUD) rota: Sprite -> Riggeado -> Lego.
  const sprite = await buildSpriteKaen(pc, app);
  const rigged = await buildRiggedKaen(pc, app);
  const lego = await buildKaen(pc, app);
  const kaens = { sprite, riggeado: rigged, lego };
  for (const k of Object.values(kaens)) app.root.addChild(k.root);
  const MODES = ['sprite', 'riggeado', 'lego'];
  const MODE_LABEL = {
    sprite: 'Kaen sprite · V: ver riggeado',
    riggeado: 'Kaen riggeado · V: ver lego',
    lego: 'Kaen lego · V: ver sprite',
  };
  let kaen = sprite;
  let kaenName = 'sprite';
  const toggleButton = $('toggle-button');
  function setKaen(name) {
    kaenName = name;
    kaen = kaens[name];
    for (const [n, k] of Object.entries(kaens)) k.root.enabled = n === name;
    if (toggleButton) toggleButton.textContent = MODE_LABEL[name];
  }
  function cycleKaen() {
    setKaen(MODES[(MODES.indexOf(kaenName) + 1) % MODES.length]);
  }
  setKaen('sprite');
  if (toggleButton) toggleButton.addEventListener('click', cycleKaen);

  // ---- Estado del personaje ----
  const pos = new pc.Vec3(0, 0, 0);
  let yaw = 180;           // mirando a la cámara al arrancar
  let speed = 0, vy = 0, air = 0, grounded = true;
  const keys = {};
  const joy = { x: 0, y: 0, active: false };

  const isTouch = matchMedia('(pointer: coarse)').matches;
  if (isTouch) { $('joystick').hidden = false; $('jump-button').hidden = false; $('action-buttons').hidden = false; }

  const onKey = (down) => (e) => {
    keys[e.code] = down;
    if (e.code === 'Space') { e.preventDefault(); if (down) jump(); }
    if ((e.code === 'KeyV' || e.code === 'KeyB') && down && !e.repeat) cycleKaen();
    if (down && !e.repeat && kaenName === 'sprite') {
      if (e.code === 'KeyF') sprite.attack();
      if (e.code === 'KeyQ') sprite.cast();
      if (e.code === 'KeyC') sprite.toggleSit();
      if (e.code === 'Digit1') sprite.emote('emote_wave');
      if (e.code === 'Digit2') sprite.emote('emote_bow');
      if (e.code === 'Digit3') sprite.emote('emote_laugh');
      if (e.code === 'Digit4') sprite.emote('emote_thumb');
    }
  };
  const kd = onKey(true), ku = onKey(false);
  addEventListener('keydown', kd);
  addEventListener('keyup', ku);
  function jump() {
    if (grounded) { vy = 4.6; grounded = false; if (sprite.stand) sprite.stand(); }
  }
  $('attack-button').addEventListener('pointerdown', (e) => { e.preventDefault(); if (kaenName === 'sprite') sprite.attack(); });
  $('cast-button').addEventListener('pointerdown', (e) => { e.preventDefault(); if (kaenName === 'sprite') sprite.cast(); });
  $('sit-button').addEventListener('pointerdown', (e) => { e.preventDefault(); if (kaenName === 'sprite') sprite.toggleSit(); });
  $('jump-button').addEventListener('pointerdown', (e) => { e.preventDefault(); jump(); });

  // ---- Cámara: arrastrar para rotar, rueda/pellizco para zoom ----
  let dragging = false, lastX = 0, lastY = 0;
  const pointers = new Map();
  let pinchDist = 0;
  canvas.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 1) { dragging = true; lastX = e.clientX; lastY = e.clientY; }
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a[0] - b[0], a[1] - b[1]);
    }
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinchDist > 0) camDist = clamp(camDist * pinchDist / d, 1.1, 9);
      pinchDist = d;
      return;
    }
    if (!dragging) return;
    camYaw -= (e.clientX - lastX) * 0.32;
    camPitch = clamp(camPitch + (e.clientY - lastY) * 0.25, -8, 62);
    lastX = e.clientX; lastY = e.clientY;
  });
  const endPointer = (e) => { pointers.delete(e.pointerId); if (!pointers.size) dragging = false; };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    camDist = clamp(camDist * (1 + Math.sign(e.deltaY) * 0.09), 1.1, 9);
  }, { passive: false });

  // ---- Joystick móvil ----
  const joyEl = $('joystick'), nub = $('joystick-nub');
  let joyId = null;
  joyEl.addEventListener('pointerdown', (e) => { joyId = e.pointerId; joyEl.setPointerCapture(joyId); joyMove(e); });
  joyEl.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) joyMove(e); });
  const joyEnd = (e) => {
    if (e.pointerId !== joyId) return;
    joyId = null; joy.x = joy.y = 0; joy.active = false;
    nub.style.transform = 'translate(-50%,-50%)';
  };
  joyEl.addEventListener('pointerup', joyEnd);
  joyEl.addEventListener('pointercancel', joyEnd);
  function joyMove(e) {
    const r = joyEl.getBoundingClientRect();
    let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const l = Math.hypot(dx, dy);
    if (l > 1) { dx /= l; dy /= l; }
    joy.x = dx; joy.y = -dy; joy.active = Math.hypot(dx, dy) > 0.18;
    nub.style.transform = `translate(calc(-50% + ${dx * 34}px), calc(-50% + ${dy * 34}px))`;
  }

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function angleLerp(a, b, t) {
    let d = ((b - a + 540) % 360) - 180;
    return a + d * t;
  }

  app.on('update', (dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);

    // Entrada de movimiento relativa a la cámara.
    let ix = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    let iz = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
    if (joy.active) { ix = joy.x; iz = joy.y; }
    const run = keys.ShiftLeft || keys.ShiftRight || (joy.active && Math.hypot(joy.x, joy.y) > 0.85);
    const inputLen = Math.min(1, Math.hypot(ix, iz));
    const walkSpeed = kaen.walkSpeed || 1.65;
    const sprintSpeed = kaen.sprintSpeed || 4.1;
    const targetSpeed = inputLen > 0.05 ? (run ? sprintSpeed : walkSpeed) * inputLen : 0;
    speed += (targetSpeed - speed) * Math.min(1, dt * (targetSpeed > speed ? 6 : 9));

    if (inputLen > 0.05) {
      if (sprite.isSitting) sprite.stand();
      const camRad = camYaw * Math.PI / 180;
      // Adelante de la cámara en el plano (la cámara mira hacia -dir).
      const fx = -Math.sin(camRad), fz = -Math.cos(camRad);
      const rx = -fz, rz = fx;
      let mx = fx * iz + rx * ix, mz = fz * iz + rz * ix;
      const ml = Math.hypot(mx, mz) || 1;
      mx /= ml; mz /= ml;
      const targetYaw = Math.atan2(mx, mz) * 180 / Math.PI;
      yaw = angleLerp(yaw, targetYaw, Math.min(1, dt * 10));
      pos.x += mx * speed * dt;
      pos.z += mz * speed * dt;
      const r = Math.hypot(pos.x, pos.z);
      if (r > 6.2) { pos.x *= 6.2 / r; pos.z *= 6.2 / r; }
    }

    // Salto y gravedad.
    if (!grounded) {
      vy -= 13.5 * dt;
      pos.y += vy * dt;
      if (pos.y <= 0) { pos.y = 0; vy = 0; grounded = true; }
    }
    air += ((grounded ? 0 : 1) - air) * Math.min(1, dt * 10);

    kaen.root.setPosition(pos.x, pos.y, pos.z);
    kaen.root.setEulerAngles(0, yaw, 0);
    kaen.update(dt, speed, air, vy, grounded, { camYaw, yaw, posY: pos.y });

    // Cámara orbital siguiendo a Kaen.
    const yawR = camYaw * Math.PI / 180, pitchR = camPitch * Math.PI / 180;
    const target = new pc.Vec3(pos.x, pos.y + camTargetY, pos.z);
    camera.setPosition(
      target.x + Math.sin(yawR) * Math.cos(pitchR) * camDist,
      target.y + Math.sin(pitchR) * camDist,
      target.z + Math.cos(yawR) * Math.cos(pitchR) * camDist);
    camera.lookAt(target);
  });

  app.start();
  // Gancho de depuración/verificación (consola y capturas automatizadas).
  window.__lab = {
    app, keys, setKaen, cycleKaen,
    action: (name) => {
      if (name === 'attack') sprite.attack();
      else if (name === 'cast') sprite.cast();
      else if (name === 'sit') sprite.toggleSit();
      else sprite.emote(name);
    },
    get kaen() { return kaen; },
    getState: () => ({ pos: [pos.x, pos.y, pos.z], yaw, speed, grounded, kaenName,
      animState: kaen.getState ? kaen.getState() : null }),
    setCamera: (yawDeg, pitchDeg, dist, targetY) => { camYaw = yawDeg; camPitch = pitchDeg; camDist = dist; if (targetY !== undefined) camTargetY = targetY; },
    teleport: (x, z, yawDeg) => { pos.x = x; pos.z = z; if (yawDeg !== undefined) yaw = yawDeg; },
  };

  return () => { app.destroy(); gameStarted = false; };
}
