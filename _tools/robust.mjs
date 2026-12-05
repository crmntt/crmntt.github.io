// bun robust.mjs  — both default layouts under varied gravity; every run must reach the basket
import RAPIER from '../vendor/rapier.mjs';
import { Sim, LAYOUTS, placedFrom, TYPES, G } from '../machine.js';
await RAPIER.init();
const where = (sim, b) => { for (const I of sim.list) { const T = TYPES[I.t]; if (b.x >= I.x && b.x < I.x + T.w && b.y >= I.y && b.y < I.y + T.h) return I.id; } return '-'; };
for (const mode of (process.argv[2] ? [process.argv[2]] : ['land', 'port'])) {
  const L = LAYOUTS[mode], placed = placedFrom(L.pos); let ok = 0, out = [];
  for (let k = -6; k <= 6; k++) {
    const sim = new Sim(RAPIER); sim.reset(placed, { x0: -1, x1: L.cols + 1, y1: L.rows + .5 }); sim.drop(placed);
    sim.world.gravity = { x: 0, y: G * (1 + k * .02) };
    let wt = 0, lastAt = '';
    while (sim.t < 90 && !['done', 'lost', 'stuck'].includes(sim.status)) {
      sim.step(); if (!wt && sim.won) wt = sim.t;
      for (const b of sim.balls) if (b.live && !b.home && b.out == null) lastAt = b.kind + ' in ' + where(sim, b);
    }
    if (sim.status === 'done') ok++;
    out.push(`${k * 2}%:${sim.status}@${(wt || sim.t).toFixed(1)}` + (sim.status === 'done' ? '' : '[' + lastAt + ']'));
    sim.world.free();
  }
  console.log(mode, ok + '/13', out.join('  '));
}
