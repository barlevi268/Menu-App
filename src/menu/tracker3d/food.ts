import { Shape, type Object3D } from 'three';
import { at, group, Kit, stretch, white } from './kit';

/** Little foods, each roughly 0.4 across: tossed as snacks, packed in the bag and served at the end. */
export const foods = {
  donut(kit: Kit) {
    const donut = group(
      stretch(kit.ring(0.13, 0.075, '#e0a15e', undefined, { rough: 0.8 }), 1, 1, 0.9),
      at(stretch(kit.ring(0.13, 0.072, '#ff8fb1', undefined, { rough: 0.3 }), 1.02, 1.02, 0.8), 0, 0, 0.024),
    );
    const colors = [white, '#ffd84d', '#6fd3ff'];
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4;
      const r = 0.13 + Math.sin(i * 7) * 0.035;
      donut.add(at(kit.pill(0.008, 0.026, colors[i % 3]), Math.cos(a) * r, Math.sin(a) * r, 0.082, 0, 0, i * 1.7));
    }
    return donut;
  },
  pizza(kit: Kit) {
    const slice = new Shape();
    slice.moveTo(0, -0.24);
    slice.lineTo(0.17, 0.13);
    slice.quadraticCurveTo(0, 0.2, -0.17, 0.13);
    slice.closePath();
    const pizza = group(
      kit.puffy(slice, 0.03, 0.02, '#ffc64a', { rough: 0.5 }),
      at(kit.tube([[-0.19, 0.13, 0], [0, 0.2, 0], [0.19, 0.13, 0]], 0.042, '#d18f45', { rough: 0.85 }), 0, 0.01, 0),
    );
    for (const [x, y] of [[-0.05, 0.07], [0.07, 0.03], [0, -0.09]]) {
      pizza.add(at(kit.rod(0.038, 0.02, '#d9432f', { rough: 0.45 }), x, y, 0.036, Math.PI / 2));
    }
    pizza.add(at(stretch(kit.ball(0.03, '#4fa855'), 1, 0.5, 0.4), 0.02, 0.1, 0.038, 0, 0, 0.6));
    return pizza;
  },
  strawberry(kit: Kit) {
    const berry = group(kit.lathe([[0, -0.2], [0.06, -0.17], [0.13, -0.04], [0.15, 0.06], [0.11, 0.13], [0, 0.15]], '#ee3f4d', { rough: 0.35 }));
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      berry.add(at(stretch(kit.ball(0.05, '#4caf57'), 1.5, 0.35, 0.7), Math.cos(a) * 0.06, 0.15, Math.sin(a) * 0.06, 0, -a, -0.25));
    }
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, y = -0.1 + (i % 3) * 0.07;
      const r = [0.105, 0.138, 0.152][i % 3];
      berry.add(at(kit.ball(0.011, '#ffe9a8'), Math.cos(a) * r, y, Math.sin(a) * r));
    }
    return berry;
  },
  burger(kit: Kit) {
    const bun = '#dd9a4b';
    const top: Array<[number, number]> = [[0, 0]];
    for (let i = 0; i <= 10; i++) top.push([Math.cos(i / 10 * Math.PI / 2) * 0.22, Math.sin(i / 10 * Math.PI / 2) * 0.16]);
    const burger = group(
      at(stretch(kit.ball(0.21, bun, { rough: 0.6 }), 1, 0.4, 1), 0, -0.11, 0),
      at(kit.rod(0.215, 0.07, '#7a4326', { rough: 0.9 }), 0, -0.03, 0),
      at(kit.box(0.36, 0.02, 0.36, '#ffc93c', 0.01, { rough: 0.4 }), 0, 0.015, 0, 0, 0.4),
      at(kit.lathe(top, bun, { rough: 0.5 }), 0, 0.06, 0),
    );
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      burger.add(at(stretch(kit.ball(0.055, '#74c04b', { rough: 0.6 }), 1, 0.35, 1), Math.cos(a) * 0.19, 0.045 + (i % 2) * 0.012, Math.sin(a) * 0.19));
    }
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, r = 0.035 + (i % 4) * 0.035;
      burger.add(at(stretch(kit.ball(0.014, '#fff1cf'), 1.4, 0.7, 0.9), Math.cos(a) * r, 0.06 + Math.sqrt(Math.max(0, 1 - (r / 0.22) ** 2)) * 0.16, Math.sin(a) * r, 0, a));
    }
    return burger;
  },
  cookie(kit: Kit) {
    const cookie = group(at(stretch(kit.ball(0.18, '#cf924f', { rough: 0.9 }), 1, 1, 0.3), 0, 0, 0));
    for (const [x, y] of [[-0.08, 0.06], [0.05, 0.1], [0.09, -0.03], [-0.02, -0.02], [-0.07, -0.09], [0.04, -0.11]]) {
      cookie.add(at(stretch(kit.ball(0.026, '#5a3220'), 1, 1, 0.7), x, y, 0.046));
    }
    return cookie;
  },
} satisfies Record<string, (kit: Kit) => Object3D>;

export const snackOrder = ['pizza', 'donut', 'strawberry', 'burger', 'cookie'] as const;

export function drink(kit: Kit) {
  return group(
    at(kit.rod(0.13, 0.36, kit.palette.brand, { rough: 0.4 }, 0.17), 0, 0.18, 0),
    at(kit.rod(0.148, 0.12, white, {}, 0.158), 0, 0.18, 0),
    at(kit.rod(0.185, 0.04, white), 0, 0.37, 0),
    at(kit.rod(0.018, 0.3, '#ff6b6b'), 0.04, 0.5, 0, 0, 0, -0.18),
  );
}

/** Groceries peeking out of the top of the bag. */
export function packedFood(kit: Kit) {
  const loaf = group(kit.pill(0.115, 0.6, '#dd9a4b', { rough: 0.75 }));
  for (let i = 0; i < 3; i++) loaf.add(at(kit.pill(0.018, 0.1, '#f5cf94'), 0, 0.05 + i * 0.13, 0.108, 0, 0, 0.9));
  const greens = group();
  for (let i = 0; i < 6; i++) {
    greens.add(at(stretch(kit.ball(0.1, i % 2 ? '#5bb35a' : '#7ccb62', { rough: 0.8 }), 0.75, 1.6, 0.45),
      Math.cos(i) * 0.1, 0.05 + (i % 3) * 0.04, Math.sin(i * 1.7) * 0.07, 0, 0, Math.cos(i) * -0.5));
  }
  return group(
    at(loaf, -0.24, 0.13, -0.02, 0, 0, 0.2),
    at(greens, 0.3, 0.1, 0.02),
    at(kit.ball(0.15, '#ee4b3c', { rough: 0.3 }), 0.06, 0.0, 0.1),
    at(kit.ball(0.03, '#4caf57'), 0.06, 0.15, 0.1),
  );
}

export function plant(kit: Kit) {
  const leaves = group();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const out = 0.05 + (i % 3) * 0.06;
    leaves.add(at(stretch(kit.ball(0.12, i % 2 ? '#4fa862' : '#6fc27a', { rough: 0.75 }), 0.55, 1.5, 0.3),
      Math.cos(a) * out, 0.42 + (i % 4) * 0.05, Math.sin(a) * out, Math.sin(a) * 0.6, -a, -Math.cos(a) * 0.3));
  }
  return group(at(kit.rod(0.13, 0.27, kit.palette.brandSoft, {}, 0.17), 0, 0.135, 0), at(kit.ring(0.165, 0.028, white), 0, 0.27, 0, Math.PI / 2), leaves);
}

export function tree(kit: Kit, tall = 1) {
  return group(
    at(kit.rod(0.045, 0.4, '#a9744a'), 0, 0.2, 0),
    at(kit.ball(0.27 * tall, '#6cc07a', { rough: 0.85 }), 0, 0.58, 0),
    at(kit.ball(0.2 * tall, '#82d08d', { rough: 0.85 }), 0.13, 0.76, 0.05),
    at(kit.ball(0.17 * tall, '#5bb26b', { rough: 0.85 }), -0.16, 0.7, 0.04),
  );
}
