/**
 * Kaen sprite 2.5D (estilo NosTale): billboard 2D dentro del mundo 3D.
 * Atlas WebP con alpha embebido en base64 (kaen-sprites-data.js, generado
 * por slice_sprites.py desde las hojas aprobadas por Jose).
 *
 * Orientación en 8 direcciones según el ángulo personaje-cámara:
 * 0 abajo, 1 abajo-derecha, 2 derecha, 3 arriba-derecha, 4 arriba,
 * 5 arriba-izquierda, 6 izquierda, 7 abajo-izquierda.
 * Izquierda se espeja desde derecha (la trenza/vaina cambian de lado,
 * como en los sprites clásicos).
 */

import {
  SPRITE_ATLAS_B64, SPRITE_ATLAS_SIZE, SPRITE_FRAMES, SPRITE_ANIMS,
} from './kaen-sprites-data.js';

const PX_TO_M = 1.75 / 256; // 256 px de sprite = 1,75 m de Kaen

const IDLE_BY_SECTOR = [
  ['idle_down', false], ['idle_downleft', true], ['idle_right', false],
  ['idle_up', false], ['idle_up', false], ['idle_up', false],
  ['idle_right', true], ['idle_downleft', false],
];
const WALK_BY_SECTOR = [
  ['walk_down', false], ['walk_downright', false], ['walk_right', false],
  ['walk_upright', false], ['walk_up', false], ['walk_upleft', false],
  ['walk_right', true], ['walk_downleft', false],
];
const RUN_BY_SECTOR = [
  ['run_down', false], ['run_right', false], ['run_right', false],
  ['walk_upright', false], ['walk_up', false], ['walk_upleft', false],
  ['run_right', true], ['run_right', true],
];
const ATK_BY_SECTOR = [
  ['atk_down', false], ['atk_downright', false], ['atk_right', false],
  ['atk_upright', false], ['atk_up', false], ['atk_upright', true],
  ['atk_left', false], ['atk_downright', true],
];
const CAST_BY_SECTOR = [
  ['cast_down', false], ['cast_right', false], ['cast_right', false],
  ['cast_up', false], ['cast_up', false], ['cast_up', true],
  ['cast_right', true], ['cast_right', true],
];
const SIT_BY_SECTOR = [
  ['sit_down', false], ['sit_right', false], ['sit_right', false],
  ['sit_right', false], ['sit_down', false], ['sit_right', true],
  ['sit_right', true], ['sit_right', true],
];

export async function buildSpriteKaen(pc, app) {
  const [atlasW, atlasH] = SPRITE_ATLAS_SIZE;
  const img = new Image();
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = reject;
    img.src = 'data:image/webp;base64,' + SPRITE_ATLAS_B64;
  });
  const texture = new pc.Texture(app.graphicsDevice, {
    width: atlasW, height: atlasH,
    format: pc.PIXELFORMAT_RGBA8,
    mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
    magFilter: pc.FILTER_LINEAR,
    addressU: pc.ADDRESS_CLAMP_TO_EDGE,
    addressV: pc.ADDRESS_CLAMP_TO_EDGE,
  });
  texture.flipY = true;
  texture.setSource(img);

  const material = new pc.StandardMaterial();
  material.diffuseMap = texture;
  material.emissiveMap = texture;
  material.opacityMap = texture;
  material.emissive = new pc.Color(0.82, 0.82, 0.82);
  material.diffuse = new pc.Color(0.38, 0.38, 0.38);
  material.alphaTest = 0.06;
  material.blendType = pc.BLEND_NORMAL;
  material.depthWrite = false;
  material.cull = pc.CULLFACE_NONE;
  material.gloss = 0;
  material.update();

  // Quad unidad en XY mirando a +Z.
  const mesh = new pc.Mesh(app.graphicsDevice);
  mesh.setPositions([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]);
  mesh.setUvs(0, [0, 0, 1, 0, 1, 1, 0, 1]);
  mesh.setIndices([0, 1, 2, 0, 2, 3]);
  mesh.update(pc.PRIMITIVE_TRIANGLES);

  const root = new pc.Entity('kaen-sprite-root');
  const billboard = new pc.Entity('kaen-sprite-billboard');
  root.addChild(billboard);
  const quad = new pc.Entity('kaen-sprite-quad');
  quad.addComponent('render', {
    meshInstances: [new pc.MeshInstance(mesh, material)],
  });
  quad.render.castShadows = false;
  quad.render.receiveShadows = false;
  billboard.addChild(quad);

  // Sombra de contacto suave (blob), siempre en el suelo.
  const shadowMat = new pc.StandardMaterial();
  shadowMat.diffuse = new pc.Color(0.02, 0.01, 0.05);
  shadowMat.emissive = new pc.Color(0.02, 0.01, 0.05);
  shadowMat.opacity = 0.30;
  shadowMat.blendType = pc.BLEND_NORMAL;
  shadowMat.depthWrite = false;
  shadowMat.update();
  const shadow = new pc.Entity('kaen-sprite-shadow');
  shadow.addComponent('render', { type: 'cylinder', material: shadowMat });
  shadow.setLocalScale(0.46, 0.012, 0.26);
  shadow.setLocalPosition(0, 0.015, 0);
  shadow.render.castShadows = false;
  shadow.render.receiveShadows = false;
  root.addChild(shadow);

  let anim = 'idle_down';
  let mirror = false;
  let frameIdx = 0;
  let frameT = 0;
  let oneShot = null;      // {anim, mirror, fps, t}
  let sitting = false;
  let airT = 0;
  let stateName = 'Idle';
  let sector = 0;

  let lastShown = '';
  function showFrame(name, mir) {
    const f = SPRITE_FRAMES[name];
    if (!f) return;
    const key = name + (mir ? '|m' : '');
    if (key === lastShown) return;
    lastShown = key;
    // UVs en el mesh (no offset de material): así diffuse/emissive/opacity
    // muestrean el mismo frame del atlas.
    const u0 = f.x / atlasW, u1 = (f.x + f.w) / atlasW;
    const vB = 1 - (f.y + f.h) / atlasH, vT = 1 - f.y / atlasH;
    const [ul, ur] = mir ? [u1, u0] : [u0, u1];
    mesh.setUvs(0, [ul, vB, ur, vB, ur, vT, ul, vT]);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    const wM = f.w * PX_TO_M, hM = f.h * PX_TO_M;
    quad.setLocalScale(wM, hM, 1);
    quad.setLocalPosition((0.5 - f.ax) * wM * (mir ? -1 : 1), (f.ay - 0.5) * hM, 0);
  }

  function setAnim(next, mir, keepPhase = false) {
    if (next === anim && mir === mirror) return;
    anim = next;
    mirror = mir;
    if (!keepPhase) { frameIdx = 0; frameT = 0; }
    frameIdx %= SPRITE_ANIMS[anim].length;
  }

  function playOneShot(base, bySector, fps) {
    const [a, mir] = bySector ? bySector[sector] : [base, false];
    oneShot = { anim: a, mirror: mir, fps, t: 0 };
    sitting = false;
  }

  showFrame(SPRITE_ANIMS.idle_down[0], false);

  return {
    root,
    walkSpeed: 1.65,
    sprintSpeed: 4.1,
    getState: () => stateName,
    get isSitting() { return sitting; },
    stand() { sitting = false; },
    attack() { playOneShot(null, ATK_BY_SECTOR, 12); },
    cast() { playOneShot(null, CAST_BY_SECTOR, 10); },
    toggleSit() { sitting = !sitting; if (sitting) oneShot = null; },
    emote(name) {
      if (SPRITE_ANIMS[name]) {
        oneShot = { anim: name, mirror: false, fps: 2.2, t: 0 };
        sitting = false;
      }
    },
    update(dt, speed, air, vy, grounded, ctx = {}) {
      const camYaw = ctx.camYaw ?? 180;
      const yaw = ctx.yaw ?? 180;
      // Billboard: el quad mira siempre a la cámara (solo eje Y, 2.5D).
      billboard.setLocalEulerAngles(0, camYaw - yaw, 0);
      // Sombra pegada al suelo aunque Kaen salte.
      const posY = ctx.posY ?? 0;
      shadow.setLocalPosition(0, -posY + 0.015, 0);
      const shScale = Math.max(0.45, 1 - posY * 0.35);
      shadow.setLocalScale(0.46 * shScale, 0.012, 0.26 * shScale);
      shadowMat.opacity = 0.30 * shScale;

      const rel = ((yaw - camYaw) % 360 + 360) % 360;
      sector = Math.round(rel / 45) % 8;

      let fps = 6;
      if (oneShot) {
        stateName = oneShot.anim.startsWith('atk') ? 'Attack'
          : oneShot.anim.startsWith('cast') ? 'Cast' : 'Emote';
        setAnim(oneShot.anim, oneShot.mirror);
        fps = oneShot.fps;
        oneShot.t += dt;
        const dur = SPRITE_ANIMS[oneShot.anim].length / oneShot.fps;
        if (oneShot.t >= dur) oneShot = null;
      } else if (!grounded) {
        stateName = 'Jump';
        airT += dt;
        setAnim('jump_down', sector >= 5 && sector <= 7);
        // Fotograma según fase: subida, cima, caída.
        frameIdx = vy > 1.6 ? 1 : (vy > -1.6 ? 2 : 3);
        frameT = 0;
        showFrame(SPRITE_ANIMS[anim][frameIdx], mirror);
        return;
      } else if (sitting) {
        stateName = 'Sit';
        const [a, mir] = SIT_BY_SECTOR[sector];
        setAnim(a, mir, true);
        fps = 5;
      } else if (speed > 2.2) {
        stateName = 'Run';
        const [a, mir] = RUN_BY_SECTOR[sector];
        setAnim(a, mir, true);
        fps = 12;
      } else if (speed > 0.18) {
        stateName = 'Walk';
        const [a, mir] = WALK_BY_SECTOR[sector];
        setAnim(a, mir, true);
        fps = 5.5 + speed * 2.2;
      } else {
        stateName = 'Idle';
        const [a, mir] = IDLE_BY_SECTOR[sector];
        setAnim(a, mir, true);
        fps = 5;
      }
      if (grounded) airT = 0;

      frameT += dt * fps;
      const frames = SPRITE_ANIMS[anim];
      while (frameT >= 1) {
        frameT -= 1;
        frameIdx = (frameIdx + 1) % frames.length;
      }
      showFrame(frames[frameIdx], mirror);
    },
  };
}
