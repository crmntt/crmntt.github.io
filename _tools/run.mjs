// bun run.mjs land|port [secs] [v] [extra balls]  — prints the route the balls take
import RAPIER from '../vendor/rapier.mjs';
import { Sim, LAYOUTS, placedFrom, TYPES } from '../machine.js';
await RAPIER.init();
const mode = process.argv[2] || 'land', secs = +(process.argv[3] || 60), verbose = process.argv[4] === 'v', extra = +(process.argv[5] || 0);
const L = LAYOUTS[mode], placed = placedFrom(L.pos);
const sim = new Sim(RAPIER);
sim.reset(placed, { x0: -1, x1: L.cols + 1, y1: L.rows + .5 });
sim.drop(placed);
const where = b => { for (const I of sim.list) { const T = TYPES[I.t]; if (b.x >= I.x && b.x < I.x + T.w && b.y >= I.y && b.y < I.y + T.h) return I.id; } return '-'; };
let ids = new Map(), last = {}, sent = 0;
for (let i = 0; i < secs * 240; i++) {
  if (sent < extra && sim.t > 1.2 * (sent + 1)) { sim.press(placed); sent++; }
  sim.step();
  for (const e of sim.drain()) { if (e.n === 'roll' || e.n === 'rattle' || (e.n === 'hit' && !verbose)) continue; console.log(sim.t.toFixed(2), e.n, JSON.stringify({ ...e, n: undefined })); }
  for (const b of sim.balls) {
    if (!b.live || b.home) continue; if (!ids.has(b)) ids.set(b, b.kind + ids.size);
    const k = ids.get(b), w = where(b);
    if (last[k] !== w) { last[k] = w; console.log(sim.t.toFixed(2), '  ' + k, '->', w, `(${b.x.toFixed(2)},${b.y.toFixed(2)}) v=${Math.hypot(b.vx, b.vy).toFixed(2)}`); }
  }
  if (['done', 'lost', 'stuck'].includes(sim.status) && !sim._e) sim._e = sim.t;
  if (sim._e && sim.t > sim._e + .3) break;
}
console.log('END', sim.status, sim.t.toFixed(2), 'won', sim.won);
for (const b of sim.balls) if (b.live) console.log(' ', b.kind, b.home ? 'home' : '', `(${b.x.toFixed(2)},${b.y.toFixed(2)}) in ${where(b)}`);
