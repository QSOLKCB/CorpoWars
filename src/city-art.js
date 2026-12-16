// SPDX-License-Identifier: Apache-2.0
// All signs, traffic and pedestrians share the existing WebGL mesh batches.
const coats = ['#ecae83','#8998b7','#b08dcc','#80adaf','#b4ae80'];
const lights = ['#59ecd6','#ff9259','#d197ff','#ffc65e','#99e7ff','#ff91bb'];
const glyphs = [
  [4,4,31,4,4], [4,14,31,14,4], [17,17,21,21,10],
  [14,17,4,17,14], [21,14,31,14,21], [31,16,23,17,31],
];

export function signage(city, ground, b, district, color) {
  const x = b.x, y = b.y + b.d, z = b.height;
  const neon = lights[(district + b.sign) % lights.length];
  if (b.w >= 3) {
    city.box(x+.07,y+.01,b.w-.14,.04,.055,neon,z-.09);
    city.box(x+.4,y+.08,1.4,.6,.08,'#1c2433',1.32);
    city.box(x+.4,y+.68,1.4,.04,.06,neon,1.32);
    ground.floor(x+.3,y+.08,1.6,.85,color(neon,1,.13),.043);
    ground.floor(x+.56,y+.1,1.1,.42,color(neon,1,.14),.044);
    if (b.sign % 2) return;
    const left = x+b.w-1.32, base = z+.18;
    city.box(left-.09,y-.18,1.17,.12,1.16,'#16202f',base);
    const mark = glyphs[(b.sign+district) % glyphs.length];
    for (let row=0;row<5;row++) for (let c=0;c<5;c++) {
      if (mark[row] & (16>>c)) city.box(left+c*.2,y-.055,.185,.035,.185,neon,base+.09+(4-row)*.2);
    }
  } else if (z > 2.5) {
    city.box(x+b.w-.19,y+.035,.125,.12,z-1.1,neon,1);
  }
}

export function pedestrians(mesh,overlay,game,alpha,color) {
  const s = game.street;
  for (const [i,p] of s.people.entries()) {
    const x = p.x + ((p.prevX ?? p.x)-p.x)*(1-alpha);
    const y = p.y + ((p.prevY ?? p.y)-p.y)*(1-alpha);
    const step = Math.sin(p.t*7+i)*.082;
    const coat = p.linked ? '#54fbd2' : coats[i%coats.length];
    mesh.floor(x-.17,y-.14,.42,.34,color('#061122',1,.5),.054);
    mesh.box(x-.13,y-.06+step,.1,.13,.32,'#293144');
    mesh.box(x+.02,y-.06-step,.1,.13,.32,'#293144');
    mesh.box(x-.16,y-.1,.32,.2,.39,coat,.27);
    mesh.box(x-.105,y-.09,.21,.18,.2,i%2?'#d0a480':'#af8163',.66);
    mesh.box(x-.12,y-.105,.24,.21,.09,'#282a3b',.8);
    if (p.linked) mesh.ring(x,y,.28,.044,color(coat),.055);
    if (p.signal && !p.linked) overlay.line([x-.25,y,1],[x-.25+.5*p.signal,y,1],.08,color('#60ffd8'));
    if (p.panic) mesh.box(x-.03,y,.06,.06,.2,'#ffbd73',1);
  }
  for (const a of game.agents) {
    if (a.hp <= 0) continue;
    if (a.modeChip === 'link') {
      mesh.ring(a.x,a.y,s.radius,.036,color('#7fffe0',1,.48),.063);
      overlay.ring(a.x,a.y,.44,.065,color('#77ffdc'),1.08);
    } else if (a.modeChip === 'surge' || a.fatigue) {
      overlay.ring(a.x,a.y,.44,.065,color(a.fatigue?'#fa8055':'#c7a1ff'),1.08);
    }
  }
}

export function nightTraffic(mesh,time,color) {
  for (let i=0;i<10;i++) {
    const vertical = i%2, sign = i%4<2?1:-1;
    const lane = ((i>>1)%4)*9 + (sign>0?2.05:.85);
    const along = (time*(1.8+i%3*.45)*sign + i*5.1 + 36000)%36;
    const x = vertical?lane:along, y = vertical?along:lane;
    const part = (a,b,w,d,h,col,z) => {
      const u=a*sign-w/2, v=b-d/2;
      mesh.box(x+(vertical?v:u),y+(vertical?u:v),vertical?d:w,vertical?w:d,h,col,z);
    };
    part(0,0,1.5,.73,.15,'#141929',.06);
    part(0,0,1.58,.75,.24,i%3===0?'#edb458':'#718496',.19);
    part(-.08,0,.91,.68,.24,'#122638',.43);
    part(-.12,0,.73,.68,.05,i%3===0?'#f2bd60':'#90aaba',.67);
    if (i%3===0) part(-.1,0,.14,.34,.1,'#fff4aa',.72);
    for (const side of [-.24,.24]) {
      part(.79,side,.05,.2,.1,'#fff5ac',.3);
      part(-.79,side,.05,.2,.1,'#ff563e',.3);
    }
    const beam = sign*1.45;
    mesh.line([x+(vertical?0:beam*.53),y+(vertical?beam*.53:0),.049],
      [x+(vertical?0:beam*1.5),y+(vertical?beam*1.5:0),.049],.76,color('#ffeea4',1,.16));
  }
}
