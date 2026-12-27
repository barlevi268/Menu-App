import { Group, Shape, Vector3, type Object3D } from 'three';
import type { Bag, Hat, Pose } from './bag';
import { drink, foods, packedFood, plant, tree } from './food';
import { at, clamp, group, ink, Kit, Puffs, smooth, spring, stretch, white } from './kit';

export type Mood = 'waiting' | 'ticket' | 'confirmed' | 'kitchen' | 'ready' | 'travel' | 'finish' | 'stopped';

/** One stage of the order: its props, what the bag wears, and how everything moves. */
export type Scene = {
  root: Group;
  hat: Hat;
  /** Props that belong to the bag, such as the pan in its hand. */
  attach?: (bag: Bag) => Object3D[];
  /** `t` counts from the moment the scene appears. */
  update: (t: number, pose: Pose) => void;
};

const storefront = (kit: Kit) => {
  const { brand, brandSoft } = kit.palette;
  const shop = group(
    at(kit.box(2.3, 1.75, 0.5, '#fff3e2', 0.07), 0, 0.875, 0),
    at(kit.box(2.42, 0.14, 0.62, brandSoft, 0.05), 0, 1.79, 0),
    at(kit.box(0.92, 0.72, 0.06, '#8fd0ea', 0.03, { rough: 0.15 }), -0.52, 0.86, 0.25),
    at(kit.box(1.02, 0.07, 0.14, white, 0.03), -0.52, 0.46, 0.29),
    at(kit.box(0.045, 0.72, 0.09, white, 0.02), -0.52, 0.86, 0.25),
    at(kit.box(0.6, 1.16, 0.07, brand, 0.04, { rough: 0.4 }), 0.6, 0.58, 0.25),
    at(kit.box(0.4, 0.5, 0.05, '#bfe6f5', 0.03, { rough: 0.15 }), 0.6, 0.82, 0.28),
    at(kit.ball(0.035, '#ffc83d', { metal: 0.4, rough: 0.3 }), 0.38, 0.5, 0.31),
  );
  for (let i = 0; i < 9; i++) {
    const color = i % 2 ? white : brand;
    const x = -1.12 + i * 0.28;
    shop.add(at(kit.box(0.285, 0.05, 0.56, color, 0.02), x, 1.5, 0.46, 0.5));
    shop.add(at(kit.rod(0.1425, 0.05, color), x, 1.35, 0.7, Math.PI / 2));
  }
  return shop;
};

function ticket(kit: Kit): Scene {
  const { brand, brandSoft } = kit.palette;
  const counter = group(
    at(kit.box(1.15, 0.72, 0.72, brandSoft, 0.07), 0, 0.36, 0),
    at(kit.box(1.29, 0.1, 0.86, '#c98d55', 0.045, { rough: 0.5 }), 0, 0.77, 0),
  );
  const printer = group(
    at(kit.box(0.6, 0.3, 0.46, white, 0.09, { rough: 0.35 }), 0, 0.15, 0),
    at(kit.box(0.42, 0.03, 0.07, ink, 0.012), 0, 0.3, 0.03),
    at(kit.box(0.6, 0.07, 0.465, brand, 0.03, { rough: 0.35 }), 0, 0.075, 0),
    at(kit.ball(0.026, '#46d17c', { glow: 0.8 }), 0.2, 0.2, 0.225),
  );
  const paper = group();
  const sheet = kit.tube([[0, 0, 0], [0, 0.35, 0.005], [0, 0.62, -0.02], [0, 0.78, -0.1], [0, 0.78, -0.2]], 0.19, '#ffffff', { rough: 0.9 });
  sheet.scale.set(1, 1, 1);
  // A flattened tube reads as a curling strip of paper.
  sheet.geometry.scale(1, 1, 1);
  const positions = sheet.geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const ring = Math.floor(i / 11) / 32;
    const depth = ring < 0.55 ? 0 : -Math.pow((ring - 0.55) / 0.45, 2) * 0.24;
    const y = Math.min(ring * 0.95, 0.95) - Math.pow(Math.max(0, ring - 0.6), 2) * 0.7;
    positions.setXYZ(i, clamp(positions.getX(i) * 6, -0.18, 0.18), y, depth + (positions.getZ(i) > depth ? 0.006 : -0.006));
  }
  sheet.geometry.computeVertexNormals();
  paper.add(sheet);
  paper.add(at(kit.heart(0.1, brand), 0, 0.5, 0.012));
  [0.37, 0.29, 0.21, 0.13].forEach((y, i) => paper.add(at(kit.box(i % 2 ? 0.17 : 0.25, 0.022, 0.012, '#c9c2ba', 0.005), i % 2 ? -0.04 : 0, y, 0.008)));
  // Hidden below the slot until it is printed.
  const slot = group(paper);
  slot.position.set(0, 0.29, 0.03);
  printer.add(slot);
  counter.add(at(printer, 0.12, 0.82, 0.02, 0, 0.1));
  counter.add(at(kit.rod(0.09, 0.13, brand), -0.42, 0.885, 0.05), at(kit.rod(0.012, 0.3, '#ffc83d'), -0.42, 1.05, 0.05, 0.1, 0, 0.22),
    at(kit.rod(0.012, 0.28, '#6fb7ff'), -0.44, 1.04, 0.06, 0, 0, -0.2));
  const root = group(at(counter, 1.02, 0, -0.42, 0, -0.38), at(plant(kit), -1.35, 0, -0.75));
  return {
    root, hat: 'none',
    update(t, pose) {
      // Prints in little steps, like the real thing.
      const line = clamp((t - 0.5) / 2.2) * 8;
      const printed = Math.min(1, (Math.floor(line) + smooth(0.2, 0.8, line % 1)) / 8);
      paper.scale.y = Math.max(0.02, printed);
      printer.position.y = 0.82 + (printed < 1 && t > 0.5 ? Math.abs(Math.sin(t * 38)) * 0.008 : 0);
      paper.rotation.x = printed < 1 ? 0 : Math.sin(t * 1.8) * 0.04;
      const wave = smooth(2.6, 2.9, t) * (1 - smooth(5.6, 5.9, t)) || (t > 9 ? smooth(0, 0.3, t % 7) * (1 - smooth(2.4, 2.7, t % 7)) : 0);
      pose.x = -0.52; pose.z = 0.32; pose.turn = 0.26 - wave * 0.2;
      pose.look = wave > 0.5 ? [0, 0] : [0.9, 0.1];
      pose.left = [-0.86 - wave * 0.12, -0.24 + wave * 0.82, 0.2];
      pose.left[0] += wave * Math.sin(t * 11) * 0.13;
      pose.right = [0.8, -0.1, 0.36];
      pose.lean = wave * -0.05; pose.mouth = wave > 0.5 ? 'open' : 'smile'; pose.happy = wave > 0.5;
    },
  };
}

function confirmed(kit: Kit): Scene {
  const { brand, brandDark } = kit.palette;
  const check = new Shape();
  check.moveTo(-0.2, 0.0); check.lineTo(-0.06, -0.15); check.lineTo(0.22, 0.14);
  check.lineTo(0.15, 0.21); check.lineTo(-0.06, -0.01); check.lineTo(-0.13, 0.07);
  check.closePath();
  const face = kit.lathe([[0, -0.07], [0.37, -0.07], [0.42, -0.03], [0.42, 0.03], [0.37, 0.07], [0, 0.07]], '#3ccf7b', { rough: 0.3 });
  const badge = group(at(face, 0, 0, 0, Math.PI / 2), kit.ring(0.4, 0.045, '#2bb267', undefined, { rough: 0.3 }),
    at(kit.puffy(check, 0.05, 0.028, white, { rough: 0.35 }), 0, 0, 0.08), at(kit.puffy(check, 0.05, 0.028, white, { rough: 0.35 }), 0, 0, -0.08, 0, Math.PI));
  const sparks = Array.from({ length: 6 }, (_, i) => {
    const shape = new Shape();
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2, r = k % 2 ? 0.028 : 0.09;
      if (k) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r); else shape.moveTo(r, 0);
    }
    shape.closePath();
    return kit.puffy(shape, 0.015, 0.012, i % 2 ? '#ffc83d' : brand, { rough: 0.3, glow: 0.15 });
  });
  const sign = group(at(kit.rod(0.03, 0.5, brandDark), 0, 0.25, 0), at(kit.box(0.5, 0.26, 0.06, white, 0.05), 0, 0.56, 0), at(kit.heart(0.16, brand), 0, 0.57, 0.035));
  const root = group(at(storefront(kit), 0.22, 0, -0.85), at(plant(kit), -1.38, 0, -0.35), at(sign, 1.42, 0, -0.2, 0, -0.3), badge, ...sparks);
  return {
    root, hat: 'none',
    update(t, pose) {
      const arrive = spring((t - 0.35) / 1.1);
      badge.scale.setScalar(Math.max(0.001, arrive * 0.92));
      badge.position.set(1.12, 2.0 + Math.sin(t * 2) * 0.05, 0.4);
      badge.rotation.y = (1 - smooth(0.3, 1.4, t)) * -9 + Math.sin(t * 1.3) * 0.3 - 0.1;
      sparks.forEach((spark, i) => {
        const a = i / 6 * Math.PI * 2 + t * 0.25;
        const pulse = Math.max(0.001, Math.sin(t * 2.6 + i * 1.9)) * arrive;
        spark.position.set(1.12 + Math.cos(a) * 0.62, 2.0 + Math.sin(a) * 0.62, 0.4);
        spark.scale.setScalar(Math.max(0.001, pulse));
      });
      const hop = Math.abs(Math.sin(t * 4.2)) * (1 - smooth(1.6, 2.6, t));
      pose.x = -0.42; pose.z = 0.62; pose.y = hop * 0.24;
      pose.leftFoot = [-0.26, hop * 0.2, 0.06]; pose.rightFoot = [0.26, hop * 0.2, 0.06];
      pose.right = [0.92, 0.52 + Math.sin(t * 3) * 0.03, 0.26];
      pose.left = t < 2.4 ? [-0.94, 0.5, 0.2] : [-0.72, -0.3, 0.3];
      pose.lean = Math.sin(t * 2) * 0.03; pose.turn = 0.08;
      pose.mouth = 'open'; pose.happy = t % 6 < 3; pose.look = [0.7, 0.6];
    },
  };
}

function kitchen(kit: Kit): Scene {
  const { brand, brandSoft } = kit.palette;
  const unit = (x: number, w: number) => group(at(kit.box(w, 0.78, 0.74, white, 0.05), x, 0.39, 0), at(kit.box(w + 0.02, 0.08, 0.82, '#c98d55', 0.03, { rough: 0.5 }), x, 0.82, 0));
  const oven = group(
    at(kit.box(1.02, 0.86, 0.78, brand, 0.06, { rough: 0.35 }), 0, 0.43, 0),
    at(kit.box(1.02, 0.05, 0.78, '#4b4540', 0.02, { rough: 0.35 }), 0, 0.875, 0),
    at(kit.box(0.74, 0.4, 0.05, '#3a2a22', 0.05, { rough: 0.2 }), 0, 0.33, 0.38),
    at(kit.box(0.6, 0.27, 0.03, '#ffb454', 0.04, { glow: 0.55 }), 0, 0.33, 0.4),
    at(kit.pill(0.024, 0.62, white, { rough: 0.25 }), 0, 0.6, 0.44, 0, 0, Math.PI / 2),
  );
  for (let i = 0; i < 4; i++) oven.add(at(kit.rod(0.045, 0.05, white), -0.3 + i * 0.2, 0.74, 0.4, Math.PI / 2));
  const flames = [0, 1, 2, 3, 4].map(i => {
    const flame = kit.lathe([[0, 0], [0.05, 0.03], [0.055, 0.07], [0.025, 0.14], [0, 0.18]], i % 2 ? '#ffb01f' : '#ff7a2f', { glow: 0.9 });
    flame.castShadow = false;
    oven.add(at(flame, -0.24 + Math.cos(i / 5 * 6.28) * 0.13, 0.9, 0.08 + Math.sin(i / 5 * 6.28) * 0.13));
    return flame;
  });
  const pot = group(at(kit.rod(0.2, 0.26, '#7cc4e8', { rough: 0.3 }), 0, 0.13, 0), at(kit.ring(0.2, 0.024, white), 0, 0.26, 0, Math.PI / 2),
    at(kit.ring(0.06, 0.02, white), 0.23, 0.18, 0), at(kit.ring(0.06, 0.02, white), -0.23, 0.18, 0));
  const lid = group(at(stretch(kit.ball(0.2, '#7cc4e8', { rough: 0.3 }), 1, 0.35, 1), 0, 0, 0), at(kit.ball(0.035, white), 0, 0.085, 0));
  pot.add(lid);
  oven.add(at(pot, 0.27, 0.9, -0.1));
  const steam = new Puffs(kit, 5, 0.12, [0.1, 0.85, 0], 0.42);
  oven.add(at(steam.root, 0.27, 1.22, -0.1));

  const wall = group(at(kit.box(3.0, 2.1, 0.12, brandSoft, 0.06, { rough: 0.8 }), 0, 1.05, 0));
  for (let row = 0; row < 3; row++) for (let i = 0; i < 9; i++) {
    wall.add(at(kit.box(0.29, 0.17, 0.03, (i + row) % 5 ? '#fffaf2' : '#ffe2c2', 0.02, { rough: 0.25 }), -1.24 + i * 0.31, 1.0 + row * 0.19, 0.065));
  }
  wall.add(at(kit.box(1.2, 0.06, 0.26, '#c98d55', 0.02), -0.75, 1.72, 0.18));
  const jars = ['#ff8f70', '#ffd15c', '#8ed081'];
  jars.forEach((color, i) => wall.add(at(kit.rod(0.075, 0.17, color, { rough: 0.3 }), -1.15 + i * 0.24, 1.835, 0.18), at(kit.rod(0.06, 0.04, white), -1.15 + i * 0.24, 1.94, 0.18)));
  wall.add(at(kit.pill(0.015, 0.9, '#b5aca3', { metal: 0.5, rough: 0.3 }), 0.72, 1.78, 0.16, 0, 0, Math.PI / 2));
  const tools = [0.42, 0.72, 1.02].map((x, i) => {
    const tool = group(at(kit.pill(0.014, 0.26, i === 1 ? brand : '#c98d55'), 0, -0.17, 0), at(stretch(kit.ball(0.07, '#d8d2cb', { metal: 0.4, rough: 0.3 }), 1, i ? 1.1 : 1.5, 0.3), 0, -0.36, 0));
    wall.add(at(tool, x, 1.77, 0.18));
    return tool;
  });
  const board = group(at(kit.box(0.5, 0.05, 0.34, '#e3b27c', 0.025), 0, 0.025, 0), at(kit.ball(0.095, '#ee4b3c', { rough: 0.3 }), -0.1, 0.13, 0), at(kit.ball(0.02, '#4caf57'), -0.1, 0.225, 0));
  for (let i = 0; i < 3; i++) board.add(at(kit.rod(0.075, 0.018, '#ff7a63'), 0.06 + i * 0.055, 0.075 + i * 0.012, 0.02, 0, 0, 0.35));
  const root = group(at(wall, 0, 0, -1.12), at(unit(-0.98, 1.0), 0, 0, -0.66), at(oven, 0.62, 0, -0.62), at(board, -1.05, 0.86, -0.6));

  const egg = group(stretch(kit.ball(0.17, white, { rough: 0.35 }), 1.1, 0.2, 0.95), at(stretch(kit.ball(0.08, white), 1, 0.3, 1), 0.13, 0, 0.06), at(kit.ball(0.07, '#ffb92e', { rough: 0.25 }), 0, 0.025, 0));
  const pan = group(
    kit.lathe([[0, 0], [0.24, 0], [0.31, 0.09], [0.29, 0.09], [0.225, 0.025], [0, 0.025]], '#3f3a37', { rough: 0.35, metal: 0.2 }),
    at(kit.pill(0.035, 0.34, brand, { rough: 0.4 }), -0.47, 0.09, 0, 0, 0, Math.PI / 2 - 0.12), egg);
  return {
    root, hat: 'chef',
    attach: bag => { bag.rightHand.add(at(pan, 0.6, -0.03, 0.02)); return [pan]; },
    update(t, pose) {
      const beat = t % 2.2;
      const wind = smooth(0.1, 0.4, beat) * (1 - smooth(0.42, 0.56, beat));
      const flick = smooth(0.42, 0.56, beat) * (1 - smooth(0.62, 1.0, beat));
      const air = clamp((beat - 0.52) / 0.86);
      egg.position.set(0, 0.05 + 4 * air * (1 - air) * 0.85, 0);
      egg.rotation.z = -smooth(0, 1, air) * Math.PI * 2;
      const landed = smooth(1.36, 1.42, beat) * (1 - smooth(1.42, 1.62, beat));
      egg.scale.set(1 + landed * 0.12, 1 - landed * 0.4, 1 + landed * 0.12);
      pan.rotation.z = wind * -0.12 + flick * 0.32;
      pose.x = -0.72; pose.z = 0.5; pose.turn = 0.22;
      pose.right = [0.92, -0.12 - wind * 0.12 + flick * 0.24 - landed * 0.06, 0.34];
      pose.left = [-0.8, -0.12, 0.28];
      pose.y = -wind * 0.05 + flick * 0.05; pose.lean = wind * 0.04 - flick * 0.05;
      pose.look = [0.8, air > 0 && air < 1 ? 0.9 : 0.1];
      pose.mouth = air > 0.1 && air < 0.95 ? 'oh' : 'smile'; pose.happy = beat > 1.42;
      flames.forEach((flame, i) => flame.scale.set(1, 0.8 + Math.sin(t * 13 + i * 2.1) * 0.25, 1));
      lid.position.y = 0.27 + Math.max(0, Math.sin(t * 9) * Math.sin(t * 1.7)) * 0.035;
      lid.rotation.z = Math.sin(t * 9) * Math.max(0, Math.sin(t * 1.7)) * 0.08;
      tools.forEach((tool, i) => { tool.rotation.z = Math.sin(t * 1.6 + i) * 0.06; });
      steam.update(t);
    },
  };
}

function ready(kit: Kit): Scene {
  const { brand, brandSoft, brandDark } = kit.palette;
  const podium = group(at(kit.plinth(0.92, brandSoft), 0, 0.24, 0), at(kit.ring(0.92, 0.028, brand), 0, 0.12, 0, Math.PI / 2));
  const bell = group(
    at(kit.rod(0.27, 0.06, brandDark), 0, 0.03, 0),
    kit.lathe([[0.24, 0.07], [0.25, 0.09], [0.22, 0.2], [0.13, 0.28], [0, 0.3]], '#ffc83d', { metal: 0.35, rough: 0.25 }));
  const button = at(kit.rod(0.035, 0.07, '#e5a413', { metal: 0.35, rough: 0.3 }), 0, 0.32, 0);
  bell.add(button);
  const stand = group(at(kit.rod(0.34, 0.62, white, {}, 0.3), 0, 0.31, 0), at(kit.rod(0.4, 0.07, '#c98d55'), 0, 0.655, 0), at(bell, 0, 0.69, 0));
  const waves = [0, 1].map(() => {
    const wave = kit.ring(1, 0.02, brand, Math.PI * 0.5, { glow: 0.2 });
    wave.castShadow = false;
    stand.add(wave);
    return wave;
  });
  const arch = group(at(kit.ring(1.42, 0.09, brand, Math.PI, { rough: 0.4 }), 0, 0.95, 0), at(kit.rod(0.09, 0.95, brand), -1.42, 0.475, 0), at(kit.rod(0.09, 0.95, brand), 1.42, 0.475, 0));
  const bulbs = Array.from({ length: 11 }, (_, i) => {
    const a = Math.PI * (i + 0.5) / 11;
    const bulb = kit.ball(0.062, '#ffe08a', { glow: 0.7 });
    bulb.castShadow = false;
    arch.add(at(bulb, Math.cos(a) * 1.42, 0.95 + Math.sin(a) * 1.42, 0.1));
    return bulb;
  });
  const root = group(podium, at(arch, 0, 0, -0.8), at(stand, 1.32, 0, 0.55), at(plant(kit), -1.4, 0, 0.1));
  const packed = packedFood(kit);
  return {
    root, hat: 'bow',
    attach: bag => { bag.body.add(at(packed, 0, bag.opening.y, 0)); return [packed]; },
    update(t, pose) {
      const beat = (t + 1.6) % 3.2;
      const press = smooth(0.0, 0.16, beat) * (1 - smooth(0.22, 0.5, beat));
      const ringing = Math.exp(-Math.max(0, beat - 0.16) * 3) * (beat > 0.16 ? 1 : 0);
      button.position.y = 0.32 - press * 0.03;
      bell.rotation.z = Math.sin(t * 34) * ringing * 0.06;
      waves.forEach((wave, i) => {
        const p = clamp((beat - 0.16 - i * 0.14) / 0.7);
        wave.visible = p > 0 && p < 1;
        wave.position.set(0, 0.95, 0);
        wave.rotation.z = Math.PI * 0.25;
        wave.scale.set(0.3 + p * 0.32, 0.3 + p * 0.32, 1 - p * 0.8);
      });
      bulbs.forEach((bulb, i) => bulb.scale.setScalar(0.8 + 0.35 * Math.max(0, Math.sin(t * 4 - i * 0.9))));
      pose.x = -0.05; pose.y = 0.24; pose.z = 0;
      pose.leftFoot = [-0.26, 0.24, 0.06]; pose.rightFoot = [0.26, 0.24, 0.06];
      pose.right = [1.02, 0.02 - press * 0.16, 0.42]; pose.left = [-0.82, 0.02, 0.24];
      pose.turn = 0.12; pose.lean = -press * 0.05 + Math.sin(t * 2) * 0.015;
      pose.happy = beat > 0.16 && beat < 2; pose.mouth = 'open'; pose.look = [0.5, 0];
    },
  };
}

function travel(kit: Kit): Scene {
  const { brand, brandDark, brandSoft } = kit.palette;
  const metal = { metal: 0.35, rough: 0.28 };
  const wheel = () => {
    const spokes = group();
    for (let i = 0; i < 5; i++) spokes.add(at(kit.box(0.3, 0.04, 0.05, '#efe9e2', 0.015), 0, 0, 0, 0, 0, i / 5 * Math.PI));
    return group(kit.ring(0.21, 0.085, '#36302d', undefined, { rough: 0.9 }), at(kit.rod(0.15, 0.05, '#cfc7be', metal), 0, 0, 0, Math.PI / 2), at(kit.rod(0.05, 0.12, white, metal), 0, 0, 0, Math.PI / 2), spokes);
  };
  const front = wheel(), back = wheel();
  const scooter = group(at(front, 0.98, 0.29, 0), at(back, -0.86, 0.29, 0));
  const side = new Shape();
  side.moveTo(-1.02, 0.42);
  side.bezierCurveTo(-1.16, 0.62, -1.02, 0.86, -0.78, 0.86);
  side.lineTo(-0.3, 0.86);
  side.bezierCurveTo(-0.16, 0.86, -0.2, 0.44, 0.02, 0.42);
  side.lineTo(0.5, 0.42);
  side.bezierCurveTo(0.68, 0.42, 0.7, 0.9, 0.72, 1.12);
  side.lineTo(0.86, 1.12);
  side.bezierCurveTo(0.9, 0.7, 0.86, 0.28, 0.56, 0.27);
  side.lineTo(-0.36, 0.27);
  side.bezierCurveTo(-0.5, 0.27, -0.54, 0.44, -0.7, 0.44);
  side.closePath();
  scooter.add(kit.puffy(side, 0.36, 0.06, brand, { rough: 0.25 }));
  const guard = kit.ring(0.3, 0.07, brandDark, Math.PI * 0.8, { rough: 0.3 });
  scooter.add(at(stretch(guard, 1, 1, 1.9), 0.98, 0.31, 0, 0, 0, 0.35));
  scooter.add(at(kit.rod(0.045, 0.85, '#e6ded5', metal), 0.88, 0.78, 0, 0, 0, 0.22));
  scooter.add(at(kit.pill(0.035, 0.72, '#4b4540', metal), 0.77, 1.24, 0, Math.PI / 2));
  for (const z of [-0.38, 0.38]) scooter.add(at(kit.pill(0.05, 0.12, '#36302d', { rough: 0.9 }), 0.77, 1.24, z, Math.PI / 2), at(kit.rod(0.012, 0.24, '#cfc7be', metal), 0.79, 1.36, z * 0.85, z > 0 ? 0.4 : -0.4), at(stretch(kit.ball(0.075, '#cfe6ef', { rough: 0.1 }), 0.4, 1, 1), 0.79, 1.48, z));
  scooter.add(at(kit.rod(0.115, 0.1, white, metal), 0.93, 1.08, 0, 0, 0, Math.PI / 2 + 0.1), at(kit.ball(0.095, '#fff0a8', { glow: 0.9 }), 0.98, 1.08, 0));
  scooter.add(at(kit.box(0.62, 0.12, 0.42, '#4b4540', 0.055, { rough: 0.7 }), -0.56, 0.95, 0));
  scooter.add(at(kit.box(0.09, 0.09, 0.2, '#ff5148', 0.03, { glow: 0.4 }), -1.08, 0.7, 0));
  const crate = group(at(kit.box(0.62, 0.56, 0.62, white, 0.07, { rough: 0.5 }), 0, 0.28, 0), at(kit.box(0.66, 0.12, 0.66, brandDark, 0.05), 0, 0.56, 0), at(kit.heart(0.26, brand), 0, 0.27, 0.32));
  scooter.add(at(crate, -1.16, 0.96, 0));
  const smoke = new Puffs(kit, 4, 0.1, [-0.6, 0.22, 0.05], 1.2);
  scooter.add(at(smoke.root, -1.12, 0.25, 0.12));

  const road = group(at(kit.box(3.3, 0.03, 1.2, '#8a8480', 0.014, { rough: 0.95 }), 0, 0.005, 0.32));
  const dashes = [0, 1, 2, 3, 4].map(() => { const dash = kit.box(0.4, 0.012, 0.07, '#fff6e0', 0.005); road.add(dash); return dash; });
  const house = (color: string, roof: string, tall: number) => group(
    at(kit.box(0.6, tall, 0.42, color, 0.045), 0, tall / 2, 0), at(kit.box(0.7, 0.1, 0.52, roof, 0.04), 0, tall + 0.03, 0),
    ...[0.32, 0.66].map(y => at(kit.box(0.15, 0.18, 0.03, '#8fd0ea', 0.02, { rough: 0.15 }), -0.13, tall * y + 0.08, 0.215)),
    ...[0.32, 0.66].map(y => at(kit.box(0.15, 0.18, 0.03, '#ffe39a', 0.02, { glow: 0.25 }), 0.13, tall * y + 0.08, 0.215)));
  const scenery = [house('#ffd9c2', '#e27d60', 1.15), tree(kit, 1.1), house(brandSoft, brand, 1.5), tree(kit), house('#d8ecf6', '#5b9fc4', 1.0), tree(kit, 1.2)];
  const near = [tree(kit, 0.45), plant(kit)];
  near[0].scale.setScalar(0.5);
  const cloud = (s: number) => { const c = group(at(kit.ball(0.2, white, { rough: 1 }), 0, 0, 0), at(kit.ball(0.15, white, { rough: 1 }), 0.2, -0.03, 0), at(kit.ball(0.14, white, { rough: 1 }), -0.2, -0.03, 0)); c.scale.setScalar(s); c.traverse(o => { o.castShadow = false; }); return c; };
  const clouds = [cloud(0.9), cloud(0.7)];
  const grips = [-0.38, 0.38].map(z => { const grip = at(new Group(), 0.77, 1.27, z); scooter.add(grip); return grip; });
  const hold = new Vector3();
  let rider: Bag | null = null;
  const rig = group(scooter);
  const root = group(road, rig, ...scenery, ...clouds);
  /** Slides props past, growing in and out at the edge of the base. */
  const pass = (object: Object3D, offset: number, count: number, speed: number, span: number, y: number, z: number, t: number, size = 1) => {
    const p = ((offset / count - t * speed / (span * 2)) % 1 + 1) % 1;
    const x = (p - 0.5) * 2 * span;
    object.position.set(x, y, z);
    object.scale.setScalar(Math.max(0.001, smooth(span, span * 0.72, Math.abs(x)) * size));
  };
  return {
    root, hat: 'helmet',
    attach: bag => { rider = bag; return []; },
    update(t, pose) {
      const bump = Math.pow(Math.max(0, Math.sin(t * 2.1)), 14) * 0.09;
      const bob = Math.sin(t * 17) * 0.007 + bump;
      rig.position.set(0.12, 0, 0.36);
      rig.rotation.y = -0.2;
      scooter.position.y = bob;
      scooter.rotation.z = bump * 0.5;
      front.rotation.z = back.rotation.z = -t * 9;
      smoke.update(t);
      dashes.forEach((dash, i) => {
        const x = (((i - t * 2.4 / 0.72) % 5 + 5) % 5 - 2.5) * 0.72;
        dash.position.set(x, 0.026, 0.72);
        dash.scale.x = Math.max(0.001, smooth(1.72, 1.35, Math.abs(x)));
      });
      scenery.forEach((item, i) => pass(item, i, 6, 1.05, 2.05, 0, -0.95 - (i % 2 ? 0 : 0.12), t));
      clouds.forEach((item, i) => pass(item, i, 2, 0.32, 1.9, 2.45 + i * 0.26, -0.9, t, i ? 0.7 : 0.95));
      pose.scale = 0.74; pose.x = -0.3; pose.z = 0.38; pose.turn = 0.72;
      pose.y = 0.9 + bob * 1.2; pose.lean = -0.05 + bump * 0.6; pose.nod = 0.03;
      pose.leftFoot = [-0.12, 0.6 + bob, 0.62]; pose.rightFoot = [0.3, 0.6 + bob, 0.55];
      // Keep both hands on the handlebar, wherever the scooter and the bag are.
      const body = rider!.body;
      body.updateWorldMatrix(true, false);
      const [left, right] = grips.map(grip => { grip.updateWorldMatrix(true, false); return body.worldToLocal(grip.getWorldPosition(hold)).toArray(); });
      pose.left = right; pose.right = left;
      pose.mouth = bump > 0.02 ? 'oh' : 'open'; pose.happy = t % 5 > 3.6; pose.look = [0.5, 0.1];
    },
  };
}

function finish(kit: Kit): Scene {
  const { brand, brandSoft } = kit.palette;
  const table = group(at(kit.rod(0.82, 0.09, '#d49a62', { rough: 0.5 }), 0, 0.62, 0), at(kit.rod(0.64, 0.02, brandSoft), 0, 0.672, 0), at(kit.rod(0.1, 0.55, white, {}, 0.08), 0, 0.32, 0), at(kit.rod(0.36, 0.07, white, {}, 0.3), 0, 0.035, 0));
  const plate = () => kit.lathe([[0, 0], [0.18, 0], [0.27, 0.035], [0.26, 0.05], [0.17, 0.02], [0, 0.02]], white, { rough: 0.3 });
  const burger = foods.burger(kit), pizza = foods.pizza(kit), donut = foods.donut(kit), soda = drink(kit);
  const dishes = [
    group(plate(), at(burger, 0, 0.19, 0)), group(plate(), at(stretch(pizza, 1.1, 1.1, 1.1), 0, 0.065, 0.02, -Math.PI / 2, 0, 0.4)),
    group(at(donut, 0, 0.08, 0, -1.15, 0, 0)), soda,
  ];
  ([[-0.05, 0.36], [-0.44, -0.04], [0.42, 0.28], [0.3, -0.24]] as const).forEach(([x, z], i) => { dishes[i].position.set(x, 0.68, z); table.add(dishes[i]); });
  const balloon = (color: string) => {
    const b = group(stretch(kit.ball(0.27, color, { rough: 0.18 }), 1, 1.18, 1), at(kit.rod(0.05, 0.05, color, {}, 0.01), 0, -0.335, 0));
    return b;
  };
  const colors = [brand, '#ffc83d', '#ff7f8f', '#6fb7ff'];
  const balloons = colors.map(balloon);
  const strings = colors.map(() => { const string = kit.rod(0.007, 1, '#b8aca0'); string.castShadow = false; return string; });
  const anchors: Array<[number, number, number]> = [[-1.35, 1.95, -0.55], [-1.05, 2.4, -0.75], [1.3, 2.05, -0.65], [1.0, 2.5, -0.85]];
  const root = group(at(table, 0.98, 0, 0.36), ...balloons, ...strings, at(kit.box(0.24, 0.16, 0.24, brand, 0.04), -1.3, 0.08, -0.6), at(kit.box(0.24, 0.16, 0.24, brand, 0.04), 1.25, 0.08, -0.7));
  return {
    root, hat: 'party',
    update(t, pose) {
      balloons.forEach((b, i) => {
        const [x, y, z] = anchors[i];
        const bx = x + Math.sin(t * 0.9 + i * 1.7) * 0.07, by = y + Math.sin(t * 1.3 + i) * 0.06;
        b.position.set(bx, by, z);
        b.rotation.z = Math.sin(t * 0.9 + i * 1.7) * -0.08;
        const baseX = i < 2 ? -1.3 : 1.25, baseZ = i < 2 ? -0.6 : -0.7;
        const dx = bx - baseX, dy = by - 0.35 - 0.16, dz = z - baseZ;
        const length = Math.hypot(dx, dy, dz);
        strings[i].position.set(baseX + dx / 2, 0.16 + dy / 2, baseZ + dz / 2);
        strings[i].scale.y = length;
        strings[i].rotation.set(dz / length, 0, -dx / length);
      });
      dishes.forEach((dish, i) => { dish.position.y = 0.68 + Math.max(0, Math.sin(t * 5.6 + i * 0.8)) * 0.02; });
      const beat = t * 5.6;
      const hop = Math.abs(Math.sin(beat / 2));
      pose.x = -0.45; pose.z = 0.35; pose.y = hop * 0.13; pose.turn = 0.12 + Math.sin(beat / 4) * 0.22;
      pose.lean = Math.sin(beat / 2) * 0.09;
      pose.leftFoot = [-0.28, Math.max(0, Math.sin(beat / 2)) * 0.16, 0.08]; pose.rightFoot = [0.28, Math.max(0, -Math.sin(beat / 2)) * 0.16, 0.08];
      pose.left = [-0.94, 0.5 + Math.sin(beat / 2) * 0.17, 0.22]; pose.right = [0.94, 0.5 - Math.sin(beat / 2) * 0.17, 0.22];
      pose.happy = t % 4 > 1; pose.mouth = 'open';
    },
  };
}

function waiting(kit: Kit): Scene {
  const glass = group(kit.ring(0.24, 0.045, kit.palette.brand, undefined, { rough: 0.3 }), at(kit.pill(0.045, 0.26, '#c98d55'), 0, -0.42, 0));
  const lens = kit.rod(0.23, 0.02, '#cdeaf6', { rough: 0.08 });
  glass.add(at(lens, 0, 0, 0, Math.PI / 2));
  return {
    root: group(at(plant(kit), -1.25, 0, -0.5), at(tree(kit), 1.3, 0, -0.7)), hat: 'none',
    attach: bag => { bag.rightHand.add(at(glass, 0.02, 0.45, 0.06)); return [glass]; },
    update(t, pose) {
      const scan = Math.sin(t * 1.4);
      pose.turn = scan * 0.4; pose.look = [scan, 0.2]; pose.mouth = 'flat';
      pose.right = [0.84, 0.0 + Math.sin(t * 2.8) * 0.05, 0.42]; pose.lean = scan * 0.04;
    },
  };
}

function stopped(kit: Kit): Scene {
  const grey = '#b9bec6';
  const cloud = group(at(kit.ball(0.27, grey, { rough: 1 }), 0, 0, 0), at(kit.ball(0.21, grey, { rough: 1 }), 0.27, -0.05, 0), at(kit.ball(0.2, grey, { rough: 1 }), -0.27, -0.05, 0));
  const drops = [0, 1, 2, 3, 4].map(() => kit.lathe([[0, -0.05], [0.03, -0.03], [0.03, 0], [0, 0.07]], '#7db9e8', { rough: 0.2 }));
  return {
    root: group(cloud, ...drops), hat: 'none',
    update(t, pose) {
      cloud.position.set(0.02 + Math.sin(t * 0.8) * 0.06, 2.42, 0.1);
      drops.forEach((drop, i) => {
        const p = (t * 0.8 + i * 0.37) % 1;
        drop.position.set(-0.34 + i * 0.17, 2.2 - p * 0.42, 0.12 + (i % 2) * 0.16);
        drop.scale.setScalar(Math.max(0.001, Math.sin(Math.PI * p)));
      });
      // Sitting down with its feet out.
      pose.y = -0.26; pose.leftFoot = [-0.3, 0.03, 0.62]; pose.rightFoot = [0.3, 0.03, 0.62];
      pose.left = [-0.7, -0.52, 0.34]; pose.right = [0.7, -0.52, 0.34];
      pose.lean = 0.05; pose.turn = 0.15; pose.mouth = 'sad'; pose.look = [0, -0.9];
    },
  };
}

export const scenes: Record<Mood, (kit: Kit) => Scene> = { waiting, ticket, confirmed, kitchen, ready, travel, finish, stopped };
