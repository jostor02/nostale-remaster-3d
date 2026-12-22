/**
 * Kaen — espadachín protagonista, formato «lego» poliédrico procedural.
 *
 * Decisión de Jose (2026-12-22): el modelo OBJ segmentado se veía roto
 * (piezas desgarradas, colores lavados), así que volvemos al personaje
 * procedural poliédrico con mejor movilidad y lo mejoramos poco a poco
 * desde ahí, con la cara detallada del concepto/captura.
 *
 * - Construido con primitivas y mallas low-poly propias (planas, facetadas).
 * - Jerarquía verdadera: pelvis → torso → cabeza/brazos; pelvis → piernas.
 *   Cada pieza rota entera desde su pivote, con solape en las juntas
 *   (hombreras, manguitos, rodilleras, caña de bota) para que nada se abra.
 * - Andar/correr por trayectoria de pie con IK de dos huesos: la fase avanza
 *   por distancia recorrida y en apoyo el pie retrocede exactamente a la
 *   velocidad del cuerpo (sin patinar; ver gaitParams()).
 * - Cara detallada: ojos ámbar con iris/pupila/brillo, pestañas, cejas,
 *   nariz, boca, rubor, parpadeo y pupilas que miran.
 * - El OBJ de Jose queda en assets/ como referencia; ya no se carga.
 */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const D2R = Math.PI / 180;

// ---------- Mallas low-poly planas (facetadas a propósito) ----------
function flatMesh(pc, device, tris) {
  // tris: array de [x,y,z] en múltiplos de 3 (triángulos sin indexar).
  const pos = [], nor = [], idx = [];
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i], b = tris[i + 1], c = tris[i + 2];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) { pos.push(p[0], p[1], p[2]); nor.push(nx, ny, nz); idx.push(idx.length); }
  }
  const mesh = new pc.Mesh(device);
  mesh.setPositions(pos); mesh.setNormals(nor); mesh.setIndices(idx); mesh.update();
  return mesh;
}
function quad(t, a, b, c, d) { t.push(a, b, c, a, c, d); }

// Caja/frustum centrado: anchos arriba/abajo, profundidades arriba/abajo, alto.
function frustum(pc, device, wt, wb, dt, db, h) {
  const y = h / 2, t = [];
  const T = [[-wt/2,y,dt/2],[wt/2,y,dt/2],[wt/2,y,-dt/2],[-wt/2,y,-dt/2]];
  const B = [[-wb/2,-y,db/2],[wb/2,-y,db/2],[wb/2,-y,-db/2],[-wb/2,-y,-db/2]];
  quad(t, T[3], T[2], T[1], T[0]);           // arriba
  quad(t, B[0], B[1], B[2], B[3]);           // abajo
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(t, B[i], B[j], T[j], T[i]); }
  return flatMesh(pc, device, t);
}
// Cilindro/cono facetado centrado (eje Y).
function cyl(pc, device, rt, rb, h, seg = 9) {
  const y = h / 2, t = [];
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
    const T0 = [Math.sin(a0)*rt, y, Math.cos(a0)*rt], T1 = [Math.sin(a1)*rt, y, Math.cos(a1)*rt];
    const B0 = [Math.sin(a0)*rb, -y, Math.cos(a0)*rb], B1 = [Math.sin(a1)*rb, -y, Math.cos(a1)*rb];
    quad(t, B0, B1, T1, T0);
    t.push([0, y, 0], T1, T0);
    t.push([0, -y, 0], B0, B1);
  }
  return flatMesh(pc, device, t);
}
// Esfera facetada centrada.
function ball(pc, device, r, seg = 10, rings = 7) {
  const t = [], P = (i, j) => {
    const th = i / seg * Math.PI * 2, ph = j / rings * Math.PI;
    return [r * Math.sin(ph) * Math.sin(th), r * Math.cos(ph), r * Math.sin(ph) * Math.cos(th)];
  };
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++)
    quad(t, P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j));
  return flatMesh(pc, device, t);
}
// Toro facetado (bufanda), eje Y.
function torus(pc, device, R, r, seg = 14, tube = 7) {
  const t = [], P = (i, j) => {
    const a = i / seg * Math.PI * 2, b = j / tube * Math.PI * 2;
    const rr = R + r * Math.cos(b);
    return [rr * Math.sin(a), r * Math.sin(b), rr * Math.cos(a)];
  };
  for (let i = 0; i < seg; i++) for (let j = 0; j < tube; j++)
    quad(t, P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1));
  return flatMesh(pc, device, t);
}
// Lámina trapezoidal (capa): cuelga desde y=0 hacia -Y, en el plano XY.
function capeSheet(pc, device, wTop, wBot, len) {
  const t = [], rows = 4;
  const P = (fx, j) => {
    const v = j / rows, w = lerp(wTop, wBot, v);
    return [fx * w / 2, -v * len, -0.10 * v * v]; // se curva hacia atrás
  };
  for (let j = 0; j < rows; j++) {
    quad(t, P(-1, j + 1), P(0, j + 1), P(0, j), P(-1, j));
    quad(t, P(0, j + 1), P(1, j + 1), P(1, j), P(0, j));
  }
  return flatMesh(pc, device, t);
}

export async function buildKaen(pc, app) {
  const device = app.graphicsDevice;

  // ---------- Materiales saturados (nada de lavado) ----------
  function mat(r, g, b, opts = {}) {
    const m = new pc.StandardMaterial();
    m.diffuse = new pc.Color(r, g, b);
    // Un toque de emisión del propio color: lee como toon y no se lava con la luz.
    const e = opts.emissive !== undefined ? opts.emissive : 0.16;
    m.emissive = new pc.Color(r * e, g * e, b * e);
    m.gloss = opts.gloss !== undefined ? opts.gloss : 0.18;
    m.metalness = opts.metal || 0;
    m.specular = new pc.Color(0.08, 0.08, 0.08);
    if (opts.double) m.cull = pc.CULLFACE_NONE;
    if (opts.alpha !== undefined) { m.opacity = opts.alpha; m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; }
    m.update();
    return m;
  }
  const M = {
    skin:     mat(0.92, 0.54, 0.35),
    skinDark: mat(0.82, 0.47, 0.30),
    hair:     mat(0.34, 0.17, 0.07),
    hairLite: mat(0.58, 0.32, 0.13),
    crimson:  mat(0.78, 0.07, 0.15),
    cape:     mat(0.09, 0.12, 0.32, { double: true }),
    lining:   mat(0.62, 0.09, 0.17, { double: true }),
    ivory:    mat(0.99, 0.93, 0.79),
    cuirass:  mat(0.15, 0.18, 0.34, { gloss: 0.4 }),
    cuirass2: mat(0.22, 0.26, 0.46, { gloss: 0.4 }),
    gold:     mat(0.98, 0.64, 0.12, { gloss: 0.65, metal: 0.35, emissive: 0.22 }),
    leather:  mat(0.44, 0.25, 0.12),
    boot:     mat(0.32, 0.18, 0.09),
    trousers: mat(0.20, 0.23, 0.40),
    flame:    mat(0.98, 0.42, 0.05, { emissive: 0.55 }),
    flameIn:  mat(1.00, 0.78, 0.20, { emissive: 0.7 }),
    white:    mat(1, 1, 1, { emissive: 0.35 }),
    iris:     mat(0.96, 0.52, 0.06, { emissive: 0.5 }),
    pupil:    mat(0.05, 0.03, 0.03, { emissive: 0.05 }),
    lash:     mat(0.16, 0.08, 0.05, { emissive: 0.05 }),
    mouth:    mat(0.55, 0.22, 0.20),
    blush:    mat(0.98, 0.45, 0.42, { alpha: 0.5, emissive: 0.3 }),
    steel:    mat(0.75, 0.80, 0.90, { gloss: 0.8, metal: 0.6 }),
  };

  // ---------- Geometrías reutilizables ----------
  const G = {
    ballS: ball(pc, device, 1, 10, 7),
    ballFace: ball(pc, device, 1, 12, 9),
    cyl9: cyl(pc, device, 1, 1, 1, 9),
    cone9: cyl(pc, device, 0.02, 1, 1, 9),
    spike: cyl(pc, device, 0.01, 1, 1, 6),
    box: frustum(pc, device, 1, 1, 1, 1, 1),
  };
  const frustumCache = new Map();
  function fr(wt, wb, dt, db, h) {
    const k = [wt, wb, dt, db, h].join(',');
    if (!frustumCache.has(k)) frustumCache.set(k, frustum(pc, device, wt, wb, dt, db, h));
    return frustumCache.get(k);
  }

  function ent(parent, name, x = 0, y = 0, z = 0) {
    const e = new pc.Entity(name);
    e.setLocalPosition(x, y, z);
    parent.addChild(e);
    return e;
  }
  function part(parent, name, mesh, material, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
    const e = ent(parent, name, x, y, z);
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, material)] });
    e.render.castShadows = true;
    e.setLocalScale(sx, sy, sz);
    e.setLocalEulerAngles(rx, ry, rz);
    return e;
  }
  const box = (p, n, m, x, y, z, sx, sy, sz, rx=0, ry=0, rz=0) => part(p, n, G.box, m, x, y, z, sx, sy, sz, rx, ry, rz);
  const sph = (p, n, m, x, y, z, sx, sy, sz, rx=0, ry=0, rz=0) => part(p, n, G.ballS, m, x, y, z, sx, sy, sz, rx, ry, rz);
  const cylP = (p, n, m, x, y, z, r, h, rz=0, rx=0) => part(p, n, G.cyl9, m, x, y, z, r, h, r, rx, 0, rz);
  const spike = (p, n, m, x, y, z, r, len, rx=0, ry=0, rz=0) => part(p, n, G.spike, m, x, y, z, r, len, r * 0.55, rx, ry, rz);

  // ---------- Jerarquía ----------
  const root = new pc.Entity('kaen');
  const pelvis = ent(root, 'pelvis', 0, 0.94, 0);

  // Pelvis, cinturón, faldones (tassets), vaina.
  part(pelvis, 'hips', fr(0.30, 0.27, 0.21, 0.19, 0.20), M.trousers, 0, 0.0, 0);
  box(pelvis, 'belt', M.leather, 0, 0.10, 0, 0.315, 0.075, 0.225);
  box(pelvis, 'buckle', M.gold, 0, 0.10, 0.118, 0.075, 0.055, 0.02);
  box(pelvis, 'pouch', M.leather, 0.17, 0.02, 0.05, 0.09, 0.12, 0.06, 0, 0, -6);
  const tassets = [];
  for (const s of [-1, 1]) {
    const hip = ent(pelvis, 'tassetHip' + s, s * 0.155, 0.06, 0);
    part(hip, 'tasset', fr(0.13, 0.16, 0.035, 0.035, 0.30), M.cuirass, s * 0.02, -0.15, 0, 1, 1, 1, 0, 0, s * 7);
    box(hip, 'tassetTrim', M.gold, s * 0.035, -0.285, 0.005, 0.155, 0.025, 0.04, 0, 0, s * 7);
    tassets.push({ pivot: hip, side: s, ang: 0, vel: 0 });
    const front = ent(pelvis, 'tassetFront' + s, s * 0.085, 0.06, 0.105);
    part(front, 'tassetF', fr(0.11, 0.135, 0.03, 0.03, 0.26), M.cuirass2, 0, -0.13, 0.01, 1, 1, 1, 8, s * -10, 0);
    box(front, 'tassetFTrim', M.gold, 0, -0.25, 0.03, 0.13, 0.022, 0.035, 8, s * -10, 0);
    tassets.push({ pivot: front, side: s, front: true, ang: 0, vel: 0 });
  }
  // Vaina a la cadera izquierda (su izquierda = +X mirando a +Z... personaje mira +Z, izquierda +X)
  const scabbard = ent(pelvis, 'scabbard', 0.19, 0.10, -0.02);
  part(scabbard, 'sheath', fr(0.055, 0.035, 0.085, 0.055, 0.60), M.leather, 0, -0.30, 0);
  box(scabbard, 'sheathTip', M.gold, 0, -0.60, 0, 0.045, 0.07, 0.065);
  box(scabbard, 'sheathBand', M.gold, 0, -0.10, 0, 0.065, 0.04, 0.095);
  cylP(scabbard, 'grip', M.boot, 0, 0.09, 0, 0.022, 0.16);
  box(scabbard, 'guard', M.gold, 0, 0.015, 0, 0.16, 0.028, 0.05);
  sph(scabbard, 'pommel', M.gold, 0, 0.19, 0, 0.032, 0.032, 0.032);
  scabbard.setLocalEulerAngles(14, 0, -10);
  const scabbardSpring = { pivot: scabbard, ang: 0, vel: 0 };

  // ---------- Piernas (IK dos huesos) ----------
  const THIGH = 0.42, SHIN = 0.42, ANKLE_Y = 0.10;
  function buildLeg(side) {
    const hip = ent(pelvis, 'hip' + side, side * 0.11, -0.02, 0);
    sph(hip, 'hipBall', M.trousers, 0, 0, 0, 0.095, 0.095, 0.095); // solape junta
    part(hip, 'thigh', fr(0.15, 0.115, 0.16, 0.125, THIGH + 0.08), M.trousers, 0, -THIGH / 2 + 0.02, 0);
    const knee = ent(hip, 'knee' + side, 0, -THIGH, 0);
    sph(knee, 'kneeGuard', M.cuirass, 0, 0, 0.04, 0.065, 0.075, 0.055); // solape + rodillera
    box(knee, 'kneeTrim', M.gold, 0, 0.02, 0.095, 0.09, 0.025, 0.02);
    part(knee, 'shin', fr(0.115, 0.09, 0.125, 0.10, SHIN + 0.06), M.trousers, 0, -SHIN / 2 + 0.02, 0);
    // Caña de bota alta solapando la espinilla.
    part(knee, 'bootShaft', fr(0.13, 0.115, 0.145, 0.13, 0.30), M.boot, 0, -SHIN + 0.13, 0);
    box(knee, 'bootStrap', M.leather, 0, -SHIN + 0.24, 0, 0.14, 0.045, 0.155);
    box(knee, 'bootBuckle', M.gold, side * 0.072, -SHIN + 0.24, 0, 0.02, 0.04, 0.05);
    const ankle = ent(knee, 'ankle' + side, 0, -SHIN, 0);
    box(ankle, 'bootFoot', M.boot, 0, -0.055, 0.045, 0.105, 0.09, 0.26);
    part(ankle, 'bootToe', fr(0.10, 0.085, 0.10, 0.16, 0.075), M.boot, 0, -0.062, 0.20, 1, 1, 1, 90, 0, 0);
    box(ankle, 'bootSole', M.leather, 0, -0.098, 0.06, 0.11, 0.025, 0.30);
    return { side, hip, knee, ankle };
  }
  const legL = buildLeg(-1), legR = buildLeg(1);

  // ---------- Torso ----------
  const torso = ent(pelvis, 'torso', 0, 0.08, 0);
  part(torso, 'cuirass', fr(0.355, 0.27, 0.24, 0.20, 0.40), M.cuirass, 0, 0.20, 0);
  part(torso, 'chestPlate', fr(0.29, 0.24, 0.05, 0.05, 0.30), M.cuirass2, 0, 0.23, 0.115, 1, 1, 1, -4, 0, 0);
  box(torso, 'chestTrimTop', M.gold, 0, 0.385, 0.105, 0.315, 0.03, 0.05, -6, 0, 0);
  box(torso, 'chestTrimBot', M.gold, 0, 0.045, 0.105, 0.265, 0.028, 0.045);
  for (const s of [-1, 1]) box(torso, 'chestTrimSide' + s, M.gold, s * 0.145, 0.21, 0.10, 0.025, 0.32, 0.04, 0, 0, s * -5);
  // Emblema de llama (pecho y espalda).
  for (const f of [1, -1]) {
    const emb = ent(torso, 'emblem' + f, 0, 0.24, f * 0.145);
    spike(emb, 'flameOut', M.flame, 0, 0.01, 0, 0.048, 0.16, 0, 0, 0);
    spike(emb, 'flameIn', M.flameIn, 0, -0.015, f * 0.012, 0.026, 0.105, 0, 0, 0);
    sph(emb, 'flameBase', M.flame, 0, -0.075, 0, 0.045, 0.035, 0.02);
  }
  // Faja carmesí bajo la coraza.
  box(torso, 'sash', M.crimson, 0, 0.005, 0, 0.325, 0.07, 0.235);

  // Capa corta con forro rojo (muelle).
  const capePivot = ent(torso, 'capePivot', 0, 0.40, -0.13);
  part(capePivot, 'cape', capeSheet(pc, device, 0.40, 0.52, 0.58), M.cape, 0, 0, -0.015);
  part(capePivot, 'capeLining', capeSheet(pc, device, 0.42, 0.55, 0.60), M.lining, 0, -0.012, 0.002);
  box(capePivot, 'capeTrim', M.gold, 0, -0.575, -0.105, 0.50, 0.028, 0.02, 12, 0, 0);
  box(capePivot, 'capeClaspBar', M.gold, 0, 0.01, 0.02, 0.30, 0.03, 0.03);
  const capeSpring = { pivot: capePivot, ang: 0, vel: 0 };

  // Bufanda carmesí + colas con muelle.
  const scarf = ent(torso, 'scarf', 0, 0.425, 0.01);
  part(scarf, 'scarfRing', torus(pc, device, 0.115, 0.045), M.crimson, 0, 0, 0, 1, 0.85, 1, 8, 0, 0);
  sph(scarf, 'scarfKnot', M.crimson, 0.065, -0.03, 0.11, 0.04, 0.038, 0.038);
  const scarfTails = [];
  for (const s of [-1, 1]) {
    const tail = ent(scarf, 'scarfTail' + s, s * 0.075, -0.04, -0.10);
    part(tail, 'tail', fr(0.085, 0.11, 0.025, 0.025, 0.34), M.crimson, 0, -0.17, 0);
    box(tail, 'tailTrim', M.gold, 0, -0.325, 0, 0.11, 0.025, 0.03);
    scarfTails.push({ pivot: tail, side: s, ang: 0, vel: 0 });
  }

  // ---------- Brazos ----------
  function buildArm(side) {
    const shoulder = ent(torso, 'shoulder' + side, side * 0.215, 0.345, 0);
    // Hombrera con solape sobre el hombro.
    sph(shoulder, 'pauldron', M.cuirass, side * 0.02, 0.035, 0, 0.09, 0.075, 0.09);
    box(shoulder, 'pauldronTrim', M.gold, side * 0.03, -0.03, 0, 0.14, 0.028, 0.17, 0, 0, side * 8);
    part(shoulder, 'upperArm', fr(0.12, 0.095, 0.125, 0.10, 0.32), M.ivory, side * 0.015, -0.15, 0);
    box(shoulder, 'sleeveBand', M.crimson, side * 0.015, -0.24, 0, 0.115, 0.045, 0.12);
    const elbow = ent(shoulder, 'elbow' + side, side * 0.02, -0.30, 0);
    box(elbow, 'elbowCuff', M.ivory, 0, 0, 0, 0.105, 0.09, 0.11); // solape
    part(elbow, 'forearm', fr(0.09, 0.075, 0.095, 0.08, 0.28), M.ivory, 0, -0.13, 0);
    part(elbow, 'bracer', fr(0.105, 0.092, 0.11, 0.098, 0.17), M.leather, 0, -0.185, 0);
    box(elbow, 'bracerTrim', M.gold, 0, -0.105, 0, 0.12, 0.025, 0.125);
    const wrist = ent(elbow, 'wrist' + side, 0, -0.28, 0);
    box(wrist, 'gloveCuff', M.leather, 0, -0.01, 0, 0.10, 0.06, 0.105);
    box(wrist, 'palm', M.leather, 0, -0.085, 0.005, 0.082, 0.10, 0.045);
    for (let i = 0; i < 4; i++)
      box(wrist, 'finger' + i, M.leather, -0.030 + i * 0.020, -0.165, 0.008, 0.016, 0.075 - Math.abs(i - 1.5) * 0.012, 0.034, 6, 0, 0);
    box(wrist, 'thumb', M.leather, -side * 0.05, -0.10, 0.02, 0.02, 0.07, 0.034, 0, 0, side * 28);
    return { side, shoulder, elbow, wrist };
  }
  const armL = buildArm(-1), armR = buildArm(1);

  // ---------- Cabeza y cara detallada ----------
  const headPivot = ent(torso, 'headPivot', 0, 0.44, 0);
  cylP(headPivot, 'neck', M.skin, 0, -0.01, 0, 0.045, 0.10);
  const head = ent(headPivot, 'head', 0, 0.13, 0);
  part(head, 'skull', G.ballFace, M.skin, 0, 0.01, 0, 0.112, 0.136, 0.116);
  // Mandíbula/barbilla anime: cuña suave bajo la cara.
  part(head, 'jaw', fr(0.13, 0.055, 0.11, 0.06, 0.11), M.skin, 0, -0.105, 0.028, 1, 1, 1, 10, 0, 0);
  for (const s of [-1, 1]) sph(head, 'ear' + s, M.skin, s * 0.117, -0.01, 0, 0.022, 0.038, 0.03);

  // Ojos: blanco almendrado, iris ámbar, pupila, brillo, pestañas.
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = ent(head, 'eye' + s, s * 0.044, 0.012, 0.10);
    eye.setLocalEulerAngles(-4, s * 14, 0);
    sph(eye, 'eyeWhite', M.white, 0, 0, 0, 0.026, 0.034, 0.013);
    const irisG = ent(eye, 'irisG', 0, 0, 0.010);
    sph(irisG, 'iris', M.iris, 0, 0.001, 0, 0.016, 0.024, 0.009);
    sph(irisG, 'pupil', M.pupil, 0, 0.001, 0.007, 0.0075, 0.014, 0.005);
    sph(irisG, 'highlight', M.white, -0.007, 0.013, 0.012, 0.006, 0.006, 0.004);
    sph(irisG, 'highlight2', M.white, 0.008, -0.012, 0.011, 0.0035, 0.0035, 0.003);
    // Pestaña superior gruesa en tres tramos + rabillo.
    box(eye, 'lashC', M.lash, 0, 0.034, 0.006, 0.050, 0.011, 0.014, 0, 0, s * -4);
    box(eye, 'lashIn', M.lash, -s * 0.026, 0.027, 0.004, 0.026, 0.009, 0.012, 0, 0, s * 26);
    box(eye, 'lashOut', M.lash, s * 0.029, 0.029, 0.002, 0.030, 0.010, 0.012, 0, 0, s * -34);
    box(eye, 'lidLow', M.skinDark, 0, -0.034, 0.004, 0.040, 0.006, 0.010, 0, 0, s * 3);
    // Ceja.
    box(head, 'brow' + s, M.hair, s * 0.045, 0.068, 0.104, 0.052, 0.011, 0.014, -6, s * 12, s * -9);
    // Rubor.
    sph(head, 'blush' + s, M.blush, s * 0.072, -0.038, 0.092, 0.030, 0.016, 0.010, 0, s * 28, 0);
    eyes.push({ eye, irisG, side: s });
  }
  // Nariz y boca.
  spike(head, 'nose', M.skinDark, 0, -0.022, 0.118, 0.013, 0.035, 102, 0, 0);
  box(head, 'mouth', M.mouth, 0, -0.078, 0.104, 0.034, 0.008, 0.010, 8, 0, 0);
  box(head, 'lipLow', M.blush, 0, -0.089, 0.100, 0.024, 0.007, 0.008, 8, 0, 0);

  // Pelo castaño en capas: casco, flequillo de puntas, laterales, espalda, trenza.
  const hair = ent(head, 'hair', 0, 0.02, -0.012);
  part(hair, 'hairCap', G.ballFace, M.hair, 0, 0.038, -0.02, 0.128, 0.138, 0.13);
  part(hair, 'hairBack', fr(0.20, 0.15, 0.10, 0.07, 0.34), M.hair, 0, -0.10, -0.095, 1, 1, 1, 7, 0, 0);
  const fringe = [[-0.085, 0.10, 0.085, 24], [-0.045, 0.125, 0.10, 10], [0, 0.135, 0.105, 0], [0.045, 0.125, 0.10, -10], [0.085, 0.10, 0.085, -24]];
  fringe.forEach(([x, y, z, rz], i) =>
    spike(hair, 'fringe' + i, i % 2 ? M.hairLite : M.hair, x, y - 0.075, z, 0.036, 0.19, 168, 0, rz));
  for (const s of [-1, 1]) {
    spike(hair, 'sideLock' + s, M.hair, s * 0.122, -0.045, 0.045, 0.036, 0.26, 176, 0, s * 9);
    spike(hair, 'sideLock2' + s, M.hairLite, s * 0.118, -0.02, -0.03, 0.032, 0.22, 172, 0, s * 14);
    spike(hair, 'topSpike' + s, M.hair, s * 0.05, 0.16, -0.035, 0.036, 0.13, -34, 0, s * -38);
  }
  spike(hair, 'topSpikeC', M.hairLite, 0, 0.17, -0.05, 0.038, 0.14, -42, 0, 6);
  // Trenza lateral sobre el pecho (derecha del personaje, -X).
  const braid = ent(head, 'braid', -0.138, -0.06, 0.085);
  for (let i = 0; i < 6; i++) {
    const bx = (i % 2 ? 0.016 : -0.016), by = -0.045 - i * 0.052;
    sph(braid, 'braidSeg' + i, i % 2 ? M.hairLite : M.hair, bx, by, 0.01 + i * 0.004, 0.034, 0.040, 0.034, 0, 0, i % 2 ? -24 : 24);
  }
  cylP(braid, 'braidTie', M.crimson, 0, -0.375, 0.035, 0.026, 0.035);
  spike(braid, 'braidTip', M.hair, 0, -0.44, 0.04, 0.026, 0.11, 180, 0, 0);
  const braidSpring = { pivot: braid, ang: 0, vel: 0 };

  // Sombra de contacto suave (además de la sombra del sol).
  const blobMat = mat(0.05, 0.04, 0.10, { alpha: 0.38, emissive: 0 });
  const blob = new pc.Entity('contactShadow');
  blob.addComponent('render', { meshInstances: [new pc.MeshInstance(cyl(pc, device, 1, 1, 1, 20), blobMat)] });
  blob.setLocalScale(0.42, 0.006, 0.42);
  blob.setPosition(0, 0.004, 0);
  app.root.addChild(blob);

  // ---------- Animación ----------
  const S = {
    t: 0, phase: 0, prevSpeed: 0, prevYaw: null, yawRate: 0,
    blinkT: 2.4, blink: 0, landT: 9, wasAir: 0, frozen: null,
    gazeX: 0, gazeY: 0,
  };
  function spring(sp, target, dt, stiff = 42, damp = 7.5) {
    const acc = (target - sp.ang) * stiff - sp.vel * damp;
    sp.vel += acc * dt; sp.ang += sp.vel * dt;
    return sp.ang;
  }
  // Parámetros de zancada según velocidad (suavizados en update).
  function gaitParams(speed) {
    const run = clamp((speed - 2.1) / 1.7, 0, 1);
    const D = lerp(1.15, 2.35, run);          // distancia por ciclo completo (m)
    const sf = lerp(0.60, 0.36, run);         // fracción de apoyo
    const A = D * sf / 2;                     // semiamplitud del pie en apoyo
    // En apoyo: el pie recorre 2A en sf del ciclo; el cuerpo avanza D·sf.
    // 2A = D·sf ⇒ velocidad del pie = -velocidad del cuerpo ⇒ residual 0.
    return { run, D, sf, A, supportTravel: 2 * A, bodyTravel: D * sf, residual: Math.abs(2 * A - D * sf) };
  }
  // Trayectoria del pie (local, z adelante) para una fase p∈[0,1).
  function footTarget(p, gp, side, speed) {
    const { D, sf, A } = gp;
    let z, y = ANKLE_Y, toe = 0;
    if (p < sf) { // apoyo: retroceso lineal exacto a velocidad del cuerpo
      const u = p / sf;
      z = lerp(A, -A, u);
      toe = u > 0.78 ? (u - 0.78) / 0.22 : 0; // impulso por la punta
      y += toe * 0.035;
    } else {      // balanceo: Hermite, aterriza ya retrocediendo a velocidad del cuerpo
      const u = (p - sf) / (1 - sf);
      const m0 = -0.25 * D * (1 - sf), m1 = -D * (1 - sf); // pendientes dz/du
      const u2 = u * u, u3 = u2 * u;
      z = (2*u3 - 3*u2 + 1) * (-A) + (u3 - 2*u2 + u) * m0 + (-2*u3 + 3*u2) * A + (u3 - u2) * m1;
      const lift = lerp(0.10, 0.19, gp.run);
      y += lift * Math.pow(Math.sin(Math.PI * u), 0.85);
      toe = -0.35 * Math.sin(Math.PI * u); // punta hacia abajo en balanceo
    }
    return { x: side * lerp(0.115, 0.10, gp.run), y, z, toe };
  }
  function solveLeg(leg, target, pelvisY, pelvisYawDeg) {
    // Cadera en espacio raíz (aprox. con guiñada de pelvis).
    const py = pelvisYawDeg * D2R;
    const hx = leg.side * 0.11 * Math.cos(py), hz = -leg.side * 0.11 * Math.sin(py);
    const hy = pelvisY - 0.02;
    let dz = target.z - hz, dy = target.y - hy;
    let dist = Math.hypot(dz, dy);
    const maxD = THIGH + SHIN - 0.015;
    if (dist > maxD) { dz *= maxD / dist; dy *= maxD / dist; dist = maxD; }
    dist = Math.max(dist, 0.25);
    const phi = Math.atan2(dz, -dy); // ángulo desde la vertical, + adelante
    const cosA = clamp((THIGH*THIGH + dist*dist - SHIN*SHIN) / (2 * THIGH * dist), -1, 1);
    const thighPhi = phi + Math.acos(cosA); // rodilla adelante
    const cosK = clamp((THIGH*THIGH + SHIN*SHIN - dist*dist) / (2 * THIGH * SHIN), -1, 1);
    const bend = Math.PI - Math.acos(cosK);
    const shinPhi = thighPhi - bend;
    leg.hip.setLocalEulerAngles(-thighPhi / D2R, 0, leg.side * 2.5);
    leg.knee.setLocalEulerAngles(bend / D2R, 0, 0);
    // Tobillo: pie plano + impulso por la punta.
    leg.ankle.setLocalEulerAngles(shinPhi / D2R + (target.toe || 0) * 42, 0, 0);
  }

  function update(dtRaw, speed, air, vy) {
    const dt = clamp(dtRaw, 0.0001, 0.05);
    S.t += dt;
    const t = S.t;
    if (S.frozen) { speed = S.frozen.speed; air = S.frozen.air || 0; }
    const gp = gaitParams(speed);
    const move = clamp(speed / 1.1, 0, 1);
    const accel = (speed - S.prevSpeed) / dt; S.prevSpeed = speed;

    // Guiñada del mundo (para inclinación al girar).
    const yaw = root.getEulerAngles().y;
    if (S.prevYaw === null) S.prevYaw = yaw;
    let dyaw = ((yaw - S.prevYaw + 540) % 360) - 180;
    S.prevYaw = yaw;
    S.yawRate += (dyaw / dt - S.yawRate) * Math.min(1, dt * 8);

    // Fase por distancia recorrida (clave para no patinar).
    if (S.frozen) S.phase = S.frozen.phase;
    else if (speed > 0.04 && air < 0.5) S.phase = (S.phase + speed * dt / gp.D) % 1;

    // Aterrizaje: flexión.
    if (S.wasAir > 0.5 && air <= 0.5) S.landT = 0;
    S.wasAir = air; S.landT += dt;
    const landDip = S.landT < 0.45 ? Math.sin(S.landT / 0.45 * Math.PI) * 0.075 : 0;

    // Respiración e idle vivo.
    const breath = Math.sin(t * 1.9);
    const idleSway = Math.sin(t * 0.9) * (1 - move);
    // Rebote de pelvis: dos por ciclo andando, vuelo corriendo.
    const bobAmp = lerp(0.018, 0.05, gp.run) * move;
    const bob = -Math.abs(Math.sin(S.phase * Math.PI * 2)) * bobAmp
      + (gp.run > 0.1 ? Math.sin(S.phase * Math.PI * 4) * 0.012 * gp.run * move : 0);
    const pelvisY = 0.94 + bob - landDip - air * 0.03 + breath * 0.004 * (1 - move);
    pelvis.setLocalPosition(idleSway * 0.012, pelvisY, 0);
    const pelvisYaw = Math.sin(S.phase * Math.PI * 2) * lerp(7, 11, gp.run) * move + idleSway * 2;
    const pelvisRoll = Math.sin(S.phase * Math.PI * 2 + 0.6) * lerp(3.5, 5, gp.run) * move;
    pelvis.setLocalEulerAngles(lerp(2, 7, gp.run) * move, pelvisYaw, pelvisRoll);

    // Torso: contrarrotación, inclinación por aceleración/frenada y giro.
    const lean = clamp(accel * 1.6, -7, 10) + lerp(1.5, 9, gp.run) * move + air * 6 + landDip * 90;
    torso.setLocalEulerAngles(
      lean + breath * 1.1 * (1 - move),
      -pelvisYaw * 0.75 + idleSway * 3,
      -pelvisRoll * 0.7 + clamp(-S.yawRate * 0.045, -9, 9) * move);
    const chest = 1 + breath * 0.012 * (1 - move * 0.6);
    torso.setLocalScale(chest, 1, chest);

    // Cabeza: mirada viva, estable al correr.
    const gazeYaw = (Math.sin(t * 0.53) * 13 + Math.sin(t * 1.31) * 5) * (1 - move * 0.75)
      + clamp(S.yawRate * 0.10, -16, 16) * move;
    const gazePitch = (Math.sin(t * 0.71 + 1.3) * 5 - 1) * (1 - move * 0.6) - gp.run * move * 3;
    headPivot.setLocalEulerAngles(gazePitch - lean * 0.35, gazeYaw, Math.sin(t * 0.47) * 2.2 * (1 - move));
    // Pupilas siguen la mirada; parpadeo.
    S.gazeX += (clamp(gazeYaw / 22, -1, 1) - S.gazeX) * Math.min(1, dt * 6);
    S.gazeY += (clamp(-gazePitch / 14, -1, 1) - S.gazeY) * Math.min(1, dt * 6);
    S.blinkT -= dt;
    if (S.blinkT <= 0) { S.blink = 0.16; S.blinkT = 2.6 + (Math.sin(t * 12.9898) * 0.5 + 0.5) * 2.2; }
    if (S.blink > 0) S.blink -= dt;
    const lid = S.blink > 0 ? Math.max(0.08, Math.abs(S.blink - 0.08) / 0.08) : 1;
    for (const e of eyes) {
      e.eye.setLocalScale(1, lid, 1);
      e.irisG.setLocalPosition(S.gazeX * 0.009, S.gazeY * 0.007, 0.010);
    }

    // Brazos en contrafase con las piernas.
    for (const arm of [armL, armR]) {
      const ph = S.phase * Math.PI * 2 + (arm.side < 0 ? 0 : Math.PI);
      const swing = Math.cos(ph) * lerp(26, 44, gp.run) * move;
      const idleArm = Math.sin(t * 1.9 + arm.side) * 2.5 * (1 - move);
      const airArm = air * (arm.side < 0 ? -38 : -52) + air * Math.sin(t * 7 + arm.side * 2) * 6;
      arm.shoulder.setLocalEulerAngles(
        -swing + idleArm + airArm - landDip * 160,
        0,
        arm.side * (7 + breath * 1.2 * (1 - move) + air * 16));
      const elbowBend = lerp(14, 62, gp.run) * move + 9 * (1 - move)
        + Math.max(0, Math.cos(ph)) * lerp(8, 22, gp.run) * move + air * 34 + landDip * 220;
      arm.elbow.setLocalEulerAngles(-elbowBend, 0, arm.side * 3);
      arm.wrist.setLocalEulerAngles(-8 - Math.cos(ph) * 7 * move, 0, 0);
    }

    // Piernas: trayectoria de pie → IK. Mezcla idle/andar/aire.
    for (const leg of [legL, legR]) {
      const p = (S.phase + (leg.side < 0 ? 0 : 0.5)) % 1;
      const gait = footTarget(p, gp, leg.side, speed);
      const idle = { x: leg.side * 0.125, y: ANKLE_Y, z: leg.side < 0 ? 0.015 : -0.015, toe: 0 };
      const airT = leg.side < 0
        ? { x: -0.12, y: 0.34, z: 0.20, toe: -0.5 }
        : { x: 0.12, y: 0.26, z: -0.16, toe: -0.7 };
      const m = smooth(move);
      let target = {
        x: lerp(idle.x, gait.x, m), y: lerp(idle.y, gait.y, m),
        z: lerp(idle.z, gait.z, m), toe: lerp(0, gait.toe, m),
      };
      const a = smooth(clamp(air, 0, 1));
      target = {
        x: lerp(target.x, airT.x, a), y: lerp(target.y, airT.y, a),
        z: lerp(target.z, airT.z, a), toe: lerp(target.toe, airT.toe, a),
      };
      // En aterrizaje los pies buscan el suelo con flexión (pelvis baja).
      solveLeg(leg, target, pelvisY, pelvisYaw);
    }

    // Muelles: capa, bufanda, trenza, faldones, vaina.
    const wind = move * lerp(10, 34, gp.run) + air * 26 + clamp(accel * 2.2, -12, 16);
    const bounce = Math.sin(S.phase * Math.PI * 4) * lerp(2, 6, gp.run) * move;
    capePivot.setLocalEulerAngles(spring(capeSpring, wind + bounce, dt, 30, 6.5), 0, clamp(S.yawRate * 0.05, -10, 10) * move);
    for (const tail of scarfTails)
      tail.pivot.setLocalEulerAngles(
        spring(tail, wind * 0.85 + Math.sin(t * 3.1 + tail.side * 1.7) * (2.5 + move * 5), dt, 46, 7),
        0, tail.side * (4 + Math.sin(t * 2.3 + tail.side) * 3));
    braidPivotEuler(braidSpring, dt, wind, move, t);
    for (const ts of tassets) {
      const ph = S.phase * Math.PI * 2 + (ts.side < 0 ? 0 : Math.PI);
      const target = (ts.front ? Math.max(0, Math.cos(ph)) * lerp(9, 20, gp.run) * move : Math.cos(ph) * lerp(6, 14, gp.run) * move)
        + air * 12 + landDip * 130;
      ts.pivot.setLocalEulerAngles(spring(ts, target, dt, 52, 8), 0, ts.side * 2);
    }
    scabbard.setLocalEulerAngles(
      14 + spring(scabbardSpring, Math.sin(S.phase * Math.PI * 2) * lerp(4, 9, gp.run) * move + air * 8, dt, 48, 8),
      0, -10 + clamp(S.yawRate * 0.03, -6, 6) * move);

    // Sombra de contacto sigue en el suelo.
    const rp = root.getPosition();
    blob.setPosition(rp.x, 0.004, rp.z);
    const hgt = clamp(rp.y, 0, 1.2);
    const bs = 0.42 * (1 - hgt * 0.22);
    blob.setLocalScale(bs, 0.006, bs);
    blobMat.opacity = 0.38 * (1 - hgt * 0.45);
  }
  function braidPivotEuler(sp, dt, wind, move, t) {
    const ang = spring(sp, wind * 0.38 + Math.sin(t * 2.7) * (2 + move * 4), dt, 40, 6.8);
    braid.setLocalEulerAngles(ang, 0, 5 + Math.sin(t * 2.1) * (2 + move * 5));
  }

  // Pose inicial viva (antes del primer frame de main).
  update(0.016, 0, 0, 0);

  return {
    root,
    update,
    // Verificación: parámetros de zancada y congelar fase para capturas.
    gaitParams,
    setFrozenPhase(phase, speed, air = 0) {
      S.frozen = phase === null ? null : { phase, speed, air };
      if (S.frozen) update(0.016, speed, air, 0);
    },
  };
}
