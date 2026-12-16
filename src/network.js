// SPDX-License-Identifier: Apache-2.0
// District order follows the campaign. A cell is a permanent improvement to
// one district's service. Only two services can be routed to the squad.
export const CELL_SIZE = 3;
export const SERVICES = [
  ['Street clinic', '+1 issued patch', '+2 issued patches'],
  ['Coil works', '+1 EMP', '+2 EMPs'],
  ['Ghost key', '+10% hack speed', '+20% hack speed'],
  ['Pirate radio', '+1 link radius', '+2 link radius'],
  ['Cryo loop', '25% faster surge recharge', '50% faster surge recharge'],
  ['Shadow fund', '+10 agent HP', '+20 agent HP'],
];

export function restoreNetwork(c, saved) {
  if (saved === undefined) return true;
  if (!saved || Array.isArray(saved)) return false;
  for (const key of ['cells','routes']) {
    const ids = saved[key];
    if (!Array.isArray(ids) || new Set(ids).size !== ids.length ||
        ids.some(id => !c.completed.includes(id)) || (key === 'routes' && ids.length > 2)) return false;
    c.network[key] = [...ids];
  }
  return true;
}

export function toggleRoute(c, id) {
  if (!c.completed.includes(id)) return false;
  const routes = c.network.routes, i = routes.indexOf(id);
  if (i >= 0) routes.splice(i, 1);
  else if (routes.length < 2) routes.push(id);
  else return false;
  return true;
}

export function settleCell(c, game) {
  const id = game.missionIndex;
  if (game.phase !== 'won' || !c.completed.includes(id) || c.network.cells.includes(id) ||
      !(game.street?.contacts >= CELL_SIZE)) return false;
  c.network.cells.push(id);
  return true;
}

export function applyNetwork(game, campaign) {
  const { routes, cells } = campaign.network;
  const level = id => routes.includes(id) ? (cells.includes(id) ? 2 : 1) : 0;
  game.medkits += level(0);
  game.pulses += level(1);
  game.hackSpeed *= 1 + level(2) * .1;
  game.street.radius += level(3);
  game.street.recharge += level(4) * .25;
  for (const a of game.agents) {
    a.hp += level(5) * 10;
    a.maxHp += level(5) * 10;
  }
}
