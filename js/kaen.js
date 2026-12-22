/**
 * Kaen — personaje principal.
 *
 * El OBJ de Jose (assets/kaen.obj) no tiene UVs ni materiales y viene en pose
 * neutra. Se pinta por zonas con colores por vértice según la posición
 * original y se segmenta en piezas RÍGIDAS JERÁRQUICAS:
 *
 *   pelvis ─┬─ torso ─┬─ cabeza
 *           │         ├─ brazoSup L/R ─ antebrazo L/R
 *           │         └─ capa
 *           ├─ muslo L/R ─ espinilla L/R (con bota)
 *           └─ vaina (espada envainada)
 *
 * Cada pieza rota entera desde su pivote (nunca se deforman vértices, regla
 * de Jose). Para que las articulaciones no se vean "rotas" al moverse, los
 * triángulos de las bandas de junta se duplican en la pieza padre y en la
 * hija (solape): al girar, el hueco queda tapado por la copia.
 */

const SCALE = 1.55; // el OBJ mide 1.128 uds de alto -> Kaen ~1.75 m

// Pivotes en coordenadas del OBJ (x derecha del modelo, y arriba, z frente).
const PIVOTS = {
  pelvis:   [0, 0.58, 0],
  torso:    [0, 0.62, 0],
  head:     [0, 0.94, 0],
  cape:     [0, 0.88, -0.05],
  scabbard: [0.13, 0.60, 0.01],
  upperArmL: [ 0.115, 0.86, 0], upperArmR: [-0.115, 0.86, 0],
  forearmL:  [ 0.165, 0.66, 0], forearmR:  [-0.165, 0.66, 0],
  thighL:    [ 0.065, 0.54, 0], thighR:    [-0.065, 0.54, 0],
  shinL:     [ 0.070, 0.30, 0], shinR:     [-0.070, 0.30, 0],
};

const PARENTS = {
  pelvis: null, torso: 'pelvis', head: 'torso', cape: 'torso',
  scabbard: 'pelvis',
  upperArmL: 'torso', upperArmR: 'torso',
  forearmL: 'upperArmL', forearmR: 'upperArmR',
  thighL: 'pelvis', thighR: 'pelvis',
  shinL: 'thighL', shinR: 'thighR',
};

/** Color por zona según la posición original del vértice. Devuelve [r,g,b] 0..1. */
function paintVertex(x, y, z) {
  const ax = Math.abs(x);
  const C = {
    hair:      [0.23, 0.13, 0.08],
    hairLight: [0.38, 0.22, 0.12],
    skin:      [0.96, 0.76, 0.62],
    scarf:     [0.72, 0.10, 0.16],
    scarfDark: [0.52, 0.07, 0.12],
    cape:      [0.13, 0.17, 0.34],
    capeLining:[0.55, 0.12, 0.18],
    sleeve:    [0.93, 0.88, 0.78],
    cuirass:   [0.20, 0.22, 0.30],
    gold:      [0.85, 0.64, 0.25],
    flame:     [0.95, 0.45, 0.12],
    leather:   [0.38, 0.24, 0.14],
    leatherDk: [0.26, 0.16, 0.09],
    trousers:  [0.24, 0.27, 0.38],
    boot:      [0.30, 0.19, 0.11],
    sole:      [0.15, 0.10, 0.07],
  };
  let c;
  if (y > 0.93) {                                   // cabeza
    if (z > 0.028 && ax < 0.055 && y < 1.03) c = C.skin;                 // cara
    else if (y > 1.02 || z < 0.01 || ax > 0.05) c = (y > 1.06 ? C.hairLight : C.hair);
    else c = C.skin;
  } else if (x > -0.075 && x < -0.015 && y > 0.79 && z > 0.025) {
    c = C.hair;                                     // trenza lateral
  } else if (y > 0.855 && ax < 0.115 && z > -0.06) {
    c = (y > 0.905 ? C.scarf : C.scarfDark);        // bufanda carmesí
  } else if (z < -0.055 && y < 0.92) {
    c = C.cape;                                     // capa (espalda)
  } else if (x > 0.115 && y < 0.64) {
    c = (y < 0.24 || y > 0.56 ? C.gold : C.leatherDk); // vaina con remates
  } else if (ax > 0.10 && y > 0.565) {
    c = C.sleeve;                                   // mangas marfil
  } else if (ax > 0.125 && y <= 0.565) {
    c = C.leather;                                  // guantes
  } else if (y > 0.65) {                            // torso / coraza
    if (z > 0.055 && ax < 0.028 && y > 0.71 && y < 0.83) c = C.flame;    // emblema llama
    else if (ax > 0.088 || y < 0.675) c = C.gold;   // ribetes dorados
    else c = C.cuirass;
  } else if (y > 0.575) {                           // cinturón
    c = (z > 0.05 && ax < 0.03 ? C.gold : C.leather);
  } else if (y > 0.44 && ax > 0.035) {
    c = (y < 0.475 ? C.gold : C.cuirass);           // faldones de cadera
  } else if (y > 0.135) {
    c = C.trousers;                                 // pantalón
  } else if (y > 0.028) {
    c = C.boot;                                     // botas
  } else {
    c = C.sole;
  }
  // Variación suave determinista para que no se vea plano.
  const n = 0.94 + 0.09 * (0.5 + 0.5 * Math.sin(x * 173.3 + y * 271.7 + z * 197.9));
  return [Math.min(1, c[0] * n), Math.min(1, c[1] * n), Math.min(1, c[2] * n)];
}

/** ¿A qué pieza pertenece un triángulo según su centroide? */
function classify(cx, cy, cz) {
  const side = cx >= 0 ? 'L' : 'R';
  if (cy > 0.93) return 'head';
  if (cx > -0.075 && cx < -0.015 && cy > 0.79 && cz > 0.025) return 'head'; // trenza con la cabeza
  if (cz < -0.055 && cy < 0.92 && cy > 0.30) return 'cape';
  if (cx > 0.115 && cy < 0.64) return 'scabbard';
  if (Math.abs(cx) > 0.10 && cy > 0.66) return 'upperArm' + side;
  if (Math.abs(cx) > 0.115 && cy <= 0.66 && cy > 0.42) return 'forearm' + side;
  if (cy > 0.60) return 'torso';
  if (cy > 0.44) {
    if (Math.abs(cx) > 0.035 && cy < 0.56) return 'thigh' + side; // faldones siguen al muslo
    return 'pelvis';
  }
  if (cy > 0.30) return 'thigh' + side;
  return 'shin' + side;
}

/**
 * Bandas de junta: triángulos cuyo centroide cae en la banda se duplican en
 * la otra pieza de la articulación (solape anti-huecos).
 */
function overlapPart(part, cx, cy, cz) {
  const side = cx >= 0 ? 'L' : 'R';
  if (part === 'head' && cy < 0.985) return 'torso';
  if (part === 'torso' && cy > 0.885) return 'head';
  if (part === 'torso' && Math.abs(cx) > 0.085 && cy > 0.76) return 'upperArm' + side;
  if (part.startsWith('upperArm') && Math.abs(cx) < 0.135) return 'torso';
  if (part.startsWith('upperArm') && cy < 0.71) return 'forearm' + side;
  if (part.startsWith('forearm') && cy > 0.615) return 'upperArm' + side;
  if (part === 'pelvis' && cy > 0.575) return 'torso';
  if (part === 'torso' && cy < 0.655) return 'pelvis';
  if (part.startsWith('thigh') && cy > 0.50) return 'pelvis';
  if (part === 'pelvis' && cy < 0.545 && Math.abs(cx) > 0.03) return 'thigh' + side;
  if (part.startsWith('thigh') && cy < 0.355) return 'shin' + side;
  if (part.startsWith('shin') && cy > 0.255) return 'thigh' + side;
  if (part === 'cape' && cy > 0.83) return 'torso';
  return null;
}

/** Parsea el OBJ y devuelve triángulos {p:[v,v,v], n:[n,n,n]}. */
function parseObj(text) {
  const verts = [], norms = [], tris = [];
  for (const line of text.split('\n')) {
    if (line.startsWith('v ')) {
      const s = line.split(/\s+/);
      verts.push([+s[1], +s[2], +s[3]]);
    } else if (line.startsWith('vn ')) {
      const s = line.split(/\s+/);
      norms.push([+s[1], +s[2], +s[3]]);
    } else if (line.startsWith('f ')) {
      const idx = line.trim().split(/\s+/).slice(1).map(tok => {
        const p = tok.split('/');
        return { v: parseInt(p[0], 10) - 1, n: p[2] ? parseInt(p[2], 10) - 1 : -1 };
      });
      for (let i = 1; i + 1 < idx.length; i++) {
        const tri = [idx[0], idx[i], idx[i + 1]];
        tris.push({
          p: tri.map(t => verts[t.v]),
          n: tri.map(t => (t.n >= 0 && norms[t.n]) ? norms[t.n] : null),
        });
      }
    }
  }
  // Normales calculadas donde falten.
  for (const t of tris) {
    if (t.n.some(n => !n)) {
      const [a, b, c] = t.p;
      const u = [b[0]-a[0], b[1]-a[1], b[2]-a[2]];
      const v = [c[0]-a[0], c[1]-a[1], c[2]-a[2]];
      let n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
      const l = Math.hypot(...n) || 1;
      n = n.map(x => x / l);
      t.n = t.n.map(x => x || n);
    }
  }
  return tris;
}

/**
 * Construye la jerarquía de Kaen en PlayCanvas.
 * @returns {{root, parts, update}} update(dt, state) anima según velocidad/salto.
 */
export async function buildKaen(pc, app, objUrl) {
  const text = await (await fetch(objUrl)).text();
  const tris = parseObj(text);

  // Agrupar triángulos por pieza (+ duplicados de solape).
  const buckets = {};
  for (const name of Object.keys(PIVOTS)) buckets[name] = [];
  for (const t of tris) {
    const cx = (t.p[0][0] + t.p[1][0] + t.p[2][0]) / 3;
    const cy = (t.p[0][1] + t.p[1][1] + t.p[2][1]) / 3;
    const cz = (t.p[0][2] + t.p[1][2] + t.p[2][2]) / 3;
    const part = classify(cx, cy, cz);
    buckets[part].push(t);
    const over = overlapPart(part, cx, cy, cz);
    if (over && over !== part) buckets[over].push(t);
  }

  const material = new pc.StandardMaterial();
  material.diffuseVertexColor = true;
  material.diffuse = new pc.Color(1, 1, 1);
  material.metalness = 0.05;
  material.gloss = 0.35;
  material.update();

  const root = new pc.Entity('Kaen');
  const parts = {};

  for (const name of Object.keys(PIVOTS)) {
    const pivot = PIVOTS[name];
    const positions = [], normals = [], colors = [], indices = [];
    let vi = 0;
    for (const t of buckets[name]) {
      for (let k = 0; k < 3; k++) {
        const p = t.p[k];
        positions.push((p[0] - pivot[0]) * SCALE, (p[1] - pivot[1]) * SCALE, (p[2] - pivot[2]) * SCALE);
        normals.push(t.n[k][0], t.n[k][1], t.n[k][2]);
        colors.push(...paintVertex(p[0], p[1], p[2]));
        indices.push(vi++);
      }
    }
    const entity = new pc.Entity(name);
    if (positions.length) {
      const mesh = new pc.Mesh(app.graphicsDevice);
      mesh.setPositions(positions);
      mesh.setNormals(normals);
      mesh.setColors(colors, 3);
      mesh.setIndices(indices);
      mesh.update(pc.PRIMITIVE_TRIANGLES);
      const mi = new pc.MeshInstance(mesh, material, entity);
      mi.castShadow = true;
      mi.receiveShadow = true;
      entity.addComponent('render', { meshInstances: [mi] });
    }
    parts[name] = entity;
  }

  // Jerarquía con posiciones locales relativas al pivote padre.
  for (const [name, parent] of Object.entries(PARENTS)) {
    const pivot = PIVOTS[name];
    if (parent) {
      const pp = PIVOTS[parent];
      parts[name].setLocalPosition(
        (pivot[0] - pp[0]) * SCALE, (pivot[1] - pp[1]) * SCALE, (pivot[2] - pp[2]) * SCALE);
      parts[parent].addChild(parts[name]);
    } else {
      parts[name].setLocalPosition(pivot[0] * SCALE, pivot[1] * SCALE, pivot[2] * SCALE);
      root.addChild(parts[name]);
    }
  }

  // ---- Animación procedural con peso ----
  let phase = 0;          // fase del ciclo de andar/correr
  let blend = 0;          // 0 = idle, 1 = en movimiento
  let time = 0;
  const D = 180 / Math.PI;

  /**
   * @param dt segundos
   * @param speed velocidad horizontal actual (m/s)
   * @param air 0 en suelo, 1 en el aire (con transición externa)
   * @param vy velocidad vertical (para pose de salto/caída)
   */
  function update(dt, speed, air, vy) {
    time += dt;
    const moving = speed > 0.15 && air < 0.5;
    blend += ((moving ? 1 : 0) - blend) * Math.min(1, dt * 7);

    // Fase sincronizada con el desplazamiento: zancada según amplitud.
    const runMix = Math.min(1, Math.max(0, (speed - 1.9) / 1.8)); // 0 andar, 1 correr
    const ampLeg = (0.48 + 0.34 * runMix);                          // rad
    const stride = 2 * 0.84 * Math.sin(ampLeg);                     // m por zancada
    if (moving) phase += dt * Math.PI * speed / Math.max(0.35, stride);
    const s = Math.sin(phase), c = Math.cos(phase);
    const b = blend * (1 - air);

    // Piernas: φ=0 -> pierna izquierda adelante (contacto).
    const thighL = -ampLeg * c * b;
    const thighR =  ampLeg * c * b;
    const kneeAmp = 0.85 + 0.75 * runMix;
    const kneeL = kneeAmp * Math.pow(Math.max(0, Math.sin(phase - Math.PI)), 1.2) * b;
    const kneeR = kneeAmp * Math.pow(Math.max(0, Math.sin(phase)), 1.2) * b;

    // Brazos en contrafase con la pierna del mismo lado, codo suave.
    const ampArm = (0.42 + 0.30 * runMix) * b;
    const armL =  ampArm * c, armR = -ampArm * c;
    const elbow = -0.22 - 0.35 * runMix * b;

    // Idle vivo: respiración, balanceo mínimo, cabeza que mira.
    const idle = (1 - blend) * (1 - air);
    const breath = Math.sin(time * 1.7) * 0.018 * idle;
    const sway = Math.sin(time * 0.9) * 0.02 * idle;

    // Salto: piernas recogidas al subir, extendidas al caer; brazos arriba.
    const tuck = air * Math.min(1, Math.max(0, vy / 3 + 0.55));

    parts.thighL.setLocalEulerAngles((thighL - 0.55 * tuck) * D, 0, 1.5);
    parts.thighR.setLocalEulerAngles((thighR - 0.30 * tuck) * D, 0, -1.5);
    parts.shinL.setLocalEulerAngles((kneeL + 0.95 * tuck) * D, 0, 0);
    parts.shinR.setLocalEulerAngles((kneeR + 0.70 * tuck) * D, 0, 0);
    parts.upperArmL.setLocalEulerAngles((armL - 1.15 * air) * D, 0, 7 + sway * D * 0.4);
    parts.upperArmR.setLocalEulerAngles((armR - 1.15 * air) * D, 0, -7 - sway * D * 0.4);
    parts.forearmL.setLocalEulerAngles((elbow - 0.35 * air) * D, 0, 0);
    parts.forearmR.setLocalEulerAngles((elbow - 0.35 * air) * D, 0, 0);

    // Torso: inclinación al correr, contrarrotación con la zancada, respiración.
    const lean = (0.05 + 0.13 * runMix) * b + breath;
    parts.torso.setLocalEulerAngles(lean * D, -s * 0.09 * b * D, sway * D);
    parts.head.setLocalEulerAngles((-lean * 0.7 + Math.sin(time * 0.6) * 0.03 * idle) * D,
      Math.sin(time * 0.45) * 0.16 * idle * D, 0);
    parts.cape.setLocalEulerAngles((0.06 + 0.30 * b * (0.4 + runMix) + Math.sin(time * 2.1) * 0.03) * D, 0, s * 0.05 * b * D);
    parts.scabbard.setLocalEulerAngles((s * 0.10 * b) * D, 0, 4);

    // Pelvis: doble rebote por ciclo + balanceo lateral; en idle, peso sereno.
    const bob = (0.5 - 0.5 * Math.cos(2 * phase)) * (0.028 + 0.03 * runMix) * b;
    parts.pelvis.setLocalPosition(0, PIVOTS.pelvis[1] * SCALE - 0.012 * b + bob, 0);
    parts.pelvis.setLocalEulerAngles(0, s * 0.07 * b * D, c * 0.045 * b * D + sway * D * 0.6);
  }

  update(0, 0, 0, 0);
  return { root, parts, update, height: 1.128 * SCALE };
}
