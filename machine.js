// The marble run's physics, on Rapier 2D. No DOM in here, so the same file runs headless for testing.
// Lengths are in cells of the pegboard; piece geometry is written in piece units (100 = one cell).

export const RB = .15;          // ball radius
export const G = 20;            // gravity, cells/s^2
export const H = 1 / 240;       // physics step
const U = 100;
const CARRY = 24;               // fastest a carried piece moves, cells/s

/* Flatten an SVG path (absolute M L Q C only) into points, so rails are drawn and collided from one string. */
export function flat(d, seg = 3) {
  const tk = d.match(/[MLQC]|-?\d*\.?\d+/g), out = [];
  let i = 0, cmd = 'M', x = 0, y = 0;
  const n = () => +tk[i++], hy = Math.hypot;
  while (i < tk.length) {
    if (/[MLQC]/.test(tk[i])) cmd = tk[i++];
    if (cmd === 'M' || cmd === 'L') { x = n(); y = n(); out.push([x, y]); }
    else if (cmd === 'Q') {
      const x1 = n(), y1 = n(), x2 = n(), y2 = n(), k = Math.max(4, Math.ceil((hy(x1 - x, y1 - y) + hy(x2 - x1, y2 - y1)) / seg));
      for (let j = 1; j <= k; j++) { const t = j / k, u = 1 - t; out.push([u * u * x + 2 * u * t * x1 + t * t * x2, u * u * y + 2 * u * t * y1 + t * t * y2]); }
      x = x2; y = y2;
    } else {
      const x1 = n(), y1 = n(), x2 = n(), y2 = n(), x3 = n(), y3 = n(), k = Math.max(6, Math.ceil((hy(x1 - x, y1 - y) + hy(x2 - x1, y2 - y1) + hy(x3 - x2, y3 - y2)) / seg));
      for (let j = 1; j <= k; j++) {
        const t = j / k, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t;
        out.push([a * x + b * x1 + c * x2 + e * x3, a * y + b * y1 + c * y2 + e * y3]);
      }
      x = x3; y = y3;
    }
  }
  return out;
}
/* An arc as a path of short lines. Angles in degrees: 0 is right, 90 is down. */
export function arcD(cx, cy, r, a0, a1, step = 5) {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / step)); let d = '';
  for (let i = 0; i <= n; i++) { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; d += (i ? ' L' : 'M') + (cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1); }
  return d;
}

/* ---------- shared geometry (the page draws from these too) ---------- */
export const DOM = { n: 5, x0: 57, step: 26, w: 7, h: 34, shelf: 68, ball: [187, 53] };
export const WHEEL = { cx: 100, cy: 106, r: 38, hub: 9, rot: -.175 };
export const PIN = { cx: 100, cy: 116, r: 37, rot: Math.PI / 4 };
export const BELL = { px: 100, py: 5 };
export const FLAP = { bulb: [50, 116, 36], bench: [236, 14, 38], counter: [100, 14, 38] };
export const LIFT = { x: 84, y0: 270, rise: 207, len: 64, tilt0: .05, tilt1: .3, gate: [21.5, 251, 1.5, 11] };
export const TANK = { x0: 58, x1: 222, top: 118, floor: 168 };
export const GEAR = { cx: 72, cy: 112, r: 36, n: 6, hub: 10, g2: [125, 82, 22] };
export const CHIME = [[58, 20, 30], [100, 14, 36], [142, 8, 42]];
export const STAIR = { n: 5, x0: 48, y0: 82, dx: 50, dy: 20, len: 44, rise: 3 };
export const LOOP = { cx: 170, cy: 207, r: 55 };
export const PLINKO = [[70, 100], [130, 100], [40, 130], [100, 130], [160, 130]];
export const RATTLE = { x0: 20, n: 8, step: 20 };
export const SPIN = { cx: 100, cy: 23, r: 24, rot: .52 };
export const BELT = { x0: 24, y0: 168, x1: 174, y1: 66, v: 2.2, r: 6 };          // the belt's top run, and how fast it moves
export const DRUM = [[20, 110, 128], [122, 200, 138]];                            // each skin: from x, to x, height
export const HOP = { t: [.36, .42], out: [252, 150] };                            // time in the air off each drum; where the last hop lands
export const FERRIS = { cx: 150, cy: 153, r: 103, n: 6, w: 1.4 };               // r is where a ball rides; w in radians a second
export const PAINT = ['red', 'yellow', 'blue', 'green'];
export const BOOST = { x0: 44, x1: 156, v: 5.5, a: 40 };                          // inside the tunnel: up to this speed, this quickly
export const CAT = { px: 96, py: 167, seat: [44, 150], swing: 1.4, hold: .24, apex: 38, land: [162, 150], out: 1.8 };   // the arm's pivot, where the ball sits, where it comes down
// the fish that brings the pearl up: u runs 0..1 over the jump
export function fishPose(u) {
  const x = 172 + 34 * u, y = 138 - 232 * u * (1 - u), a = Math.atan2(-232 * (1 - 2 * u), 34);
  return { x, y, a, mx: x + 26 * Math.cos(a), my: y + 26 * Math.sin(a) };
}
const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

/* A hinged flap that hangs into the ball's way. The ball swings it aside; the piece watches the angle. */
function flap(c, key, [px, py, len], o = {}) {
  const b = c.body('dyn', px, py, { ang: o.ang ?? 3.5 });
  c.box(b, 0, len / 2, o.hw ?? 1.6, len / 2, { den: o.den ?? .2, fr: 0, min: 1 });
  c.hinge(b, px, py); c.part(key, b); return b;
}
function flapHit(I, key) {      // true once each time the flap is knocked aside
  const f = I.parts[key], a = Math.abs(f.rotation()), all = I.m.fl || (I.m.fl = {}), m = all[key] || (all[key] = { rest: 0, armed: true });
  m.rest = a < .15 && Math.abs(f.angvel()) < 1.2 ? m.rest + H : 0;   // it has to hang still again before it counts a second time
  if (m.rest > .2) m.armed = true;
  if (m.armed && a > .5) { m.armed = false; m.rest = 0; return true; }
  return false;
}
const loc = (I, b) => { const T = TYPES[I.t]; return [(I.flip ? T.w - (b.x - I.x) : b.x - I.x) * U, (b.y - I.y) * U]; };
const inBox = (I, T, b, x0, y0, x1, y1) => { const [lx, ly] = loc(I, b); return lx >= x0 && lx <= x1 && ly >= y0 && ly <= y1; };
const speed = b => Math.hypot(b.vx, b.vy);

const stairLines = [{ d: 'M0,65 L42,67' }];
for (let i = 0; i < STAIR.n; i++) {
  const x = STAIR.x0 + i * STAIR.dx, y = STAIR.y0 + i * STAIR.dy, last = i === STAIR.n - 1;
  stairLines.push({ d: `M${x},${y} L${last ? 300 : x + STAIR.len},${y + STAIR.rise}`, a: 'none' });
}
let rattleD = `M0,65 L${RATTLE.x0},65`;
for (let i = 0; i < RATTLE.n; i++) rattleD += ` Q${RATTLE.x0 + i * RATTLE.step + RATTLE.step / 2},64.1 ${RATTLE.x0 + (i + 1) * RATTLE.step},65`;
rattleD += ' L200,65';

/* ---------- piece types ----------
   lines: wires. A rail carries the ball; a wall (wall:1) only guides it.
   Rails meet a cell edge with their top at y = 65 of that row, so the ball's centre runs along the row's middle. */
export const TYPES = {
  start: { w: 2, h: 2,
    lines: [{ d: 'M112,22 C130,110 160,165 200,165' }],
    build(c, I) { I.m.gate = c.peg(141.5, 59.5, 2.5); I.m.queue = 0; c.ball('steel', 132.3, 43.2); },
    post(I, sim) {                // more balls, one at a time, once the pin is out
      const m = I.m; if (!m.queue || !m.open) return;
      const x = I.c.X(132.3), y = I.c.Y(43.2);
      if (sim.balls.some(b => b.live && Math.hypot(b.x - x, b.y - y) < RB * 2.4)) return;
      m.queue--; sim.spawn('steel', x, y, { owner: I.id }); sim.trim(); sim.emit('pop');
    },
  },
  name: { w: 5, h: 2, lines: [{ d: 'M0,165 L500,165' }] },
  straight: { w: 2, h: 1, lines: [{ d: 'M0,65 L200,65' }] },
  ramp: { w: 2, h: 2, lines: [{ d: 'M0,65 C100,65 100,165 200,165' }] },
  turnDown: { w: 1, h: 1, lines: [{ d: 'M0,65 L38,65 L33,100' }, { d: 'M88,6 C88,50 67,64 67,100', wall: 1 }] },
  catch: { w: 1, h: 1, lines: [{ d: 'M26,2 L36,16 C36,43 62,65 92,65 L100,65' }, { d: 'M96,1 L70,20', wall: 1 }] },
  chute: { w: 1, h: 1, lines: [{ d: 'M33,0 L33,100', wall: 1 }, { d: 'M67,0 L67,100', wall: 1 }] },
  /* a little three-bladed spinner hanging over the rail */
  spinner: { w: 2, h: 1, lines: [{ d: 'M0,65 L200,65' }],
    build(c, I) {
      const b = c.body('dyn', SPIN.cx, SPIN.cy, { ang: 1.2, rot: SPIN.rot });
      for (let k = 0; k < 3; k++) { const a = k * 2 * Math.PI / 3; c.box(b, SPIN.r / 2 * Math.cos(a), SPIN.r / 2 * Math.sin(a), SPIN.r / 2, 1.4, { den: .05, fr: 0, min: 1, rot: a }); }
      c.hinge(b, SPIN.cx, SPIN.cy); c.part('spin', b);
    },
    post(I, sim) { const w = Math.abs(I.parts.spin.angvel()); if (w > 3 && !I.m.on) { I.m.on = true; sim.emit('whirr', { small: 1 }); } if (w < .8) I.m.on = false; },
  },
  /* a tunnel that sends the ball out faster than it came in, the way its arrows point */
  tunnel: { w: 2, h: 1, lines: [{ d: 'M0,65 L200,65' }],
    post(I, sim) {
      const c = I.c;
      for (const b of sim.balls) {
        if (!b.live || b.out != null || b.ride || b.home) continue;
        const [lx, ly] = loc(I, b);
        if (lx < BOOST.x0 || lx > BOOST.x1 || ly < 38 || ly > 57) { if (b.bo === I.id && (lx < BOOST.x0 - 24 || lx > BOOST.x1 + 24 || ly < 20 || ly > 76)) b.bo = null; continue; }
        const v = b.vx * c.sx, nv = v + Math.max(0, Math.min(BOOST.a * H, BOOST.v - v));
        b.body.setLinvel({ x: nv * c.sx, y: b.vy }, true); b.body.setAngvel(nv * c.sx / RB, true);      // rolling, so the rail does not eat the speed
        if (b.bo !== I.id) { b.bo = I.id; sim.emit('boost', { id: I.id }); }
      }
    },
  },
  /* a catapult: the ball rolls into the spoon, the arm winds for a moment and throws it over to the far rail */
  catapult: { w: 2, h: 2,
    lines: [{ d: 'M0,165 L30,165' }, { d: 'M30,165 L66,165', a: 'none' }, { d: 'M66,165 L66,141', wall: 1, a: 'none' }, { d: 'M136,156 Q138,165 148,165 L200,165' }],
    build(c, I) { c.part('arm', c.body('kin', CAT.px, CAT.py)); Object.assign(I.m, { a: 0, sw: 0, rest: 0, b: null, t: 0 }); },
    pre(I) {
      const c = I.c, m = I.m, arm = I.parts.arm;
      if (m.sw) { m.a += CAT.swing / .07 * H; if (m.a >= CAT.swing) { m.a = CAT.swing; m.sw = 0; m.rest = .2; } }      // up fast, a beat against the stop, back slowly
      else if (m.rest > 0) m.rest -= H;
      else if (m.a > 0) m.a = Math.max(0, m.a - CAT.swing / .5 * H);
      arm.setNextKinematicTranslation({ x: c.X(CAT.px), y: c.Y(CAT.py) }); arm.setNextKinematicRotation(m.a * c.sx);
    },
    post(I, sim) {
      const c = I.c, m = I.m, g = sim.world.gravity.y, [sx, sy] = CAT.seat;
      if (m.b && (!m.b.live || m.b.home || m.b.out != null || m.b.ride)) m.b = null;
      for (const b of sim.balls) {
        if (!b.live || b.out != null || b.ride || b.home) continue;
        const [lx, ly] = loc(I, b);
        if (b.fly === I.id) {                       // in the air: set it down rolling on the far rail
          if (lx > 120 && ly > 143 && b.vy > 0) { b.fly = null; b.body.setLinvel({ x: CAT.out * c.sx, y: 0 }, true); b.body.setAngvel(CAT.out * c.sx / RB, true); sim.emit('hit', { v: 4, kind: b.kind }); }
          else if (lx < -40 || lx > 240 || ly > 205 || ly < -90) b.fly = null;
          continue;
        }
        if (m.b === b) {                            // in the spoon: held on its seat while the arm winds
          b.body.setLinvel({ x: (sx - lx) / U * 18 * c.sx, y: Math.min(0, (sy - ly) / U * 18) }, true); b.body.setAngvel(0, true);
          if ((m.t -= H) > 0) continue;
          const up = Math.max(.2, (ly - CAT.apex) / U), vy = -Math.sqrt(2 * g * up), t = -vy / g + Math.sqrt(2 * (CAT.land[1] - CAT.apex) / U / g);
          b.body.setLinvel({ x: (CAT.land[0] - lx) / U / t * c.sx, y: vy }, true);
          b.fly = I.id; m.b = null; m.sw = 1; sim.emit('fling', { id: I.id });
        } else if (!m.b && !m.sw && m.a < .02 && lx > 30 && lx < 62 && ly > 136 && ly < 158) { m.b = b; m.t = CAT.hold; sim.emit('wind', { id: I.id }); }
      }
    },
  },

  dominoes: { w: 3, h: 1,
    lines: [{ d: 'M0,65 L22,65' }, { d: 'M22,65 L24,93 L57,93 L58,68' }, { d: 'M58,68 L191,68', a: 'none' },
      { d: 'M191,68 L206,73 L232,100', a: 'wire' }, { d: 'M292,8 C292,58 268,66 268,100', wall: 1 }],
    build(c, I) {
      I.m.down = []; I.m.q = 0; I.m.up = null;
      for (let i = 0; i < DOM.n; i++) {
        const b = c.body('dyn', DOM.x0 + i * DOM.step + DOM.w / 2, DOM.shelf - DOM.h / 2, { ang: .2 });
        c.box(b, 0, 0, DOM.w / 2, DOM.h / 2, { den: 15, fr: .15 }); c.part('d' + i, b);
      }
      c.ball('brass', DOM.ball[0], DOM.ball[1]);
    },
    post(I, sim) {
      const m = I.m, c = I.c, Ty = sim.R.RigidBodyType, T = TYPES.dominoes;
      if (m.up != null) {           // standing them back up for the next ball
        m.up += H / .5; sim.busy++;
        const k = smooth(m.up);
        for (let i = 0; i < DOM.n; i++) {
          const d = I.parts['d' + i], f = m.from[i], hx = c.X(DOM.x0 + i * DOM.step + DOM.w / 2), hy = c.Y(DOM.shelf - DOM.h / 2);
          d.setNextKinematicTranslation({ x: f.x + (hx - f.x) * k, y: f.y + (hy - f.y) * k }); d.setNextKinematicRotation(f.r * (1 - k));
        }
        if (m.up >= 1) {
          for (let i = 0; i < DOM.n; i++) { const d = I.parts['d' + i]; d.setBodyType(Ty.Dynamic, true); d.setLinvel({ x: 0, y: 0 }, true); d.setAngvel(0, true); }
          m.up = null; m.down = []; m.q = 0; c.ball('brass', DOM.ball[0], DOM.ball[1]); sim.emit('clack', { i: 3 });
        }
        return;
      }
      let calm = !I.tgt, fallen = false, has = false;
      for (let i = 0; i < DOM.n; i++) {
        const d = I.parts['d' + i], v = d.linvel();
        if (!m.down[i] && Math.abs(d.rotation()) > .3) { m.down[i] = true; sim.emit('clack', { i }); }
        if (m.down[i]) fallen = true;
        if (Math.abs(d.angvel()) > .3 || Math.hypot(v.x, v.y) > .2) { calm = false; sim.busy++; }
      }
      for (const b of sim.balls) {
        if (!b.live) continue;
        if (b.home && b.owner === I.id) {
          if (Math.abs(b.x - I.x - b.hx) > .06 || Math.abs(b.y - I.y - b.hy) > .08) { b.home = false; sim.emit('knock'); } else has = true;
        } else if (b.out == null && speed(b) > .3 && inBox(I, T, b, 0, 10, 240, 100)) calm = false;
      }
      m.q = (fallen || !has) && calm ? m.q + H : 0;
      if (m.q > 2) {                // all quiet: clear the shelf and start putting things back
        m.from = []; m.up = 0;
        for (let i = 0; i < DOM.n; i++) {
          const d = I.parts['d' + i], p = d.translation(); let r = d.rotation() % (2 * Math.PI); if (r > Math.PI) r -= 2 * Math.PI; if (r < -Math.PI) r += 2 * Math.PI;
          m.from.push({ x: p.x, y: p.y, r }); d.setBodyType(Ty.KinematicPositionBased, true);
        }
        for (const b of sim.balls) if (b.live && !b.home && b.out == null && inBox(I, T, b, 0, 10, 240, 100)) b.out = 0;
      }
    },
  },

  bell: { w: 2, h: 1, lines: [{ d: 'M0,65 L200,65' }],
    build(c, I) {
      const b = c.body('dyn', BELL.px, BELL.py, { ang: 2 });
      c.hull(b, [[-5, 10], [5, 10], [13, 36], [-13, 36]], { den: .12, fr: .1 }); c.disc(b, 0, 41, 4, { den: .12, fr: .1 });
      c.hinge(b, BELL.px, BELL.py); c.part('bell', b); I.m.cool = 0;
    },
    post(I, sim) {
      const w = Math.abs(I.parts.bell.angvel()); I.m.cool -= H;
      if (w > 2.2 && I.m.cool <= 0 && (I.m.pw || 0) < 1) { sim.emit('ding'); I.m.cool = .8; }
      I.m.pw = w;
    },
  },

  chimes: { w: 2, h: 1, lines: [{ d: 'M0,65 L200,65' }],
    build(c) { CHIME.forEach((f, i) => flap(c, 'c' + i, f, { hw: 1.3, den: .15, ang: 2.2 })); },
    post(I, sim) { for (let i = 0; i < CHIME.length; i++) if (flapHit(I, 'c' + i)) sim.emit('chime', { i }); },
  },

  wheel: { w: 2, h: 2,
    lines: [{ d: 'M0,65 L93,65' }, { d: 'M158,8 L158,118', wall: 1 }, { d: 'M112,150 C135,165 150,165 200,165' }],
    build(c, I) {
      const b = c.body('dyn', WHEEL.cx, WHEEL.cy, { ang: .7, rot: WHEEL.rot });
      c.box(b, 0, 0, WHEEL.r, 1.5, { den: .3, fr: .3 }); c.box(b, 0, 0, 1.5, WHEEL.r, { den: .3, fr: .3 }); c.disc(b, 0, 0, WHEEL.hub, { den: .3, fr: .3 });
      c.hinge(b, WHEEL.cx, WHEEL.cy); c.part('wheel', b); I.m.tk = b.rotation();
    },
    post(I, sim) { const a = I.parts.wheel.rotation(); if (Math.abs(a - I.m.tk) > .4) { I.m.tk = a; sim.emit('tick'); } },
  },

  pin: { w: 2, h: 2, lines: [{ d: 'M0,165 L200,165' }],
    build(c, I) {
      const b = c.body('dyn', PIN.cx, PIN.cy, { ang: .35, rot: PIN.rot });
      c.box(b, 0, 0, PIN.r, 1.4, { den: .02, fr: 0, min: 1 }); c.box(b, 0, 0, 1.4, PIN.r, { den: .02, fr: 0, min: 1 });
      c.hinge(b, PIN.cx, PIN.cy); c.part('pin', b);
    },
    post(I, sim) { const w = Math.abs(I.parts.pin.angvel()); if (w > 2 && !I.m.on) { I.m.on = true; sim.emit('whirr'); } if (w < .5) I.m.on = false; },
  },

  gears: { w: 2, h: 2, lines: [{ d: 'M0,165 L200,165' }],
    build(c, I) {
      const b = c.body('dyn', GEAR.cx, GEAR.cy, { ang: .5 });
      for (let k = 0; k < GEAR.n / 2; k++) c.box(b, 0, 0, GEAR.r, 1.5, { den: .03, fr: 0, min: 1, rot: k * 2 * Math.PI / GEAR.n });
      c.disc(b, 0, 0, GEAR.hub, { den: .03, fr: 0, min: 1 });
      c.hinge(b, GEAR.cx, GEAR.cy); c.part('gear', b); I.m.tk = 0;
    },
    post(I, sim) { const a = I.parts.gear.rotation(); if (Math.abs(a - I.m.tk) > 2 * Math.PI / GEAR.n) { I.m.tk = a; sim.emit('tick'); } },
  },

  bulb: { w: 1, h: 2, lines: [{ d: 'M0,165 L100,165' }],
    build(c) { flap(c, 'flap', FLAP.bulb); },
    post(I, sim) { if (flapHit(I, 'flap')) { I.m.lit = !I.m.lit; sim.emit('bulb', { id: I.id }); } },
  },

  saltwake: { w: 3, h: 2,
    lines: [{ d: 'M0,65 L52,65' }, { d: 'M58,104 L58,168 L222,168 L222,108', wall: 1 }, { d: 'M226,152 Q240,165 262,165 L300,165' }],
    build(c, I) { I.m.ph = 'idle'; I.m.t = 0; I.m.u = 0; I.m.q = 0; },
    post(I, sim) {
      const T = TYPES.saltwake, m = I.m, c = I.c;
      for (const b of sim.balls) {     // a ball that lands in the water sinks
        if (!b.live || b.out != null || !inBox(I, T, b, TANK.x0, TANK.top, TANK.x1, TANK.floor)) continue;
        b.out = 0; b.body.setLinearDamping(14); sim.emit('splash', { id: I.id, x: loc(I, b)[0] }); m.q++;
      }
      if (m.ph === 'idle' && m.q > 0) { m.q--; m.ph = 'wait'; m.t = 0; }
      if (m.ph === 'wait') { sim.busy++; m.t += H; if (m.t > .5) { m.ph = 'jump'; m.u = 0; m.held = true; sim.emit('splash', { id: I.id, x: fishPose(0).x }); } }
      else if (m.ph === 'jump') {       // a fish brings up a pearl and flicks it onto the rail
        sim.busy++; m.u += H / .8;
        if (m.held && m.u >= .5) {
          m.held = false; const f = fishPose(.5);
          sim.spawn('pearl', c.X(f.mx + 4), c.Y(f.my - 8), { owner: I.id, vx: 2.2 * c.sx, vy: -.6, w: 2.2 / RB * c.sx }); sim.emit('pop');
        }
        if (m.u >= 1) { m.ph = 'idle'; sim.emit('splash', { id: I.id, x: fishPose(1).x, soft: 1 }); }
      }
    },
  },

  wow: { w: 3, h: 2, lines: [{ d: 'M0,165 L300,165' }] },

  bench: { w: 3, h: 1, lines: [{ d: 'M0,65 L300,65' }],
    build(c) { flap(c, 'flap', FLAP.bench); },
    post(I, sim) { if (flapHit(I, 'flap')) sim.emit('bench', { id: I.id }); },
  },
  counter: { w: 2, h: 1, lines: [{ d: 'M0,65 L200,65' }],
    build(c) { flap(c, 'flap', FLAP.counter); },
    post(I, sim) { if (flapHit(I, 'flap')) sim.emit('count', { id: I.id }); },
  },
  rattle: { w: 2, h: 1, lines: [{ d: rattleD }],
    post(I, sim) {
      for (const b of sim.balls) {
        if (!b.live) continue; const [lx, ly] = loc(I, b);
        if (lx < RATTLE.x0 || lx > 200 - RATTLE.x0 || ly < 30 || ly > 62) continue;
        const k = I.id + ((lx - RATTLE.x0) / RATTLE.step | 0); if (b.rt !== k) { b.rt = k; sim.emit('rattle'); }
      }
    },
  },

  lift: { w: 1, h: 3,
    lines: [{ d: 'M0,265 L20,266.5' }, { d: 'M86,294 L86,66', ad: 'M86,270 L86,66', a: 'wire', fr: .15 }, { d: 'M86,66 L100,65' }],
    build(c, I) {
      const b = c.body('kin', LIFT.x, LIFT.y0, { rot: LIFT.tilt0 });
      c.box(b, -LIFT.len / 2, 1.5, LIFT.len / 2, 1.5, { fr: .8 }); c.part('tray', b);
      I.m.gate = c.bar(...LIFT.gate); I.m.gate.setEnabled(false);       // holds the next ball back while the tray is away
      Object.assign(I.m, { ph: 'idle', t: 0, p: 0, away: false });
    },
    pre(I, sim) {
      const T = TYPES.lift, m = I.m, c = I.c, tray = I.parts.tray;
      if (m.ph === 'idle') {
        const on = sim.balls.some(b => b.live && inBox(I, T, b, 28, 225, 82, 264) && Math.hypot(b.vx, b.vy) < 1.5);
        m.t = on ? m.t + H : 0; if (m.t > .12) { m.ph = 'up'; m.t = 0; sim.emit('lift'); }
      } else if (m.ph === 'up') { m.t += H / 1.7; m.p = smooth(m.t); if (m.t >= 1) { m.ph = 'hold'; m.t = 0; } }
      else if (m.ph === 'hold') { m.t += H / .7; if (m.t >= 1) { m.ph = 'down'; m.t = 0; } }
      else if (m.ph === 'down') { m.t += H / 1; m.p = 1 - smooth(m.t); if (m.t >= 1) { m.ph = 'idle'; m.t = 0; m.p = 0; } }
      const away = m.ph !== 'idle';
      if (away) sim.busy++;
      if (away !== m.away) { m.away = away; m.gate.setEnabled(away); }
      const tilt = LIFT.tilt0 + (LIFT.tilt1 - LIFT.tilt0) * smooth((m.p - .82) / .18);
      tray.setNextKinematicTranslation({ x: c.X(LIFT.x), y: c.Y(LIFT.y0 - LIFT.rise * m.p) });
      tray.setNextKinematicRotation(tilt * c.sx);
    },
  },

  /* down a row and back the way it came */
  zigzag: { w: 2, h: 2, lines: [{ d: 'M0,65 L118,73' }, { d: 'M194,22 C194,112 176,158 122,161 L0,165' }] },

  /* pegs to rattle through, then out of the bottom of the first column */
  plinko: { w: 2, h: 2,
    lines: [{ d: 'M0,65 L34,67' }, { d: 'M2,69 L2,168 L31,192 L31,200', wall: 1 }, { d: 'M198,6 L198,170 L69,194 L69,200', wall: 1 }],
    build(c) { for (const [x, y] of PLINKO) c.peg(x, y, 4); },
  },

  /* five keys, one row down */
  stairs: { w: 3, h: 2, lines: stairLines,
    post(I, sim) {
      for (const b of sim.balls) {
        if (!b.live) continue; const [lx, ly] = loc(I, b);
        if (lx < STAIR.x0 - 6 || lx > 300 || ly < 40 || ly > 175) continue;
        const i = Math.max(0, Math.min(STAIR.n - 1, (lx - STAIR.x0) / STAIR.dx | 0)), y = STAIR.y0 + i * STAIR.dy;
        if (ly < y - 26) continue;      // still in the air above this key
        const k = I.id + i; if (b.st !== k) { b.st = k; sim.emit('note', { i, id: I.id }); }
      }
    },
  },

  /* a loop the loop: a drop down the shaft for speed, then round. A ball that is fast enough is carried round the track exactly;
     a slow one just rolls past underneath. (Left to the solver, a fast ball hops along a tight curve and loses its speed.) */
  loop: { w: 3, h: 3,
    lines: [{ d: 'M0,65 L18,65 L18,190 ' + arcD(88, 190, 70, 180, 90, 2).replace('M', 'L') + ' L170,262 L300,265', fr: .02, min: 1 },
      { d: 'M51,22 L51,172', wall: 1 }, { d: arcD(LOOP.cx, LOOP.cy, LOOP.r, 90, -270, 6), nc: 1 }],
    post(I, sim) {
      const c = I.c, rc = LOOP.r / U - RB, Ty = sim.R.RigidBodyType;
      for (const b of sim.balls) {
        if (!b.live || b.out != null || b.home) continue;
        if (b.ride === I.id) {
          const r = b.rd, v = Math.sqrt(Math.max(1, r.v0 * r.v0 - 2 * G * rc * (1 - Math.cos(r.th))));
          r.th += v * H / rc; r.rot += v / RB * H * c.sx;
          if (r.th >= 2 * Math.PI) {          // back at the bottom: let go
            b.body.setBodyType(Ty.Dynamic, true); b.body.setTranslation({ x: c.X(LOOP.cx + 3), y: c.Y(LOOP.cy) + rc - .003 }, true);
            b.body.setLinvel({ x: r.v0 * .95 * c.sx, y: 0 }, true); b.body.setAngvel(0, true); b.ride = null; b.rode = I.id; continue;
          }
          b.body.setNextKinematicTranslation({ x: c.X(LOOP.cx + rc * U * Math.sin(r.th)), y: c.Y(LOOP.cy + rc * U * Math.cos(r.th)) });
          b.body.setNextKinematicRotation(r.rot); sim.busy++; continue;
        }
        const [lx, ly] = loc(I, b);
        if (b.rode === I.id) { if (lx > LOOP.cx + LOOP.r || lx < 60 || ly < 0 || ly > 300) b.rode = null; continue; }
        if (b.ride) continue;
        const vx = b.vx * c.sx;
        if (lx >= LOOP.cx && lx < LOOP.cx + 16 && Math.abs(ly - LOOP.cy - rc * U) < 6 && vx * vx >= 5.1 * G * rc && vx > 0) {
          b.ride = I.id; b.rd = { th: (lx - LOOP.cx) / (rc * U), v0: vx, rot: b.rot }; b.body.setBodyType(Ty.KinematicPositionBased, true); sim.emit('loop');
        }
      }
    },
  },

  /* a conveyor: up a row. Whatever touches the belt is taken along at the belt's speed. */
  belt: { w: 2, h: 2,
    lines: [{ d: `M0,165 L${BELT.x0},${BELT.y0}` }, { d: `M${BELT.x0},${BELT.y0} L${BELT.x1},${BELT.y1}`, a: 'none', fr: 0, min: 1 }, { d: `M${BELT.x1},${BELT.y1} L200,65` }],
    post(I, sim) {
      const c = I.c, P = [[BELT.x0, BELT.y0], [BELT.x1, BELT.y1], [200, 65]];
      for (const b of sim.balls) {
        if (!b.live || b.out != null || b.ride || b.home) continue;
        const [lx, ly] = loc(I, b); let best = 1e9, qx = 0, qy = 0;
        for (let i = 0; i < 2; i++) {             // nearest point of the belt's top run
          const ax = P[i][0], ay = P[i][1], ex = P[i + 1][0] - ax, ey = P[i + 1][1] - ay, t = Math.max(0, Math.min(1, ((lx - ax) * ex + (ly - ay) * ey) / (ex * ex + ey * ey)));
          const x = ax + ex * t, y = ay + ey * t, d = Math.hypot(lx - x, ly - y); if (d < best) { best = d; qx = x; qy = y; }
        }
        if (lx < BELT.x0 - 4 || lx > 199 || ly > qy || best > RB * U + 3) { if (b.bl === I.id && best > 45) b.bl = null; continue; }
        const nx = (lx - qx) / best, ny = (ly - qy) / best, ux = -ny, uy = nx;      // along the belt, uphill
        const vx = b.vx * c.sx, vn = vx * nx + b.vy * ny; let vt = vx * ux + b.vy * uy;
        vt += Math.max(-40 * H, Math.min(40 * H, BELT.v - vt));
        b.body.setLinvel({ x: (vt * ux + Math.min(vn, .3) * nx) * c.sx, y: vt * uy + Math.min(vn, .3) * ny }, true); b.body.setAngvel(0, true);
        if (b.bl !== I.id) { b.bl = I.id; sim.emit('belt', { id: I.id }); }
      }
    },
  },

  /* a pot of paint over the rail: each ball comes out the next colour */
  paint: { w: 2, h: 1, lines: [{ d: 'M0,65 L200,65' }],
    build(c, I) { I.m.i = 0; },
    post(I, sim) {
      for (const b of sim.balls) {
        if (!b.live || b.out != null || b.home) continue;
        const [lx, ly] = loc(I, b), under = lx > 93 && lx < 107 && ly > 20 && ly < 68;
        if (under && b.pt !== I.id) { b.pt = I.id; b.kind = PAINT[I.m.i++ % PAINT.length]; sim.emit('paint', { id: I.id, c: b.kind }); }
        else if (!under && b.pt === I.id && (lx < 60 || lx > 140)) b.pt = null;
      }
    },
  },

  /* two drums: the ball hops from one to the other and down a row. Each skin sends it exactly where the next thing is. */
  drums: { w: 3, h: 2, lines: [{ d: 'M0,65 L14,65' }, { d: 'M64,8 L64,62', wall: 1 }, { d: 'M226,154 L236,164 L252,165 L300,165' }],
    build(c) { for (const [x0, x1, y] of DRUM) c.bar((x0 + x1) / 2, y + 4, (x1 - x0) / 2, 4); },
    post(I, sim) {
      const c = I.c, g = sim.world.gravity.y;
      for (const b of sim.balls) {
        if (!b.live || b.out != null || b.ride || b.home || b.vy < -.2) continue;
        const [lx, ly] = loc(I, b);
        for (let i = 0; i < DRUM.length; i++) {
          const [x0, x1, y] = DRUM[i];
          if (lx < x0 - 4 || lx > x1 + 4 || ly < y - RB * U - 2 || ly > y - RB * U + 8) continue;
          const [tx, ty] = i < DRUM.length - 1 ? [(DRUM[i + 1][0] + DRUM[i + 1][1]) / 2, DRUM[i + 1][2] - RB * U] : HOP.out, t = HOP.t[i];
          b.body.setLinvel({ x: (tx - lx) / U / t * 1.03 * c.sx, y: (ty - ly) / U / t - g * t / 2 }, true);
          sim.emit('drum', { id: I.id, i }); break;
        }
      }
    },
  },

  /* a big wheel: a ball waits at the bottom, the next free seat takes it over the top and sets it down two rows up */
  ferris: { w: 3, h: 3,
    lines: [{ d: 'M0,265 L96,266 Q138,267 150,271 L160,269.5 L165,256' }, { d: 'M166,260 L166,206', wall: 1 }, { d: 'M150,65 L300,65' }],
    build(c, I) { c.part('wheel', c.body('kin', FERRIS.cx, FERRIS.cy)); I.m.a = 0; I.m.seat = []; },
    pre(I) {
      const c = I.c, w = I.parts.wheel; I.m.a += FERRIS.w * H;
      w.setNextKinematicTranslation({ x: c.X(FERRIS.cx), y: c.Y(FERRIS.cy) }); w.setNextKinematicRotation(I.m.a * c.sx);
    },
    post(I, sim) {
      const c = I.c, m = I.m, F = FERRIS, Ty = sim.R.RigidBodyType, step = 2 * Math.PI / F.n;
      for (const b of sim.balls) {
        if (!b.live || b.out != null || b.home) continue;
        if (b.ride === I.id) {
          const r = b.rd; r.go += F.w * H; sim.busy++;
          if (r.go >= Math.PI) {              // at the top: set it down on the rail, rolling as fast as the wheel turns
            b.body.setBodyType(Ty.Dynamic, true); b.col.setSensor(false);
            b.body.setTranslation({ x: c.X(F.cx), y: c.Y(F.cy - F.r) - .003 }, true);
            b.body.setLinvel({ x: F.w * F.r / U * c.sx, y: 0 }, true); b.body.setAngvel(F.w * F.r / U / RB * c.sx, true);
            m.seat[r.k] = false; b.ride = null; continue;
          }
          const th = Math.PI / 2 + r.go;
          b.body.setNextKinematicTranslation({ x: c.X(F.cx + F.r * Math.cos(th)), y: c.Y(F.cy + F.r * Math.sin(th)) });
          continue;
        }
        if (b.ride) continue;
        const [lx, ly] = loc(I, b), near = lx > 112 && lx < 168 && ly > 226 && ly < 266;
        if (near !== (b.fz === I.id)) { b.fz = near ? I.id : null; b.body.setLinearDamping(near ? 5 : .12); }      // the pocket is padded: a ball settles in it quickly
        if (lx < 136 || !near || ly < 242) continue;
        sim.busy++;
        if (speed(b) > .8) continue;
        for (let k = 0; k < F.n; k++) {       // a seat that is just passing the bottom
          if (m.seat[k]) continue;
          let th = (m.a + k * step - Math.PI / 2) % (2 * Math.PI); if (th < 0) th += 2 * Math.PI;
          if (th >= F.w * H) continue;
          m.seat[k] = true; b.ride = I.id; b.rd = { k, go: th };
          b.body.setBodyType(Ty.KinematicPositionBased, true); b.col.setSensor(true); b.body.setLinearDamping(.12); b.fz = null; sim.emit('ferris', { id: I.id }); break;
        }
      }
    },
  },

  basket: { w: 3, h: 1,
    lines: [{ d: 'M0,65 L46,65' }, { d: 'M50,69 L55,95 L93,95 L99,34', fr: .5 }],
    post(I, sim) {
      const T = TYPES.basket;
      for (const b of sim.balls) {
        if (!b.live || b.out != null) continue;
        b.bt = inBox(I, T, b, 56, 68, 94, 96) && speed(b) < .3 ? (b.bt || 0) + H : 0;
        if (b.bt > .15) { b.out = -1; I.m.won = (I.m.won || 0) + 1; sim.won++; sim.emit('won', { id: I.id, k: sim.won }); }
      }
    },
  },

  controls: { w: 3, h: 1 },
};

/* ---------- pieces and default layouts: [column, row, flipped] ---------- */
const many = (p, t, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [p + (i + 1), t]));
export const PIECES = { start: 'start', name: 'name', dom: 'dominoes', bell: 'bell', wheel: 'wheel', pin: 'pin', bulb: 'bulb', salt: 'saltwake', wow: 'wow',
  lift: 'lift', bench: 'bench', counter: 'counter', basket: 'basket', ctl: 'controls',
  loop: 'loop', plinko: 'plinko', stairs: 'stairs', gears: 'gears', chimes: 'chimes', rattle: 'rattle', spin: 'spinner', tunnel: 'tunnel',
  belt: 'belt', paint: 'paint', drums: 'drums', ferris: 'ferris', zig1: 'zigzag', zig2: 'zigzag', cat: 'catapult',
  ...many('td', 'turnDown', 15), ...many('c', 'catch', 17), ...many('ch', 'chute', 10) };
/* Every piece in a default layout is on the ball's way. Spare ones come out of the parts drawer. */
export const LAYOUTS = {
  land: { cols: 20, rows: 11, pos: {
    start: [0, 0], name: [2, 0], dom: [7, 1], ctl: [17, 0],
    c1: [9, 2, 1], bell: [7, 2], spin: [5, 2], td2: [4, 2, 1],
    c4: [4, 3], chimes: [5, 3], bench: [7, 3], belt: [10, 2], tunnel: [12, 2], cat: [14, 1], wheel: [16, 2], td1: [18, 3], ch1: [18, 4],
    c2: [18, 5, 1], bulb: [17, 4, 1], rattle: [15, 5, 1], pin: [13, 4, 1], salt: [10, 5, 1], wow: [7, 5, 1], lift: [6, 4, 1], loop: [3, 4, 1], zig1: [1, 6, 1],
    stairs: [3, 7], gears: [6, 7], drums: [8, 8], paint: [11, 9], ferris: [13, 7], plinko: [16, 7], c3: [16, 9], zig2: [17, 9],
    counter: [15, 10, 1], basket: [12, 10, 1] } },
  port: { cols: 6, rows: 33, pos: {
    name: [0, 0], start: [0, 2], ctl: [2, 2], dom: [2, 3],
    c1: [4, 4, 1], bell: [2, 4], td1: [1, 4, 1],
    c2: [1, 5], wheel: [2, 5], bulb: [4, 5], td2: [5, 6],
    c3: [5, 7, 1], chimes: [3, 7], tunnel: [1, 7, 1], td3: [0, 7, 1],
    c4: [0, 8], salt: [1, 8], td4: [4, 9],
    ch1: [4, 10], c5: [4, 11, 1], wow: [1, 10, 1], td5: [0, 11, 1],
    ch2: [0, 12], ch3: [0, 13], c6: [0, 14], lift: [1, 12], loop: [2, 12], td6: [5, 14],
    c7: [5, 15, 1], bench: [2, 15, 1], td7: [1, 15, 1],
    c8: [1, 16], stairs: [2, 16], td8: [5, 17],
    ch4: [5, 18], c9: [5, 19, 1], gears: [3, 18, 1], pin: [1, 18, 1], td9: [0, 19, 1],
    c10: [0, 20], counter: [1, 20], paint: [3, 20], td10: [5, 20],
    c11: [5, 21, 1], spin: [3, 21], plinko: [1, 21, 1], c12: [2, 23], belt: [3, 22], td11: [5, 22],
    ch5: [5, 23], ch6: [5, 24], ch7: [5, 25], c13: [5, 26, 1], ferris: [2, 24, 1], td12: [1, 24, 1],
    ch8: [1, 25], ch9: [1, 26], c14: [1, 27], drums: [2, 27], td13: [5, 28],
    c15: [5, 29, 1], rattle: [3, 29, 1], td14: [2, 29, 1],
    ch10: [2, 30], c16: [2, 31], cat: [3, 30], td15: [5, 31],
    c17: [5, 32, 1], basket: [2, 32, 1] } },
};

/* ---------- building helpers: local piece units in, flipped and placed bodies out ---------- */
class Ctx {
  constructor(sim, I) { this.sim = sim; this.I = I; this.T = TYPES[I.t]; this.sx = I.flip ? -1 : 1; }
  LX(lx) { return this.I.flip ? this.T.w - lx / U : lx / U; }
  X(lx) { return this.I.x + this.LX(lx); }
  Y(ly) { return this.I.y + ly / U; }
  fix(d) { return this.sim.world.createCollider(d, this.I.base); }       // part of the piece itself: it moves when the piece is carried
  line(pts, o = {}) {
    const R = this.sim.R, v = new Float32Array(pts.length * 2);
    pts.forEach((p, i) => { v[2 * i] = this.LX(p[0]); v[2 * i + 1] = p[1] / U; });
    const d = R.ColliderDesc.polyline(v).setFriction(o.fr ?? .7).setRestitution(0);
    if (o.min) d.setFrictionCombineRule(R.CoefficientCombineRule.Min);
    return this.fix(d);
  }
  peg(lx, ly, r = 2.5) { return this.fix(this.sim.R.ColliderDesc.ball(r / U).setTranslation(this.LX(lx), ly / U).setFriction(.05).setRestitution(.1)); }
  bar(lx, ly, hw, hh) { return this.fix(this.sim.R.ColliderDesc.cuboid(hw / U, hh / U).setTranslation(this.LX(lx), ly / U).setFriction(.05)); }
  body(kind, lx, ly, o = {}) {
    const D = this.sim.R.RigidBodyDesc;
    const d = (kind === 'kin' ? D.kinematicPositionBased() : D.dynamic()).setTranslation(this.X(lx), this.Y(ly)).setRotation((o.rot || 0) * this.sx)
      .setLinearDamping(o.lin ?? 0).setAngularDamping(o.ang ?? 0).setCanSleep(false);
    const b = this.sim.world.createRigidBody(d); this.I.bodies.push(b); return b;
  }
  shape(b, d, o) {
    d.setDensity(o.den ?? 1).setFriction(o.fr ?? .5).setRestitution(0);
    if (o.min) d.setFrictionCombineRule(this.sim.R.CoefficientCombineRule.Min);
    return this.sim.world.createCollider(d, b);
  }
  box(b, cx, cy, hw, hh, o = {}) { return this.shape(b, this.sim.R.ColliderDesc.cuboid(hw / U, hh / U).setTranslation(this.sx * cx / U, cy / U).setRotation((o.rot || 0) * this.sx), o); }
  disc(b, cx, cy, r, o = {}) { return this.shape(b, this.sim.R.ColliderDesc.ball(r / U).setTranslation(this.sx * cx / U, cy / U), o); }
  hull(b, pts, o = {}) { return this.shape(b, this.sim.R.ColliderDesc.convexHull(new Float32Array(pts.flatMap(p => [this.sx * p[0] / U, p[1] / U]))), o); }
  hinge(b, lx, ly) { this.sim.world.createImpulseJoint(this.sim.R.JointData.revolute({ x: this.LX(lx), y: ly / U }, { x: 0, y: 0 }), this.I.base, b, true); }
  part(key, b) { this.I.parts[key] = b; }
  ball(kind, lx, ly) {      // the ball this piece keeps ready; not made again while one is still waiting
    if (this.sim.balls.some(b => b.live && b.home && b.owner === this.I.id)) return null;
    return this.sim.spawn(kind, this.X(lx), this.Y(ly), { owner: this.I.id, home: true, hx: this.LX(lx), hy: ly / U });
  }
}

/* ---------- the machine ---------- */
export class Sim {
  constructor(R) {
    this.R = R; this.world = null; this.list = []; this.by = {}; this.balls = []; this.ev = []; this.max = 40;
    this.status = 'ready'; this.t = 0; this.still = 0; this.busy = 0; this.won = 0; this.fell = false; this.bounds = { x0: 0, x1: 20, y1: 11 };
  }
  emit(n, d) { this.ev.push(Object.assign({ n }, d)); }
  drain() { const e = this.ev; this.ev = []; return e; }
  setStatus(s) { if (this.status === s) return; this.status = s; this.emit('status', { s }); }

  reset(placed, bounds) {
    if (bounds) this.bounds = bounds;
    if (this.world) this.world.free();
    const R = this.R, w = this.world = new R.World({ x: 0, y: G }), b = this.bounds;
    w.timestep = H; w.lengthUnit = .3; w.numSolverIterations = 8;
    const edge = (...v) => w.createCollider(R.ColliderDesc.polyline(new Float32Array(v)).setFriction(.6).setRestitution(.25));
    edge(b.x0, -40, b.x0, b.y1, b.x1, b.y1, b.x1, -40);     // lost balls stop at the board's edges
    this.list = []; this.by = {}; this.balls = []; this.t = 0; this.still = 0; this.won = 0; this.fell = false; this.status = 'none';
    for (const p of placed) this.add(p);
    this.setStatus('ready');
  }
  add(p) {
    const T = TYPES[p.t], R = this.R, I = { id: p.id, t: p.t, x: p.x, y: p.y, flip: !!p.flip, m: {}, bodies: [], parts: {}, tgt: null };
    I.base = this.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y));
    this.by[I.id] = I; this.list.push(I);
    const c = I.c = new Ctx(this, I);
    for (const l of T.lines || []) if (!l.nc) c.line(flat(l.d), l.wall ? { fr: .03, min: 1 } : { fr: l.fr, min: l.min });
    if (T.build) T.build(c, I, this);
    return I;
  }
  remove(id) {
    const I = this.by[id]; if (!I) return;
    for (const b of this.balls) if (b.live && b.owner === id && b.home) this.kill(b);
    for (const body of I.bodies) this.world.removeRigidBody(body);
    this.world.removeRigidBody(I.base);
    delete this.by[id]; this.list.splice(this.list.indexOf(I), 1);
  }

  /* carrying a piece: it stays in the world and chases the pointer, taking whatever is riding on it along */
  moveTo(id, x, y) { const I = this.by[id]; if (I) I.tgt = { x, y, hold: true }; }
  release(id, x, y) { const I = this.by[id]; if (I) I.tgt = { x, y, hold: false }; }

  spawn(kind, x, y, o = {}) {
    const R = this.R;
    const body = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y).setLinvel(o.vx || 0, o.vy || 0).setAngvel(o.w || 0)
      .setLinearDamping(.12).setAngularDamping(.08).setCcdEnabled(true).setCanSleep(false));
    const col = this.world.createCollider(R.ColliderDesc.ball(RB).setDensity(1).setFriction(.7).setRestitution(.05), body);
    const b = { kind, body, col, owner: o.owner, home: !!o.home, hx: o.hx, hy: o.hy, live: true, op: 1, out: null, idle: 0, x, y, rot: 0, vx: o.vx || 0, vy: o.vy || 0, roll: 0, cool: 0 };
    this.balls.push(b); return b;
  }
  kill(b) { if (!b.live) return; b.live = false; b.op = 0; this.world.removeRigidBody(b.body); }
  trim() {                    // keep the crowd down: the oldest loose balls fade first
    let n = 0; for (const b of this.balls) if (b.live && !b.home && b.out == null) n++;
    for (const b of this.balls) { if (n <= this.max) break; if (b.live && !b.home && b.out == null) { b.out = 0; n--; } }
    if (this.balls.length > 300) this.balls = this.balls.filter(b => b.live);
  }
  /* a ball dropped in by hand, anywhere */
  ball(x, y) {
    const b = this.spawn('steel', x, y); this.trim();
    if (this.status !== 'running') { this.won = 0; this.fell = false; this.still = 0; this.setStatus('running'); }
    return b;
  }

  /* press the button: put everything back, let it settle, then pull the pin */
  drop(placed) {
    this.reset(placed);
    for (let i = 0; i < 80; i++) this.step();
    this.ev = [];
    for (const S of this.list) {
      if (S.t !== 'start' || !S.m.gate) continue;
      this.world.removeCollider(S.m.gate, true); S.m.gate = null; S.m.open = true;
      for (const b of this.balls) if (b.owner === S.id) b.home = false;
    }
    this.setStatus('running');
  }
  /* the button again while things are moving: one more ball down the same run. True if it started the run over instead. */
  press(placed) {
    const open = this.list.filter(I => I.t === 'start' && I.m.open);
    if (this.status === 'running' && open.length) { for (const S of open) S.m.queue++; return false; }
    this.drop(placed); return true;
  }

  step() {
    this.busy = 0;
    for (const I of this.list) {
      if (I.tgt) {
        const g = I.tgt, dx = g.x - I.x, dy = g.y - I.y, d = Math.hypot(dx, dy);
        if (d < .003) { I.x = g.x; I.y = g.y; if (!g.hold) I.tgt = null; }
        else { const s = Math.min(d, Math.max(.003, Math.min(d * 26 * H, CARRY * H))); I.x += dx / d * s; I.y += dy / d * s; this.busy++; }
        I.base.setNextKinematicTranslation({ x: I.x, y: I.y });
      }
      const T = TYPES[I.t]; if (T.pre) T.pre(I, this);
    }
    this.world.step(); this.t += H;
    let quiet = true;
    for (const b of this.balls) {
      if (!b.live) continue;
      const p = b.body.translation(), v = b.body.linvel(), sp = Math.hypot(v.x, v.y);
      const j = Math.hypot(v.x - b.vx, v.y - b.vy - G * H);      // what the step added beyond gravity: support or a knock
      b.cool -= H;
      if (j > .45 && b.cool <= 0 && b.out == null && !b.ride) { this.emit('hit', { v: j, kind: b.kind }); b.cool = .06; }
      if (j > 8 * H && sp > .3) { b.roll += sp * H; if (b.roll > .25) { b.roll = 0; this.emit('roll', { v: sp }); } }
      b.x = p.x; b.y = p.y; b.vx = v.x; b.vy = v.y; b.rot = b.body.rotation();
      if (b.ride && !this.by[b.ride]) { b.ride = null; b.body.setBodyType(this.R.RigidBodyType.Dynamic, true); b.col.setSensor(false); }
      if (b.out != null) { b.out += H; b.op = Math.max(0, Math.min(1, 1 - b.out / .45)); if (b.out > .45) this.kill(b); continue; }
      if (b.home) continue;
      if (sp > .15) quiet = false;
      if (!b.lost && p.y > this.bounds.y1 - RB - .04 && sp < .3) { b.lost = true; this.fell = true; this.emit('fell'); }
      b.idle = sp < .12 ? b.idle + H : 0;                        // a ball that has stopped is cleared away after a while
      if (b.idle > (b.lost ? 1.2 : 6)) b.out = 0;
    }
    for (const I of this.list) {
      const T = TYPES[I.t]; if (T.post) T.post(I, this);
    }
    if (this.status === 'running') {
      this.still = quiet && !this.busy ? this.still + H : 0;
      if (this.still > 1.5) this.setStatus(this.won ? 'done' : this.fell ? 'lost' : 'stuck');
    }
  }
}

export const placedFrom = (pos) => Object.entries(pos).map(([id, p]) => ({ id, t: PIECES[id], x: p[0], y: p[1], flip: !!p[2] }));
