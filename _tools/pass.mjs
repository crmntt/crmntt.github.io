// bun pass.mjs  — every piece a ball can roll through, at several speeds: what speed does it come out at?
import RAPIER from '../vendor/rapier.mjs';
import { Sim, TYPES } from '../machine.js';
await RAPIER.init();
const row1 = { name: 1, pin: 1, gears: 1, bulb: 1, wow: 1 };
const only = process.argv[2];
for (const t of ['straight', 'spinner', 'tunnel', 'bell', 'chimes', 'rattle', 'bench', 'counter', 'bulb', 'pin', 'gears', 'wheel', 'ramp', 'stairs']) {
  if (only && only !== t) continue;
  const T = TYPES[t], r = row1[t] ? 1 : 0, out = [];
  for (const v0 of [.5, .8, 1.2, 2, 3, 5]) {
    const sim = new Sim(RAPIER);
    sim.reset([{ id: 'a', t: 'straight', x: 0, y: r }, { id: 'p', t, x: 2, y: 0 }, { id: 'b', t: 'straight', x: 2 + T.w, y: t === 'wheel' || t === 'ramp' || t === 'stairs' ? 1 : r }, { id: 'c', t: 'straight', x: 4 + T.w, y: t === 'wheel' || t === 'ramp' || t === 'stairs' ? 1 : r }], { x0: -6, x1: 20, y1: 6 });
    for (let i = 0; i < 60; i++) sim.step();
    const b = sim.spawn('steel', 1.2, r + .5, { vx: v0, w: v0 / .15 }); sim.setStatus('running');
    let res = 'stuck';
    for (let i = 0; i < 240 * 12; i++) { sim.step(); if (b.x > 2 + T.w + .5) { res = Math.hypot(b.vx, b.vy).toFixed(2) + '@' + (i / 240).toFixed(1) + 's'; break; } if (!b.live) { res = 'gone'; break; } }
    out.push(v0 + '→' + res); sim.world.free();
  }
  console.log(t.padEnd(9), out.join('   '));
}
