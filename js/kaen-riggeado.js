/**
 * Kaen riggeado (Mesh2Motion) — modelo de Jose con esqueleto humano y
 * animaciones Idle_A / Walk / Sprint / Jump_2, con pesos corregidos
 * (capa/bufanda/vaina ya no siguen brazos ni piernas) y cara detallada
 * pegada al hueso de la cabeza.
 *
 * Velocidades casadas con la zancada medida de los clips (sin root motion):
 *  - Walk:   pie en apoyo retrocede ~0,75 m/s a velocidad de clip 1.
 *  - Sprint: ciclo ~2,9 m/s a velocidad de clip 1.
 * La velocidad de reproducción se escala con la velocidad real de avance
 * para que los pies no patinen.
 */

const WALK_CLIP_SPEED = 0.75;   // m/s del clip Walk a velocidad 1
const SPRINT_CLIP_SPEED = 2.9;  // m/s del clip Sprint a velocidad 1

export async function buildRiggedKaen(pc, app) {
  const asset = new pc.Asset('kaen-riggeado', 'container', {
    url: 'assets/kaen-riggeado.gltf',
  });
  await new Promise((resolve, reject) => {
    asset.once('load', resolve);
    asset.once('error', reject);
    app.assets.add(asset);
    app.assets.load(asset);
  });

  const root = new pc.Entity('kaen-riggeado-root');
  const model = asset.resource.instantiateRenderEntity();
  root.addChild(model);

  // Sombras en todas las mallas.
  model.findComponents('render').forEach((r) => {
    r.castShadows = true;
    r.receiveShadows = false;
  });

  // ---- Animaciones ----
  model.addComponent('anim', { activate: true });
  model.anim.loadStateGraph({
    layers: [{
      name: 'Base',
      states: [
        { name: 'START', speed: 1 },
        { name: 'Idle', speed: 1, loop: true, defaultState: true },
        { name: 'Walk', speed: 1, loop: true },
        { name: 'Sprint', speed: 1, loop: true },
        { name: 'Jump', speed: 1, loop: false },
      ],
      transitions: [
        { from: 'START', to: 'Idle' },
        { from: 'ANY', to: 'Jump', time: 0.08, priority: 0,
          conditions: [{ parameterName: 'isJump', predicate: 'EQUAL_TO', value: true }] },
        { from: 'ANY', to: 'Sprint', time: 0.18, priority: 1,
          conditions: [{ parameterName: 'isSprint', predicate: 'EQUAL_TO', value: true }] },
        { from: 'ANY', to: 'Walk', time: 0.18, priority: 2,
          conditions: [{ parameterName: 'isWalk', predicate: 'EQUAL_TO', value: true }] },
        { from: 'ANY', to: 'Idle', time: 0.22, priority: 3,
          conditions: [{ parameterName: 'isIdle', predicate: 'EQUAL_TO', value: true }] },
      ],
    }],
    parameters: {
      isIdle: { name: 'isIdle', type: 'BOOLEAN', value: true },
      isWalk: { name: 'isWalk', type: 'BOOLEAN', value: false },
      isSprint: { name: 'isSprint', type: 'BOOLEAN', value: false },
      isJump: { name: 'isJump', type: 'BOOLEAN', value: false },
    },
  });
  const clip = (name) => {
    const a = asset.resource.animations.find((x) => x.resource && x.resource.name === name);
    if (!a) throw new Error('Falta el clip ' + name + ' (hay: ' +
      asset.resource.animations.map((x) => x.name + '/' + (x.resource && x.resource.name)).join(', ') + ')');
    return a.resource;
  };
  model.anim.assignAnimation('Idle', clip('Idle_A'));
  model.anim.assignAnimation('Walk', clip('Walk'));
  model.anim.assignAnimation('Sprint', clip('Sprint'));
  model.anim.assignAnimation('Jump', clip('Jump_2'));

  // ---- Cara detallada pegada a la cabeza ----
  const head = model.findByName('head');
  const face = buildFace(pc);
  if (head) {
    head.addChild(face.group);
    // El grupo se coloca con la inversa de la transformada bind de la cabeza,
    // así sus hijos se posicionan en coordenadas del modelo (cara en +Z).
    app.root.addChild(root); // para que la jerarquía tenga transformada mundial
    root.syncHierarchy();
    const inv = new pc.Mat4().copy(head.getWorldTransform()).invert();
    face.group.setLocalPosition(inv.getTranslation());
    face.group.setLocalRotation(new pc.Quat().setFromMat4(inv));
    const sc = inv.getScale();
    face.group.setLocalScale(sc.x, sc.y, sc.z);
    app.root.removeChild(root);
  }

  let state = 'Idle';
  let blinkT = 2.4, blinkPhase = 0, time = 0;

  function setState(next) {
    if (next === state) return;
    state = next;
    model.anim.setBoolean('isIdle', next === 'Idle');
    model.anim.setBoolean('isWalk', next === 'Walk');
    model.anim.setBoolean('isSprint', next === 'Sprint');
    model.anim.setBoolean('isJump', next === 'Jump');
  }

  return {
    root,
    walkSpeed: 1.35,
    sprintSpeed: 4.0,
    getState: () => state,
    update(dt, speed, air, vy, grounded) {
      time += dt;
      let next;
      if (!grounded) next = 'Jump';
      else if (speed > 2.2) next = 'Sprint';
      else if (speed > 0.18) next = 'Walk';
      else next = 'Idle';
      setState(next);

      // Velocidad de clip casada con el avance real: sin patinaje.
      if (state === 'Walk') model.anim.speed = Math.max(0.35, speed / WALK_CLIP_SPEED);
      else if (state === 'Sprint') model.anim.speed = Math.max(0.6, speed / SPRINT_CLIP_SPEED);
      else if (state === 'Jump') model.anim.speed = 1.9;
      else model.anim.speed = 1;

      // Parpadeo y mirada.
      blinkT -= dt;
      if (blinkT <= 0) { blinkT = 2.6 + Math.random() * 1.8; blinkPhase = 0.16; }
      let lid = 1;
      if (blinkPhase > 0) {
        blinkPhase -= dt;
        lid = 0.12 + 0.88 * Math.abs(blinkPhase / 0.16 - 0.5) * 2;
      }
      const gaze = Math.sin(time * 0.55) * 0.0022;
      face.eyes.forEach((eye) => {
        eye.group.setLocalScale(1, lid, 1);
        eye.iris.setLocalPosition(gaze, 0, 0);
      });
    },
  };
}

/** Cara anime con piezas pequeñas, en coordenadas del modelo (1,75 m, +Z). */
function buildFace(pc) {
  const group = new pc.Entity('cara-detallada');
  const mat = (hex, emissive = 0.25, opacity = 1) => {
    const m = new pc.StandardMaterial();
    m.diffuse = new pc.Color().fromString(hex);
    m.emissive = new pc.Color().fromString(hex).mulScalar(emissive);
    m.gloss = 0.35;
    if (opacity < 1) { m.opacity = opacity; m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; }
    m.update();
    return m;
  };
  const M = {
    white: mat('#fff6ea', 0.35),
    iris: mat('#d98a1f', 0.45),
    pupil: mat('#241207', 0.1),
    shine: mat('#ffffff', 0.9),
    lash: mat('#2a1608', 0.05),
    brow: mat('#4a2c14', 0.05),
    blush: mat('#e88a72', 0.3, 0.55),
    mouth: mat('#9c4a3c', 0.15),
    nose: mat('#d9a37e', 0.1),
  };
  const piece = (parent, type, material, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
    const e = new pc.Entity();
    e.addComponent('render', { type, material });
    e.setLocalPosition(x, y, z);
    e.setLocalScale(sx, sy, sz);
    e.setLocalEulerAngles(rx, ry, rz);
    e.render.castShadows = false;
    parent.addChild(e);
    return e;
  };

  // Centros de ojo medidos sobre el modelo (puntos ámbar originales).
  const eyeCenters = [
    { x: -0.048, y: 1.545, side: -1 },
    { x: 0.022, y: 1.547, side: 1 },
  ];
  const eyes = eyeCenters.map(({ x, y, side }) => {
    const eye = new pc.Entity('ojo');
    eye.setLocalPosition(x, y, 0.126);
    group.addChild(eye);
    // Blanco almendrado, iris, pupila y brillo.
    piece(eye, 'sphere', M.white, 0, 0, 0, 0.036, 0.023, 0.012);
    const iris = new pc.Entity('iris');
    eye.addChild(iris);
    piece(iris, 'sphere', M.iris, 0, 0.0005, 0.0045, 0.017, 0.019, 0.008);
    piece(iris, 'sphere', M.pupil, 0, 0.0005, 0.0075, 0.0075, 0.010, 0.005);
    piece(iris, 'sphere', M.shine, 0.0035, 0.0045, 0.0095, 0.0045, 0.0045, 0.003);
    piece(iris, 'sphere', M.shine, -0.003, -0.0035, 0.0095, 0.0025, 0.0025, 0.002);
    // Pestaña superior en tres tramos con rabillo exterior.
    piece(eye, 'box', M.lash, -0.011 * side, 0.0105, 0.004, 0.016, 0.0035, 0.004, 0, 0, 14 * side);
    piece(eye, 'box', M.lash, 0, 0.0125, 0.004, 0.018, 0.004, 0.004);
    piece(eye, 'box', M.lash, 0.012 * side, 0.011, 0.004, 0.015, 0.0035, 0.004, 0, 0, -20 * side);
    // Ceja y rubor.
    piece(group, 'box', M.brow, x + 0.002 * side, y + 0.030, 0.124, 0.034, 0.0045, 0.005, 0, 0, -7 * side);
    piece(group, 'sphere', M.blush, x + 0.016 * side, y - 0.030, 0.118, 0.030, 0.013, 0.006);
    return { group: eye, iris };
  });

  // Nariz y boca (centro de cara x≈-0.013).
  piece(group, 'sphere', M.nose, -0.013, 1.520, 0.128, 0.007, 0.011, 0.007);
  piece(group, 'box', M.mouth, -0.018, 1.494, 0.124, 0.011, 0.0032, 0.004, 0, 0, -12);
  piece(group, 'box', M.mouth, -0.008, 1.494, 0.124, 0.011, 0.0032, 0.004, 0, 0, 12);

  return { group, eyes };
}
