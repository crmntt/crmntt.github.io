import RAPIER from '../vendor/rapier.mjs';
import { Sim, LAYOUTS, placedFrom } from '../machine.js';
await RAPIER.init();
const mode = process.argv[2] || 'port', L = LAYOUTS[mode], placed = placedFrom(L.pos), sim = new Sim(RAPIER);
sim.reset(placed, { x0: -1, x1: L.cols + 1, y1: L.rows + .5 }); sim.drop(placed);
const F = sim.by.ferris; let n = 0;
while (sim.t < 60) { sim.step(); for (const b of sim.balls) if (b.live && !b.home && b.x > F.x - .2 && b.x < F.x + 3.2 && b.y > F.y && b.y < F.y + 3 && n++ % 48 === 0) console.log(sim.t.toFixed(2), (b.x - F.x).toFixed(2), (b.y - F.y).toFixed(2), 'v', b.vx.toFixed(2), b.vy.toFixed(2), b.ride ? 'ride' : ''); for (const e of sim.drain()) if (e.n === 'drum' || e.n === 'ferris') console.log(sim.t.toFixed(2), e.n, e.i ?? ''); }
