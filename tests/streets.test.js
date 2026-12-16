// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { objectiveKeys } from '../src/objectives.js';
import { createCampaign, equip, research, RESEARCH, settleMission, decodeCampaign, buyPatch, reservePatches } from '../src/campaign.js';
import { toggleRoute, settleCell } from '../src/network.js';
import { setChip, agentTempo } from '../src/streets.js';
import {
  createOperation, startGame, tick, walkable, selectAgents, visibleGuard, pulse,
  orderMove, orderEscort, medkit, manualFire, distance, lineOfSight, orderAttack,
} from '../src/simulation.js';

function advance(game, ticks) {
  for (let i=0;i<ticks;i++) tick(game);
}
function field() {
  const game = createOperation();
  startGame(game);
  return game;
}

test('six seeded street populations stay walkable, deterministic and frozen on pause',()=>{
  for (let index=0;index<6;index++) {
    const a=createOperation(undefined,index), b=createOperation(undefined,index);
    assert.equal(a.street.people.length,36);
    for (const g of [a,b]) {
      startGame(g);
      g.guards=[];
      for (let i=0;i<1400;i++) {
        tick(g);
        for(const p of g.street.people) assert.ok(walkable(g.world,p.x,p.y));
      }
    }
    assert.deepEqual(a.street,b.street);
    a.paused=true;
    const before=JSON.stringify(a);
    advance(a,90);
    assert.equal(JSON.stringify(a),before);
  }
});

test('residents scatter locally, without becoming combat targets',()=>{
  const g=field(), p=g.street.people[0], far=g.street.people.at(-1);
  const point={x:p.x,y:p.y};
  g.effects.push({type:'shot',...point,tx:p.x+.1,ty:p.y,life:.13});
  tick(g);
  assert.ok(p.panic>0 && distance(point,p)>.07);
  assert.equal(far.panic,0);
  assert.equal(g.kills,0);
  advance(g,90);
  assert.equal(p.panic,0);
});

test('link channels require sight, live operators and contiguous time, even with four radios',()=>{
  const g=field();
  g.guards=[];
  assert.ok(setChip(g,'link'));
  advance(g,28);
  assert.equal(g.street.contacts,0);
  const p=g.street.people.find(p=>p.signal>.8);
  assert.ok(p);
  for (const a of g.agents) a.x=30;
  tick(g);
  assert.equal(p.signal,0);
  for (const a of g.agents) a.x=6;
  advance(g,35);
  assert.ok(p.linked);
  assert.equal(g.street.contacts,g.street.people.filter(p=>p.linked).length);
  const guard={x:p.x+.2,y:p.y,hp:1};
  for(const a of g.agents) a.x=30;
  assert.equal(visibleGuard(g,guard),true);
  guard.x=18;
  assert.equal(visibleGuard(g,guard),false);
  Object.assign(p,{x:3.5,y:5.5});
  guard.x=7.5;guard.y=5.5;
  assert.equal(lineOfSight(g.world,p,guard),false);
  assert.equal(visibleGuard(g,guard),false);
});

test('Link suppresses automatic attacks only for its operators, switching back restores them',()=>{
  const g=field(), e=g.guards[0];
  Object.assign(e,{x:9.5,y:29.5,stun:5});
  g.guards=[e];
  selectAgents(g,[0]);
  setChip(g,'link');
  tick(g);
  assert.equal(g.agents[0].ammo,12);
  assert.equal(g.agents[1].ammo,11);
  setChip(g,'link');
  tick(g);
  assert.equal(g.agents[0].ammo,11);
});

test('a cell plus EMP can recruit two escorts, never pay for kills or require escort extraction',()=>{
  const g=field();
  g.guards=g.guards.slice(0,3);
  for(const [i,e] of g.guards.entries()) Object.assign(e,{x:8.5+i*.3,y:29.5});
  const first=g.guards[0];
  g.holdFire=true;
  assert.ok(setChip(g,'link'));
  assert.ok(pulse(g));
  advance(g,50);
  assert.equal(g.street.defectors.length,0);
  g.street.contacts=3;
  advance(g,47);
  assert.equal(g.street.defectors.length,2);
  assert.equal(g.kills,0);
  assert.equal(g.guards.length,1);
  assert.equal(orderAttack(g,first.id),false);
  assert.equal(g.street.defectors[0].team,'ally');
  const ally=g.street.defectors[0], hp=ally.hp;
  assert.ok(manualFire(g,3,ally.x,ally.y));
  assert.equal(ally.hp,hp);
  const enemy=g.guards[0], oldHP=enemy.hp;
  g.holdFire=false;
  advance(g,20);
  assert.ok(enemy.hp<oldHP);
  g.guards=[];
  for (const a of g.street.defectors) a.x=25;
  g.relay.done=g.vault.done=true;
  advance(g,65);
  assert.equal(g.phase,'won');
});

test('surge is per agent, moves faster, can be cut early and overheats without stacking',()=>{
  const g=field(), a=g.agents[0];
  g.guards=[];
  selectAgents(g,[0]);
  assert.ok(setChip(g,'surge'));
  assert.ok(orderMove(g,15.5,29.5));
  advance(g,30);
  assert.ok(Math.abs(a.x-8.4)<1e-7);
  assert.equal(g.agents[1].charge,1);
  assert.ok(setChip(g,'surge'));
  advance(g,61);
  assert.equal(a.charge,1);
  setChip(g,'surge');
  advance(g,181);
  assert.equal(a.modeChip,'idle');
  assert.equal(agentTempo(a),.7);
  assert.equal(setChip(g,'surge'),false);
  advance(g,200);
  assert.equal(agentTempo(a),1);
  assert.ok(setChip(g,'surge'));
  selectAgents(g,[0,1]);
  g.agents[1].charge=.1;
  assert.ok(setChip(g,'surge'));
  assert.equal(a.modeChip,'idle');
});

test('district upgrades require victory, can be earned on replay and persist without a second payout',()=>{
  const c=createCampaign(), g=field();
  g.street.contacts=3;
  assert.equal(toggleRoute(c,0),false);
  assert.equal(settleCell(c,g),false);
  g.phase='lost';
  assert.equal(settleCell(c,g),false);
  g.phase='won';
  settleMission(c,0,g.phase);
  g.street.contacts=2;
  assert.equal(settleCell(c,g),false);
  const cash=c.cash;
  assert.ok(toggleRoute(c,0));
  assert.equal(createOperation(c).medkits,3);
  assert.equal(settleMission(c,0,g.phase),0);
  g.street.contacts=3;
  assert.equal(settleCell(c,g),true);
  assert.equal(settleCell(c,g),false);
  assert.equal(c.cash,cash);
  assert.deepEqual(decodeCampaign(JSON.stringify(c)),c);
  assert.ok(buyPatch(c));
  const next=createOperation(c);
  assert.equal(next.medkits,5);
  startGame(next);
  for(let i=0;i<4;i++){
    next.agents[0].hp=1;
    assert.ok(medkit(next));
    assert.equal(next.reserveMedkits,reservePatches(c));
  }
});

test('only two routes apply and each bonus uses the district tier once per deployment',()=>{
  const c=createCampaign();
  for(let i=0;i<6;i++) settleMission(c,i,'won');
  c.network.cells=[0,1,2,3,4,5];
  assert.ok(toggleRoute(c,1) && toggleRoute(c,2));
  assert.equal(toggleRoute(c,3),false);
  for(let j=0;j<2;j++){
    const g=createOperation(c);
    assert.equal(g.pulses,4);
    assert.equal(g.hackSpeed,1.2);
    assert.equal(g.medkits,2);
  }
  for(const id of [1,2,3,4]) assert.ok(toggleRoute(c,id));
  const g=createOperation(c);
  assert.equal(g.street.radius,6.5);
  assert.equal(g.street.recharge,1.5);
  toggleRoute(c,4);toggleRoute(c,5);
  assert.equal(createOperation(c).agents[0].hp,140);
});

test('legacy saves migrate and malformed, duplicate, locked or excessive routes are rejected',()=>{
  const c=createCampaign();
  for(let i=0;i<3;i++) settleMission(c,i,'won');
  const old={...c};
  delete old.network;
  assert.deepEqual(decodeCampaign(JSON.stringify(old)),c);
  for(const network of [null, [], {}, {cells:[3],routes:[]}, {cells:[1,1],routes:[]},
    ...[[1,1],[0,1,2],[4],['1'],[null],{}].map(routes=>({cells:[],routes}))]){
    assert.equal(decodeCampaign(JSON.stringify({...c,network})),null);
  }
});

test('play the six contracts from a new campaign, with one Link agent and persisted district support',()=>{
  let c=createCampaign();
  for (let id=0;id<4;id++) {
    assert.ok(equip(c,id,'aug'));
    c.modes[id]=2;
  }
  for (let i=0;i<6;i++) {
    for (const node of RESEARCH) research(c,node.id);
    const g=createOperation(c);
    assert.equal(g.missionIndex,i);
    startGame(g);
    selectAgents(g,[2]);
    assert.ok(setChip(g,'link'));
    selectAgents(g,[0,1,2,3]);
    for (const key of objectiveKeys(g)) {
      if (key==='exit' && g.courier?.active) assert.ok(orderEscort(g));
      else assert.ok(orderMove(g,g[key].x,g[key].y));
      for (let j=0;j<6000 && g.phase==='active' && (key==='exit'||!g[key].done);j++) {
        tick(g);
        g.events=[];
      }
    }
    assert.equal(g.phase,'won',g.mission.district);
    assert.ok(g.agents.every(a=>a.hp>0));
    assert.ok(settleMission(c,i,g.phase));
    assert.ok(settleCell(c,g));
    if (i<2) assert.ok(toggleRoute(c,i));
    c=decodeCampaign(JSON.stringify(c));
    assert.ok(c);
  }
  assert.deepEqual(c.network,{routes:[0,1],cells:[0,1,2,3,4,5]});
});
