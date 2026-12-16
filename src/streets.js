// SPDX-License-Identifier: Apache-2.0
import { applyNetwork, CELL_SIZE } from './network.js';

// Walk the pavements of the nine interior blocks. All six layouts reserve
// these strips. Parameterising the perimeter keeps corners on open ground.
const SIDE = 6.2, LOOP = SIDE * 4;
function position(p, t) {
  const x = p.left, y = p.top;
  if (t < SIDE) return { x: x + t, y };
  if (t < SIDE*2) return { x: x + SIDE, y: y + t - SIDE };
  if (t < SIDE*3) return { x: x + SIDE*3 - t, y: y + SIDE };
  return { x, y: y + LOOP - t };
}
const wrap = t => (t + LOOP) % LOOP;
const squared = (a,b) => (a.x-b.x)**2 + (a.y-b.y)**2;

export function populate(game, campaign, rng) {
  game.world.district = game.missionIndex;
  const people = [];
  for (let block = 0; block < 9; block++) {
    for (let side = 0; side < 4; side++) {
      const p = {
        left: 3.4 + 9 * (block % 3), top: 3.4 + 9 * Math.floor(block/3),
        t: SIDE * (side + .25 + .5 * rng()), direction: rng() < .5 ? 1 : -1,
        speed: .58 + rng() * .48, panic: 0, signal: 0, linked: false,
      };
      Object.assign(p, position(p,p.t));
      people.push(p);
    }
  }
  game.street = { people, contacts: 0, defectors: [], radius: 4.5, recharge: 1 };
  for (const a of game.agents) Object.assign(a, { modeChip: 'idle', charge: 1, fatigue: 0 });
  applyNetwork(game, campaign);
  return game;
}

export function setChip(game, mode) {
  if (!game.street || game.phase !== 'active' || !['link','surge'].includes(mode)) return false;
  const selected = game.agents.filter(a => a.hp > 0 && game.selected.has(a.id));
  if (!selected.length) return false;
  const eligible = a => mode !== 'surge' || (!a.fatigue && a.charge >= .2);
  const off = selected.some(a => a.modeChip === mode) &&
    selected.every(a => a.modeChip === mode || !eligible(a));
  let changed = false;
  for (const a of selected) {
    if (off ? a.modeChip !== mode : !eligible(a)) continue;
    a.modeChip = off ? 'idle' : mode;
    changed = true;
  }
  return changed;
}

export function agentTempo(a) {
  return a.modeChip === 'surge' ? 1.5 : a.fatigue > 0 ? .7 : 1;
}

export function spotted(street, guard, world, sight) {
  return street.contacts > 0 && street.people.some(p =>
    p.linked && squared(p, guard) <= 49 && sight(world, p, guard));
}

function walk(p, shots, dt) {
  p.prevX = p.x;
  p.prevY = p.y;
  p.panic = Math.max(0, p.panic - dt);
  for (const shot of shots) {
    const end = { x: shot.tx, y: shot.ty };
    const near = squared(p,shot) < squared(p,end) ? shot : end;
    if (squared(p,near) > 16) continue;
    const ahead = position(p,wrap(p.t + .5)), behind = position(p,wrap(p.t - .5));
    p.direction = squared(ahead,near) > squared(behind,near) ? 1 : -1;
    p.panic = 2.5;
    break;
  }
  p.t = wrap(p.t + dt * p.direction * (p.panic ? 2.4 : p.speed));
  Object.assign(p,position(p,p.t));
}

// A signal is local, needs uninterrupted sight and cannot be accelerated by
// stacking four agents. Spotters stay on their beat after the squad moves on.
export function updateStreet(game, dt, sight, message) {
  const s = game.street, radios = [];
  for (const a of game.agents) {
    if (a.hp <= 0) continue;
    if (a.modeChip === 'surge') {
      a.charge = Math.max(0, a.charge - dt/6);
      if (a.charge < 1e-9) {
        a.modeChip = 'idle';
        a.fatigue = 4;
        message(game, a.name + ' overheated. Reduced tempo for four seconds.', 'danger');
      }
    } else if (a.fatigue > 0) a.fatigue = Math.max(0, a.fatigue - dt);
    else a.charge = Math.min(1, a.charge + dt * s.recharge / 12);
    if (a.modeChip === 'link' && game.manualAim?.id !== a.id) radios.push(a);
  }
  const receiving = p => radios.some(a => squared(p,a) <= s.radius**2 && sight(game.world,a,p));
  const shots = game.effects.filter(e => e.type === 'shot');
  for (const p of s.people) {
    walk(p,shots,dt);
    if (p.linked) continue;
    p.signal = receiving(p) ? p.signal + dt : 0;
    if (p.signal < 1) continue;
    p.linked = true;
    s.contacts++;
    message(game, s.contacts === CELL_SIZE ? 'Cell online. Link stunned guards to recruit up to two.' :
      'Street contact online. Local patrols visible on radar.', 'objective');
  }
  if (s.contacts < CELL_SIZE) return;
  if (s.defectors.length >= 2) {
    for (const e of game.guards) e.signal = 0;
    return;
  }
  for (const e of game.guards) {
    e.signal = e.hp > 0 && e.stun > 0 && receiving(e) ? (e.signal || 0) + dt : 0;
    if (e.signal < 1.5) continue;
    game.guards = game.guards.filter(other => other !== e);
    s.defectors.push({ ...e, team: 'ally', name: 'Defector', stun: 0, fear: 0, path: [], think: 0, cooldown: .5 });
    for (const a of game.agents) if (a.target === e.id) { a.target = null; a.path = []; }
    message(game,'Security defector joined your escort.', 'objective');
    if (s.defectors.length >= 2) break;
  }
}
