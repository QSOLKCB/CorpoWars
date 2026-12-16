// SPDX-License-Identifier: Apache-2.0
// Original geometry, rendered as coloured triangles with native WebGL2.
import { nightTraffic, pedestrians, signage } from './city-art.js';
import { clamp, random, visibleGuard } from './simulation.js';
import { objectiveKeys, currentObjectiveKey } from './objectives.js';


// Original faceted character models. Four finite geometry shapes and fifteen
// finite material variants are compiled lazily; poses use the existing scene buffer.
const TAU=Math.PI*2;
const MATERIAL={boots:'#243139',limbs:'#3b4a51',metal:'#364950',skin:'#c5b9a3'};
const accents=['#f0cc7d','#9fd5be','#92cbd7','#d9b492'];
const rgb=hex=>{const n=Number.parseInt(hex.slice(1),16);return [(n>>16&255)/255,(n>>8&255)/255,(n&255)/255,1];};
const tint=(hex,light=1,alpha=1)=>{
  if(typeof hex==='number')return [0,0,0,alpha,hex,light];
  const c=rgb(hex);return [c[0]*light,c[1]*light,c[2]*light,alpha,-1,1];
};
class Model {
  values=[];slots=[];lights=[];groups=[];
  vertex(p,c,group=0){this.values.push(p[0],p[1],p[2],c[0],c[1],c[2],c[3]);this.slots.push(c[4]);this.lights.push(c[5]);this.groups.push(group);}
  tri(a,b,c,color,group=0){this.vertex(a,color,group);this.vertex(b,color,group);this.vertex(c,color,group);}
  quad(a,b,c,d,color,group=0){this.tri(a,b,c,color,group);this.tri(a,c,d,color,group);}
  cap(points,color,group=0){for(let i=1;i<points.length-1;i++)this.tri(points[0],points[i],points[i+1],color,group);}
  // Fixed isometric projection sees the +X/+Y sides and top. The back and
  // underside never add a visible face, so they consume no streamed vertices.
  frustum(lower,upper,hex,group=0,edges=[2,3,4,5],cap=true){
    const lights=[.71,.91,.83,.67];
    for(let j=0;j<edges.length;j++){
      const i=edges[j],next=(i+1)%lower.length;
      this.quad(lower[i],lower[next],upper[next],upper[i],tint(hex,lights[j]),group);
    }
    if(cap)this.cap(upper,tint(hex,1.08),group);
  }
}
function bevelRing(cx,cy,z,w,d,b){
  return [[cx-w+b,cy-d,z],[cx+w-b,cy-d,z],[cx+w,cy-d+b,z],[cx+w,cy+d-b,z],
    [cx+w-b,cy+d,z],[cx-w+b,cy+d,z],[cx-w,cy+d-b,z],[cx-w,cy-d+b,z]];
}
function ellipseRing(z,rx,ry){return Array.from({length:8},(_,i)=>{const a=(-3+i)*Math.PI/4;return [Math.cos(a)*rx,Math.sin(a)*ry,z];});}
function bootRing(x,z,w,front,back){return [[x-w,-back,z],[x+w,-back,z],[x+w,front-.035,z],[x+w-.025,front,z],[x-w+.025,front,z],[x-w,front-.035,z]];}
function box(m,x,y,z,w,d,h,hex,group=0){
  const a=[x,y,z+h],b=[x+w,y,z+h],c=[x+w,y+d,z+h],e=[x,y+d,z+h];
  m.quad(a,b,c,e,tint(hex,1.08),group);
  m.quad([x,y+d,z],[x+w,y+d,z],c,e,tint(hex,.71),group);
  m.quad([x+w,y,z],[x+w,y+d,z],c,b,tint(hex,.9),group);
}
function makeModel(kind){
  const body=0,accent=1,helmet=2,bulky=kind==='bulwark';
  const m=new Model(),courier=kind==='courier';
  // A twelve-triangle alpha-falloff contact shadow replaces the old 192-vertex
  // almost-filled ring. The saved work funds the curved body and limb detail.
  for(let i=0;i<12;i++){
    const a=i/12*TAU,b=(i+1)/12*TAU;
    m.vertex([0,0,.025],tint('#050d0e',1,.55));
    m.vertex([Math.cos(a)*.34,Math.sin(a)*.24,.025],tint('#050d0e',1,0));
    m.vertex([Math.cos(b)*.34,Math.sin(b)*.24,.025],tint('#050d0e',1,0));
  }
  // Bevelled toe profiles, tapered shins, and separate hip/shoulder pose groups.
  for(let side=0;side<2;side++){
    const x=side?.105:-.105,group=side+1;
    m.frustum(bootRing(x,.035,.065,.145,.055),bootRing(x,.34,.052,.055,.055),MATERIAL.boots,group,[1,2,3]);
  }
  const shoulder=bulky?.255:.218;
  m.frustum(bevelRing(0,0,.32,.155,.11,.04),bevelRing(0,0,.70,shoulder,.155,.065),body);
  for(let side=0;side<2;side++){
    const sign=side?1:-1,x=sign*(shoulder+.035),group=side+3;
    // Sloped shoulder to a forward hand: the elbow outline is read as a
    // separate, articulated limb rather than a rectangular torso extension.
    const lower=[[x-.047,.085,.445],[x+.047,.085,.445],[x+.047,.175,.445],[x-.047,.175,.445]];
    const upper=[[x-.064,-.06,.665],[x+.064,-.06,.665],[x+.064,.065,.665],[x-.064,.065,.665]];
    m.frustum(lower,upper,body,group,[1,2]);
  }
  const low=ellipseRing(.715,.116,.102),rim=ellipseRing(.955,.14,.125),crown=ellipseRing(1.035,.091,.081);
  m.frustum(low,rim,courier?MATERIAL.skin:helmet,0,[2,3,4,5],false);
  m.frustum(rim,crown,courier?'#4c4a43':helmet);
  if(!courier){
    const face=[[-.112,.069],[-.043,.125],[.043,.125],[.112,.069]];
    for(let i=0;i<3;i++)m.quad([face[i][0],face[i][1]+.003,.892],[face[i+1][0],face[i+1][1]+.003,.892],
      [face[i+1][0],face[i+1][1]+.003,.95],[face[i][0],face[i][1]+.003,.95],tint(accent,[.74,1.15,.96][i]));
  }
  m.quad([-.12,.145,.385],[.12,.145,.385],[.12,.15,.42],[-.12,.15,.42],tint(accent,.86));
  if(!courier){
    box(m,.18,.095,.505,.075,.34,.09,MATERIAL.metal,4);
    m.quad([.194,.435,.524],[.24,.435,.524],[.234,.565,.55],[.2,.565,.55],tint('#84948f'),4);
  }
  if(kind==='bulwark'){
    // Curved octagonal shield: recessed outer rim and a raised central spine.
    const edge=[[-.23,.24,.29],[.23,.24,.29],[.31,.205,.40],[.31,.205,.75],[.22,.24,.87],[-.22,.24,.87],[-.31,.205,.75],[-.31,.205,.40]];
    for(let i=0;i<edge.length;i++)m.tri([0,.305,.59],edge[i],edge[(i+1)%edge.length],tint('#53616b',[.75,.9,.86,.98,1.12,.93,.7,.72][i]));
    m.quad([-.16,.286,.66],[.16,.286,.66],[.14,.291,.705],[-.14,.291,.705],tint(accent));
    m.quad([-.21,.24,.87],[.22,.24,.87],[.21,.26,.845],[-.20,.26,.845],tint('#a7b1a7'));
    m.quad([-.29,-.04,.7],[-.16,-.04,.7],[-.16,.11,.735],[-.29,.11,.71],tint(body,1.1));
    m.quad([.16,-.04,.7],[.29,-.04,.7],[.29,.11,.71],[.16,.11,.735],tint(body,1.1));
  }else if(kind==='marksman'){
    m.quad([.198,.54,.53],[.233,.54,.53],[.228,.85,.55],[.203,.85,.55],tint('#72828b'),4);
    m.quad([.233,.54,.53],[.228,.85,.55],[.228,.85,.575],[.233,.54,.57],tint('#3d4953'),4);
    m.quad([.184,.245,.605],[.244,.245,.605],[.244,.37,.605],[.184,.37,.605],tint('#8a93a5'),4);
    m.quad([.184,.37,.605],[.244,.37,.605],[.235,.38,.66],[.193,.38,.66],tint(accent),4);
  }else if(courier){
    // Chamfered hard case and a narrow shoulder strap. No weapon on the witness.
    const front=[[.255,.18,.29],[.40,.18,.29],[.43,.18,.32],[.43,.18,.48],[.40,.18,.51],[.255,.18,.51]];
    m.cap(front,tint('#c8b68a'),4);
    m.quad([.255,.08,.51],[.40,.08,.51],[.40,.18,.51],[.255,.18,.51],tint('#e2d0a6'),4);
    m.quad([.43,.08,.32],[.43,.18,.32],[.43,.18,.48],[.43,.08,.48],tint('#8c8066'),4);
    m.quad([-.11,.16,.65],[-.073,.168,.65],[.112,.155,.39],[.073,.16,.39],tint('#4c7277'));
  }
  const runs=[];let start=0,group=m.groups[0];
  for(let i=1;i<=m.groups.length;i++)if(i===m.groups.length||m.groups[i]!==group){
    runs.push(start*7,i*7,group);start=i;group=m.groups[i];
  }
  return {data:new Float32Array(m.values),slots:new Int8Array(m.slots),lights:new Float64Array(m.lights),runs:new Int32Array(runs)};
}
// No pose or historical-frame cache: these arrays have exactly 4 and 15 slots.
const actorShapes=new Array(4),actorMaterials=new Array(15);
const actorKinds=['guard','bulwark','marksman','courier'];
const actorCounts=[288,336,312,276];
function actorKey(unit,asCourier=false){
  if(asCourier||unit.team==='courier')return 13+Number(Boolean(unit.active));
  if(unit.team==='agent')return Number.isInteger(unit.id)&&unit.id>=0&&unit.id<4?unit.id:0;
  const role=unit.enemyType==='bulwark'?1:unit.enemyType==='marksman'?2:0;
  return 4+role*3+(unit.fear>0?1:unit.stun>0?2:0);
}
function actorShapeIndex(key){return key<4?0:key<13?Math.floor((key-4)/3):3;}
function actorTemplate(unit,asCourier=false){
  const key=actorKey(unit,asCourier);let template=actorMaterials[key];
  if(template)return template;
  const shapeIndex=actorShapeIndex(key);
  const shape=actorShapes[shapeIndex]??(actorShapes[shapeIndex]=makeModel(actorKinds[shapeIndex]));
  let body,accent,helmet;
  if(key<4){body='#c6c4aa';accent=accents[key];helmet='#899b96';}
  else if(key>=13){body=key===14?'#8ad9dc':'#c0aa76';accent=key===14?'#8ad9dc':'#d0b67c';helmet='#b8c8bd';}
  else{
    const role=Math.floor((key-4)/3),state=(key-4)%3;
    body=state===1?'#bd91cf':state===2?'#99c5bd':role===1?'#a47862':role===2?'#8d75a0':'#a25e52';
    accent=role===2?'#c9a5e4':role===1?'#e3b17d':'#ee987c';helmet='#5b6d72';
  }
  const colors=[rgb(body),rgb(accent),rgb(helmet)],data=new Float32Array(shape.data);
  for(let vertex=0;vertex<shape.slots.length;vertex++){
    const slot=shape.slots[vertex];if(slot<0)continue;
    const c=colors[slot],light=shape.lights[vertex],at=vertex*7+3;
    data[at]=c[0]*light;data[at+1]=c[1]*light;data[at+2]=c[2]*light;
  }
  template={data,runs:shape.runs};actorMaterials[key]=template;return template;
}
export function actorVertexCount(unit){return actorCounts[actorShapeIndex(actorKey(unit))];}
// Upper bound for all typed geometry/material cache slots, including metadata.
export const ACTOR_TEMPLATE_BYTES=191424;
export function actorCacheStats(){
  let bytes=0,shapes=0,variants=0;
  for(const s of actorShapes)if(s){shapes++;bytes+=s.data.byteLength+s.slots.byteLength+s.lights.byteLength+s.runs.byteLength;}
  for(const s of actorMaterials)if(s){variants++;bytes+=s.data.byteLength;}
  return {shapes,variants,retainedBytes:bytes,maximumShapes:4,maximumVariants:15,maximumTypedBytes:ACTOR_TEMPLATE_BYTES};
}
export function writeActor(mesh,unit,x,y,time,alpha=1,asCourier=false){
  const template=actorTemplate(unit,asCourier),source=template.data;
  const courier=asCourier||unit.team==='courier',moving=courier?unit.active&&unit.path?.length:unit.path.length;
  mesh.reserve(source.length);const out=mesh.data,at=mesh.length;out.set(source,at);
  if(!moving){
    // Idle actors need only a native typed copy and two translated coordinates.
    for(let i=0;i<source.length;i+=7){out[at+i]=x+source[i];out[at+i+1]=y+source[i+1];}
  }else{
    const wave=Math.sin((time+(courier?0:alpha/30))*13+(courier?300:unit.id));
    const legSin=wave*.44,legCos=Math.sqrt(1-legSin*legSin),armSin=-wave*.15,armCos=Math.sqrt(1-armSin*armSin),legLift=Math.abs(legSin)*.022;
    const runs=template.runs;
    for(let run=0;run<runs.length;run+=3){
      const begin=runs[run],end=runs[run+1],group=runs[run+2];
      if(!group){
        for(let i=begin;i<end;i+=7){out[at+i]=x+source[i];out[at+i+1]=y+source[i+1];}
      }else{
        const leg=group<3,sin=(group===1||group===3?1:-1)*(leg?legSin:armSin),cos=leg?legCos:armCos,pivot=leg?.34:.665,cy=leg?0:.01,lift=leg?legLift:0;
        for(let i=begin;i<end;i+=7){
          const dy=source[i+1]-cy,dz=source[i+2]-pivot;
          out[at+i]=x+source[i];out[at+i+1]=y+cy+dy*cos-dz*sin;out[at+i+2]=pivot+dy*sin+dz*cos+lift;
        }
      }
    }
  }
  mesh.length=at+source.length;
}

const VERTEX = `#version 300 es
in vec3 a_position;
in vec4 a_color;
uniform vec2 u_resolution;
uniform vec2 u_camera;
uniform float u_zoom;
uniform vec2 u_rotation;
out vec4 v_color;
void main() {
  vec3 p = a_position;
  vec2 camera = u_camera;
  if (u_rotation.x != 0.0 || u_rotation.y != 0.0) {
    float c = 1.0 + u_rotation.x, s = u_rotation.y;
    p.xy = vec2(c*p.x-s*p.y, s*p.x+c*p.y);
    camera = vec2(c*u_camera.x-s*u_camera.y, s*u_camera.x+c*u_camera.y);
  }
  vec2 iso = vec2((p.x-p.y)*24.0, (p.x+p.y)*12.0-p.z*24.0);
  vec2 cam = vec2((camera.x-camera.y)*24.0, (camera.x+camera.y)*12.0);
  vec2 screen = (iso-cam)*u_zoom + u_resolution*0.5;
  gl_Position = vec4(screen.x/u_resolution.x*2.0-1.0, 1.0-screen.y/u_resolution.y*2.0, -(p.x+p.y+p.z)*0.011, 1.0);
  v_color = a_color;
}`;
const FRAGMENT = `#version 300 es
precision mediump float;
in vec4 v_color;
uniform float u_outline;
out vec4 outColor;
void main() { outColor = u_outline > 0.0 ? vec4(0.98,0.81,0.43,0.86) : v_color; }`;

// New districts have their own original industrial palettes. Legacy worlds have
// no theme and take the exact original colour/geometry branch below.
const DISTRICT_STYLES = {
  0: {base:'#101828',road:'#182234',pavement:'#30425a',body:['#42526b','#33435e'],roof:'#637791',edge:'#9bcbd9',window:'#9bddd8',dark:'#1c2c44',accent:'#f8be74',plant:'#33565c'},
  1: {base:'#201927',road:'#2b2333',pavement:'#473544',body:['#614758','#524053'],roof:'#8c7070',edge:'#f8b599',window:'#ffba7a',dark:'#291f30',accent:'#fc8c69',plant:'#64505e'},
  2: {base:'#121627',road:'#212035',pavement:'#403e61',body:['#4d5070','#484163'],roof:'#77799b',edge:'#b4bbff',window:'#bca9f7',dark:'#221f38',accent:'#a3f1ff',plant:'#4b5662'},
  copperline: {base:'#231b18',road:'#332b26',pavement:'#514840',body:['#6c6253','#594e45'],roof:'#9b8970',edge:'#d1b98b',window:'#e7bd78',dark:'#322d2a',accent:'#d99155',plant:'#65704b'},
  coldstore: {base:'#121d28',road:'#223640',pavement:'#405965',body:['#607d8b','#465d70'],roof:'#8aa7b6',edge:'#bde5ec',window:'#a5e5ec',dark:'#273b50',accent:'#7dcadf',plant:'#4c7474'},
  exchange: {base:'#1e1828',road:'#30293b',pavement:'#4f455c',body:['#746780','#584f66'],roof:'#a194ad',edge:'#dbbce6',window:'#e4b4dd',dark:'#3a3045',accent:'#c69cdb',plant:'#5f6075'},
};

// Keep only the finite original palette; animated alpha/light values are not cached.
const palette = new Map();
function color(hex, light = 1, alpha = 1) {
  let c=palette.get(hex);
  if(!c) {
    const n=Number.parseInt(hex.replace('#',''),16);
    c=[((n>>16)&255)/255,((n>>8)&255)/255,(n&255)/255,1];palette.set(hex,c);
  }
  return light===1&&alpha===1?c:[c[0]*light,c[1]*light,c[2]*light,alpha];
}

// Exactly the angles used by the original 32-segment rings, evaluated once.
const ringCos=Array.from({length:33},(_,i)=>Math.cos(i*Math.PI/16));
const ringSin=Array.from({length:33},(_,i)=>Math.sin(i*Math.PI/16));
class Mesh {
  constructor() { this.data=new Float32Array(65536);this.length=0; }
  reset() {this.length=0;}
  view() {return this.data.subarray(0,this.length);}
  reserve(count) {
    if(this.length+count<=this.data.length)return;
    let capacity=this.data.length;while(capacity<this.length+count)capacity*=2;
    const next=new Float32Array(capacity);next.set(this.data.subarray(0,this.length));this.data=next;
  }
  vertex(x,y,z,r,g,b,a) {
    const v=this.data,i=this.length;
    v[i]=x;v[i+1]=y;v[i+2]=z;v[i+3]=r;v[i+4]=g;v[i+5]=b;v[i+6]=a;this.length=i+7;
  }
  tri(a,b,c,col) {
    this.reserve(21);
    this.vertex(a[0],a[1],a[2],...col);this.vertex(b[0],b[1],b[2],...col);this.vertex(c[0],c[1],c[2],...col);
  }
  quadValues(ax,ay,az,bx,by,bz,cx,cy,cz,dx,dy,dz,r,g,b,a) {
    this.reserve(42);
    this.vertex(ax,ay,az,r,g,b,a);this.vertex(bx,by,bz,r,g,b,a);this.vertex(cx,cy,cz,r,g,b,a);
    this.vertex(ax,ay,az,r,g,b,a);this.vertex(cx,cy,cz,r,g,b,a);this.vertex(dx,dy,dz,r,g,b,a);
  }
  quad(a,b,c,d,col) {this.quadValues(...a,...b,...c,...d,...col);}
  floor(x,y,w,d,col,z=.01) {this.quadValues(x,y,z,x+w,y,z,x+w,y+d,z,x,y+d,z,...col);}
  box(x,y,w,d,h,col,base=0) {
    const c=typeof col==='string'?color(col):col,r=c[0],g=c[1],b=c[2],a=c[3],top=base+h;
    if(this.backs) {
      this.backs.quadValues(x,y,base,x+w,y,base,x+w,y,top,x,y,top,r*.65,g*.65,b*.65,a);
      this.backs.quadValues(x,y,base,x,y+d,base,x,y+d,top,x,y,top,r*.82,g*.82,b*.82,a);
    }
    if(this.fullSides) {
      this.quadValues(x,y,base,x+w,y,base,x+w,y,top,x,y,top,r*.65,g*.65,b*.65,a);
      this.quadValues(x,y,base,x,y+d,base,x,y+d,top,x,y,top,r*.82,g*.82,b*.82,a);
    }
    this.quadValues(x,y,top,x+w,y,top,x+w,y+d,top,x,y+d,top,r*1.06,g*1.06,b*1.06,a);
    this.quadValues(x,y+d,base,x+w,y+d,base,x+w,y+d,top,x,y+d,top,r*.65,g*.65,b*.65,a);
    this.quadValues(x+w,y,base,x+w,y+d,base,x+w,y+d,top,x+w,y,top,r*.82,g*.82,b*.82,a);
  }
  line(a,b,width,col) {
    const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1,x=-dy/len*width/2,y=dx/len*width/2;
    this.quadValues(a[0]+x,a[1]+y,a[2],b[0]+x,b[1]+y,b[2],b[0]-x,b[1]-y,b[2],a[0]-x,a[1]-y,a[2],...col);
  }
  ring(x,y,radius,width,col,z=.04) {
    for(let i=0;i<32;i++)this.quadValues(
      x+ringCos[i]*radius,y+ringSin[i]*radius,z,x+ringCos[i+1]*radius,y+ringSin[i+1]*radius,z,
      x+ringCos[i+1]*(radius-width),y+ringSin[i+1]*(radius-width),z,x+ringCos[i]*(radius-width),y+ringSin[i]*(radius-width),z,...col);
  }
}

// Capture every geometry input, including paths/selection and visible membership.
// Camera, zoom, resolution and cutaway affect only uniforms/static draw selection.
// This is synchronous current-generation reuse, with no historical/unbounded cache.
function geometrySignature(game,hover,alpha,guards) {
  const unit=u=>[u.x,u.y,u.prevX??u.x,u.prevY??u.y,u.id,u.team,u.hp,u.maxHp,u.fear,u.stun,u.enemyType,u.path.map(p=>[p.x,p.y])];
  const point=p=>[p.x,p.y,p.done];
  const c=game.courier,courier=c?[c.x,c.y,c.prevX??c.x,c.prevY??c.y,c.hp,c.maxHp,c.team,Boolean(c.active),Boolean(c.path?.length)]:null;
  return JSON.stringify([game.time,game.phase,alpha,...objectiveKeys(game).map(key=>point(game[key])),
    [...game.selected],game.agents.map(unit),guards.map(unit),courier,
    game.street && [game.street.radius,game.street.people,game.street.defectors.map(unit),
      game.agents.map(a=>[a.modeChip,a.fatigue]),guards.map(e=>e.signal)],game.mission.kind,Boolean(game.holdContested),
    game.effects.map(e=>[e.type,e.life,e.maxLife,e.x,e.y,e.tx,e.ty,e.weapon,e.team]),
    hover&&game.phase==='active'?[Math.floor(hover.x),Math.floor(hover.y)]:null],(_key,value)=>{
      if(typeof value==='number') {
        if(!Number.isFinite(value))throw new TypeError('non-finite render input');
        if(Object.is(value,-0))return '-0';
      }
      return value;
    });
}

function shader(gl, type, source) {
  const s=gl.createShader(type); gl.shaderSource(s,source); gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) { const msg=gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error(msg); }
  return s;
}

export class Renderer {
  constructor(canvas, game) {
    this.canvas=canvas;
    const gl=canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'high-performance'});
    if(!gl) throw new Error('WebGL2 is unavailable. Enable hardware acceleration or use a browser with WebGL2 support.');
    this.gl=gl; this.turn=0; this.uploadSnapshots=new Map(); this.camera={x:14,y:22}; this.zoom=1; this.cutaway=false; this.width=1; this.height=1;
    this.cameraTarget={...this.camera};this.mesh=new Mesh();this.overlay=new Mesh();this.dynamicBytes=0;this.overlayBytes=0;this.pixelRatio=2;
    this.geometryKey=null;this.vaos=new Map();
    this.stats={objectiveBuilds:0,objectiveHits:0,geometryBuilds:0,geometryHits:0,uploadedBytes:0,storageAllocations:0};
    this.program=gl.createProgram();
    const vs=shader(gl,gl.VERTEX_SHADER,VERTEX), fs=shader(gl,gl.FRAGMENT_SHADER,FRAGMENT);
    gl.attachShader(this.program,vs);gl.attachShader(this.program,fs);gl.linkProgram(this.program);
    gl.deleteShader(vs);gl.deleteShader(fs);
    if(!gl.getProgramParameter(this.program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.program));
    this.locations={pos:gl.getAttribLocation(this.program,'a_position'),color:gl.getAttribLocation(this.program,'a_color'),
      resolution:gl.getUniformLocation(this.program,'u_resolution'),camera:gl.getUniformLocation(this.program,'u_camera'),zoom:gl.getUniformLocation(this.program,'u_zoom'),rotation:gl.getUniformLocation(this.program,'u_rotation')};
    this.locations.outline=gl.getUniformLocation(this.program,'u_outline');
    this.dynamic=gl.createBuffer();this.overlayBuffer=gl.createBuffer();this.ground=gl.createBuffer();this.buildings=gl.createBuffer();
    this.makeCity(game.world); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  }
  makeCity(world) {
    this.geometryKey=null;this.backReady=false;
    const ground=new Mesh(),city=new Mesh(),rng=random(world.seed+13),gl=this.gl,theme=DISTRICT_STYLES[world.theme ?? world.district];
    this.groundBack=new Mesh();this.cityBack=new Mesh();ground.backs=this.groundBack;city.backs=this.cityBack;
    ground.box(-.2,-.2,world.size+.4,world.size+.4,.35,theme?.base??'#11191b',-.38);
    for(let y=0;y<world.size;y++) for(let x=0;x<world.size;x++) {
      const road=x%9<3||y%9<3, shade=.88+rng()*.18;
      ground.floor(x+.015,y+.015,.97,.97,color(road?(theme?.road??'#232d30'):(theme?.pavement??'#3a4748'),shade));
      if(x%9===1&&y%9>3&&y%2===0) ground.floor(x+.47,y+.15,.06,.55,color('#7b7f67'),.025);
      if(y%9===1&&x%9>3&&x%2===0) ground.floor(x+.15,y+.47,.55,.06,color('#7b7f67'),.025);
      if((x%9===3||x%9===8)&&y%9>=3) ground.floor(x+(x%9===3?0:.91),y,.08,1,color('#64706a'),.035);
      if((y%9===3||y%9===8)&&x%9>=3) ground.floor(x,y+(y%9===3?0:.91),1,.08,color('#64706a'),.035);
      if((x%9===3&&y%9<3)||(y%9===3&&x%9<3)) {
        for(let i=0;i<4;i++) ground.floor(x+.07+i*.23,y+.15,.11,.65,color('#69736a'),.03);
      }
    }
    for(const b of world.buildings) {
      // Static contact shadows and roof outlines give the city more depth at no
      // per-frame geometry cost.
      ground.floor(b.x+.28,b.y+.32,b.w+.25,b.d+.3,color('#060d10',1,.36),.04);
      const c=theme?theme.body[b.tone>.5?0:1]:b.tone>.5?'#556264':'#444f55';
      city.box(b.x+.03,b.y+.03,b.w-.06,b.d-.06,b.height,c);
      city.box(b.x-.03,b.y-.03,b.w+.06,b.d+.06,.12,theme?.roof??'#6d7770',b.height);
      city.line([b.x,b.y+b.d,b.height+.13],[b.x+b.w,b.y+b.d,b.height+.13],.035,color(theme?.edge??'#a4b4a4'));
      city.box(b.x+.28,b.y+.25,Math.min(1.2,b.w-.5),Math.min(.8,b.d-.5),.4,'#313d40',b.height+.12);
      if(b.w>2) {
        city.box(b.x+1.9,b.y+.3,.5,.5,.23,'#818875',b.height+.12);
        city.box(b.x+.45,b.y+.45,.055,.055,1,'#8b9484',b.height+.5);
      }
      for(let z=.6;z<b.height-.2;z+=.64) {
        for(let x=b.x+.28;x<b.x+b.w-.3;x+=.52) {
          const lit=rng()>.35;
          city.quad([x,b.y+b.d+.003,z],[x+.28,b.y+b.d+.003,z],[x+.28,b.y+b.d+.003,z+.22],[x,b.y+b.d+.003,z+.22],color(lit?(theme?.window??'#b4ae6e'):(theme?.dark??'#243338'),lit?.65+rng()*.4:1));
        }
        for(let y=b.y+.25;y<b.y+b.d-.3;y+=.52) {
          city.quad([b.x+b.w+.003,y,z],[b.x+b.w+.003,y+.28,z],[b.x+b.w+.003,y+.28,z+.22],[b.x+b.w+.003,y,z+.22],color(rng()>.5?(theme?.window??'#9ca77d'):(theme?.dark??'#293a3e')));
        }
      }
      if(b.w>2) {
        city.box(b.x+.4,b.y+b.d+.04,1.4,.035,.38,theme?.accent??'#d1ac51',.9);
        for(let i=0;i<5;i++) city.box(b.x+.51+i*.25,b.y+b.d+.08,.11,.015,.22,'#353d35',.98);
      }
      // Low planters and original geometric trees at block corners.
      const x=b.x+b.w+.35,y=b.y+.4;
      if(x<world.size&&!world.blocked[Math.floor(y)*world.size+Math.floor(x)]) {
        ground.box(x-.18,y-.18,.36,.36,.18,'#525e50');
        city.box(x-.04,y-.04,.08,.08,.65,'#514f40');
        city.box(x-.22,y-.22,.44,.44,.5,theme?.plant??'#455c4d',.55);
      }
      // Distinct rooftop silhouettes are static, original procedural geometry.
      if(world.district !== undefined) signage(city,ground,b,world.district,color);
      if(world.theme&&theme&&b.w>=2&&b.d>=2) {
        const x=b.x+b.w*.5,y=b.y+b.d*.5,z=b.height+.14;
        if(world.theme==='copperline') {
          city.box(x-.45,y-.3,.35,.6,.6,theme.accent,z);
          city.box(x+.1,y-.3,.35,.6,.6,theme.accent,z);
          city.line([x-.28,y,z+.7],[x+.28,y,z+.7],.08,color(theme.edge));
        }else if(world.theme==='coldstore') {
          city.box(x-.55,y-.55,1.1,1.1,.22,theme.dark,z);
          city.ring(x,y,.42,.1,color(theme.edge),z+.24);
          city.line([x-.33,y,z+.25],[x+.33,y,z+.25],.055,color(theme.accent));
          city.line([x,y-.33,z+.25],[x,y+.33,z+.25],.055,color(theme.accent));
        }else {
          city.box(x-.22,y-.22,.44,.44,.38,theme.dark,z);
          city.box(x-.035,y-.035,.07,.07,1.1,theme.edge,z+.38);
          city.box(x-.18,y-.06,.36,.12,.12,theme.accent,z+1.25);
        }
      }
    }
    for(let i=0;i<4;i++) for(let j=0;j<4;j++) {
      const x=i*9+3.3,y=j*9+3.3;
      city.box(x,y,.05,.05,1.65,'#75837a');city.box(x-.15,y-.05,.35,.15,.08,'#cebd78',1.65);
      ground.floor(x-.3,y-.3,.7,.7,color('#d4bd76',1,.07),.03);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,this.ground);gl.bufferData(gl.ARRAY_BUFFER,ground.view(),gl.STATIC_DRAW);this.groundCount=ground.length/7;
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buildings);gl.bufferData(gl.ARRAY_BUFFER,city.view(),gl.STATIC_DRAW);this.cityCount=city.length/7;
  }
  resize() {
    const rect=this.canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,this.pixelRatio);
    this.width=rect.width;this.height=rect.height;
    const w=Math.max(1,Math.round(rect.width*dpr)),h=Math.max(1,Math.round(rect.height*dpr));
    if(this.canvas.width!==w||this.canvas.height!==h) {this.canvas.width=w;this.canvas.height=h;}
    if(this.viewportWidth!==w||this.viewportHeight!==h) {this.gl.viewport(0,0,w,h);this.viewportWidth=w;this.viewportHeight=h;}
  }
  rotate(direction) { this.turn=((this.turn+direction)%4+4)%4; }
  rotation() { return [[1,0],[0,1],[-1,0],[0,-1]][this.turn]; }
  project(x,y,z=0) {
    if(!this.turn)return {x:((x-y)-(this.camera.x-this.camera.y))*24*this.zoom+this.width/2,y:((x+y)-(this.camera.x+this.camera.y))*12*this.zoom-z*24*this.zoom+this.height/2};
    const [c,s]=this.rotation(),dx=x-this.camera.x,dy=y-this.camera.y,rx=c*dx-s*dy,ry=s*dx+c*dy;
    return {x:(rx-ry)*24*this.zoom+this.width/2,y:(rx+ry)*12*this.zoom-z*24*this.zoom+this.height/2};
  }
  unproject(x,y) {
    const dx=(x-this.width/2)/(24*this.zoom),dy=(y-this.height/2)/(12*this.zoom),rx=(dx+dy)/2,ry=(dy-dx)/2;
    const [c,s]=this.rotation();
    return {x:this.camera.x+c*rx+s*ry,y:this.camera.y-s*rx+c*ry};
  }
  pan(dx,dy) {
    const point=this.unproject(this.width/2+dx,this.height/2+dy);
    this.camera.x=clamp(point.x,-2,38);this.camera.y=clamp(point.y,-2,38);this.cameraTarget={...this.camera};
  }
  drawBacks() {
    const gl=this.gl;
    if(!this.backReady) {
      this.backGroundBuffer??=gl.createBuffer();this.backCityBuffer??=gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,this.backGroundBuffer);gl.bufferData(gl.ARRAY_BUFFER,this.groundBack.view(),gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER,this.backCityBuffer);gl.bufferData(gl.ARRAY_BUFFER,this.cityBack.view(),gl.STATIC_DRAW);
      this.backReady=true;
    }
    this.buffer(this.backGroundBuffer,this.groundBack.length/7);
    if(!this.cutaway)this.buffer(this.backCityBuffer,this.cityBack.length/7);
  }
  zoomBy(amount) {this.zoom=clamp(this.zoom*amount,.48,2.1);}
  focus(point, immediate=false) {this.cameraTarget={x:clamp(point.x,-2,38),y:clamp(point.y,-2,38)};if(immediate)this.camera={...this.cameraTarget};}
  buffer(buffer,count,start=0) {
    const gl=this.gl,l=this.locations;
    let vao=this.vaos.get(buffer);
    if(!vao) {
      vao=gl.createVertexArray();this.vaos.set(buffer,vao);gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.enableVertexAttribArray(l.pos);gl.vertexAttribPointer(l.pos,3,gl.FLOAT,false,28,0);
      gl.enableVertexAttribArray(l.color);gl.vertexAttribPointer(l.color,4,gl.FLOAT,false,28,12);
    }else gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLES,start,count);
  }
  // VANILLAJS updateRange + CorpoWars3d retained batch capacity: compare the
  // current Float32 stream with its last successful upload and send only the
  // enclosing changed vertex range. One bounded snapshot per GPU stream.
  uploadMesh(mesh,buffer,capacityName) {
    const gl=this.gl;gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    let previous=this.uploadSnapshots.get(buffer),allocated=false;
    if(mesh.length*4>this[capacityName]) {
      const capacity=Math.max(262144,mesh.data.byteLength);
      gl.bufferData(gl.ARRAY_BUFFER,capacity,gl.DYNAMIC_DRAW);this[capacityName]=capacity;this.stats.storageAllocations++;allocated=true;
    }
    if(!previous||previous.data.length<mesh.data.length){const data=new Float32Array(mesh.data.length);previous={data,words:new Uint32Array(data.buffer),length:0,prefixKey:null};this.uploadSnapshots.set(buffer,previous);}
    if(mesh.words?.buffer!==mesh.data.buffer)mesh.words=new Uint32Array(mesh.data.buffer);
    const words=mesh.words;
    let first=0,last=mesh.length;
    if(!allocated){
      const common=Math.min(mesh.length,previous.length);
      if(mesh.prefixKey!==undefined&&mesh.prefixKey===previous.prefixKey)first=Math.min(common,mesh.prefixLength);
      while(first<common&&words[first]===previous.words[first])first++;
      if(mesh.length<=previous.length)while(last>first&&words[last-1]===previous.words[last-1])last--;
    }
    if(last>first){
      first=Math.floor(first/7)*7;last=Math.ceil(last/7)*7;
      try{gl.bufferSubData(gl.ARRAY_BUFFER,first*4,mesh.data.subarray(first,last));}
      catch(error){this.uploadSnapshots.delete(buffer);throw error;}
      this.stats.uploadedBytes+=(last-first)*4;
      previous.data.set(mesh.data.subarray(first,last),first);
    }
    previous.length=mesh.length;previous.prefixKey=mesh.prefixKey;
  }
  drawMesh(mesh) {this.uploadMesh(mesh,this.dynamic,'dynamicBytes');this.buffer(this.dynamic,mesh.length/7);}
  render(game,hover,alpha=1,delta=1/60) {
    const ease=1-Math.exp(-12*delta);
    this.camera.x+=(this.cameraTarget.x-this.camera.x)*ease;this.camera.y+=(this.cameraTarget.y-this.camera.y)*ease;
    const gl=this.gl;this.resize();gl.clearColor(.055,.075,.079,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);
    gl.uniform2f(this.locations.resolution,this.width,this.height);gl.uniform2f(this.locations.camera,this.camera.x,this.camera.y);gl.uniform1f(this.locations.zoom,this.zoom);
    if(this.turn||this.rotationSet){const [c,s]=this.rotation();gl.uniform2f(this.locations.rotation,c-1,s);this.rotationSet=true;}
    gl.enable(gl.DEPTH_TEST);gl.depthMask(true);if(this.turn)this.drawBacks();this.buffer(this.ground,this.groundCount);if(!this.cutaway)this.buffer(this.buildings,this.cityCount);
    const guards=game.guards.filter(e=>visibleGuard(game,e)),key=this.turn+geometrySignature(game,hover,alpha,guards);
    const mesh=this.mesh,overlay=this.overlay;
    if(key!==this.geometryKey) {
    this.geometryKey=null;mesh.reset();overlay.reset();mesh.fullSides=!!this.turn;
    const current=currentObjectiveKey(game),points=objectiveKeys(game).map(key=>({...game[key],active:key===current,kind:key,done:key==='exit'?game.phase==='won':game[key].done}));
    // Retain the objective batch like CorpoWars3d's static city batch. Only
    // capture state/coordinates or full-side mode rebuild these rings/terminals.
    const objectiveKey=JSON.stringify([!!this.turn,...points.map(p=>[p.x,p.y,p.kind,p.done,p.active])]);
    if(objectiveKey!==this.objectiveKey){
      const batch=this.objectiveMesh??(this.objectiveMesh=new Mesh());batch.reset();batch.fullSides=!!this.turn;
      for(const p of points){
        const col=p.done?'#7f9d86':p.active?'#d1bd65':'#617476';
        batch.ring(p.x,p.y,p.kind==='exit'?2.5:1,.07,color(col));
        if(p.kind!=='exit'){batch.box(p.x-.22,p.y-.18,.44,.36,.65,'#6d7a72');batch.box(p.x-.19,p.y-.2,.38,.04,.22,col,.38);}
      }
      this.objectiveKey=objectiveKey;this.stats.objectiveBuilds++;
    }else this.stats.objectiveHits++;
    mesh.prefixKey=objectiveKey;mesh.prefixLength=this.objectiveMesh.length;
    mesh.reserve(this.objectiveMesh.length);mesh.data.set(this.objectiveMesh.view(),mesh.length);mesh.length+=this.objectiveMesh.length;
    for(const p of points)if(p.active)overlay.ring(p.x,p.y,1.2+Math.sin(game.time*3)*.08,.035,color(p.done?'#7f9d86':'#d1bd65',1,.65));
    if(game.mission.kind==='hold'&&!game.vault.done) {
      mesh.ring(game.vault.x,game.vault.y,3,.055,color(game.holdContested?'#e18a73':game.relay.done?'#8bc8ac':'#788d88',1,.7));
    }
    for(const state of game.agents) {
      const a=state,x=(a.prevX??a.x)+(a.x-(a.prevX??a.x))*alpha,y=(a.prevY??a.y)+(a.y-(a.prevY??a.y))*alpha;
      if(a.hp>0&&game.selected.has(a.id)) {
        mesh.ring(x,y,.43,.06,color('#e0c46d'));
        let from={x,y};
        for(const p of a.path) {mesh.line([from.x,from.y,.05],[p.x,p.y,.05],.025,color('#cdb65f',1,.45));from=p;}
      }
    }
    this.squadStart=mesh.length/7;
    this.squadCount=0;
    for(let i=0;i<game.agents.length+guards.length;i++) {
      const unit=i<game.agents.length?game.agents[i]:guards[i-game.agents.length];
      const x=(unit.prevX??unit.x)+(unit.x-(unit.prevX??unit.x))*alpha,y=(unit.prevY??unit.y)+(unit.y-(unit.prevY??unit.y))*alpha;
      const agent=unit.team==='agent';
      if(unit.hp<=0) {mesh.box(x-.25,y-.15,.5,.3,.08,'#4b5151');continue;}
      this.actor(mesh,unit,x,y,game.time,alpha);
      if(agent)this.squadCount=mesh.length/7-this.squadStart;
      if(!agent&&unit.enemyType==='marksman') {
        overlay.tri([x-.09,y,1.23],[x+.09,y,1.23],[x,y,1.36],color('#c9a5e4',1,.85));
      }
      if(unit.signal>0 && unit.stun>0)overlay.line([x-.32,y,1.52],[x-.32+.64*unit.signal/1.5,y,1.52],.08,color('#67ffcc'));
      if(unit.fear>0)overlay.ring(x,y,.44,.07,color('#cf9ce8',1,.85),1.1);
      if(unit.hp<unit.maxHp) {
        overlay.line([x-.32,y,1.25],[x+.32,y,1.25],.07,color('#192229'));
        overlay.line([x-.32,y,1.25],[x-.32+.64*unit.hp/unit.maxHp,y,1.25],.05,color(agent?'#adce95':'#e79777'));
      }
      if(agent&&game.selected.has(unit.id)) {
        // Always-visible small marker preserves selection behind tall buildings.
        overlay.ring(x,y,.31,.04,color('#f3d780',1,.7),1.07);
        const p=[x,y,1.25];overlay.tri([p[0]-.12,p[1],p[2]+.12],[p[0]+.12,p[1],p[2]+.12],[p[0],p[1],p[2]],color('#edd58c'));
      }
    }
    if(game.courier) {
      const unit=game.courier,x=(unit.prevX??unit.x)+(unit.x-(unit.prevX??unit.x))*alpha,y=(unit.prevY??unit.y)+(unit.y-(unit.prevY??unit.y))*alpha;
      if(unit.hp<=0)mesh.box(x-.25,y-.15,.5,.3,.08,'#4b5151');
      else {
        const accent=unit.active?'#8ad9dc':'#d0b67c';
        this.actor(mesh,unit,x,y,game.time,alpha,true);
        overlay.ring(x,y,.36,.045,color(accent,1,.8),1.08);
        overlay.tri([x-.12,y,1.24],[x+.12,y,1.24],[x,y,1.4],color(accent));
        if(unit.active||unit.hp<unit.maxHp) {
          overlay.line([x-.34,y,1.53],[x+.34,y,1.53],.075,color('#192229'));
          overlay.line([x-.34,y,1.53],[x-.34+.68*unit.hp/unit.maxHp,y,1.53],.05,color('#9cdbd9'));
        }
      }
    }
    if (game.street) {
      pedestrians(mesh,overlay,game,alpha,color);
      nightTraffic(mesh,game.time,color);
      for (const ally of game.street.defectors) {
        if (ally.hp <= 0) continue;
        const x = ally.prevX + alpha*(ally.x-ally.prevX), y = ally.prevY + alpha*(ally.y-ally.prevY);
        this.actor(mesh,ally,x,y,game.time,alpha);
        overlay.ring(x,y,.39,.07,color('#67ffcc'),1.1);
        overlay.line([x-.32,y,1.3],[x-.32+.64*ally.hp/ally.maxHp,y,1.3],.06,color('#67ffcc'));
      }
    }
    // Decorative traffic follows fixed avenues; it does not participate in combat.
    if(!game.street) for(let i=0;i<6;i++) {
      const along=(game.time*(i%2?.7:-.6)+i*6+3600)%36,lane=(i%4)*9+1.6;
      const x=i%2?lane:along,y=i%2?along:lane,w=i%2?.5:1.05,d=i%2?1.05:.5;
      mesh.box(x,y,w,d,.24,i%3===0?'#9b8c64':'#536369',.05);mesh.box(x+.08,y+.08,w-.16,d-.16,.2,'#293b42',.29);
      mesh.box(x+w-.08,y+.05,.06,.09,.06,'#e1c46d',.17);
    }
    for(const e of game.effects) {
      const life=e.life/e.maxLife;
      if(e.type==='shot') {
        mesh.line([e.x,e.y,.6],[e.tx,e.ty,.55],e.weapon==='shotgun'?.11:.045,color(e.team==='agent'?'#ffe2a1':'#d97c64',1,life));
        mesh.box(e.tx-.06,e.ty-.06,.12,.12,.12,color('#ffe8ae',1,life),.45);
      }
      else overlay.ring(e.x,e.y,e.type==='pulse'||e.type==='panic'?(1-life)*7:.35+(1-life)*.5,.05,color(e.type==='panic'?'#ce9ce7':e.type==='pulse'?'#accdba':'#e6cb79',1,life));
    }
    if(hover&&game.phase==='active') mesh.ring(Math.floor(hover.x)+.5,Math.floor(hover.y)+.5,.3,.025,color('#e6dcb3',1,.45));
    this.uploadMesh(mesh,this.dynamic,'dynamicBytes');this.uploadMesh(overlay,this.overlayBuffer,'overlayBytes');
    // Publish only after both uploads succeed; a failed build/upload retries fresh.
    this.geometryKey=key;this.stats.geometryBuilds++;
    }else this.stats.geometryHits++;
    // Compare against static depth before the normal actor pass. Only the
    // part of the squad hidden by buildings receives a gold silhouette.
    if(game.street && this.squadCount && !this.cutaway) {
      gl.depthFunc(gl.GREATER);gl.depthMask(false);gl.uniform1f(this.locations.outline,1);
      this.buffer(this.dynamic,this.squadCount,this.squadStart);
      gl.uniform1f(this.locations.outline,0);gl.depthMask(true);gl.depthFunc(gl.LEQUAL);
    }
    this.buffer(this.dynamic,mesh.length/7);gl.disable(gl.DEPTH_TEST);gl.depthMask(false);this.buffer(this.overlayBuffer,overlay.length/7);gl.depthMask(true);
  }
  actor(mesh,unit,x,y,time,alpha,courier=false) {
    const start=mesh.length;
    writeActor(mesh,unit,x,y,time,alpha,courier);
    // The compact character models are camera-facing dioramas. Rotate their
    // local geometry back towards the viewer; world positions never change.
    if(this.turn){const [c,s]=this.rotation();for(let i=start;i<mesh.length;i+=7){const dx=mesh.data[i]-x,dy=mesh.data[i+1]-y;mesh.data[i]=x+c*dx+s*dy;mesh.data[i+1]=y-s*dx+c*dy;}}
  }
  dispose() {
    const gl=this.gl;for(const vao of this.vaos.values())gl.deleteVertexArray(vao);this.vaos.clear();
    for(const b of [this.dynamic,this.overlayBuffer,this.ground,this.buildings])gl.deleteBuffer(b);
    for(const b of [this.backGroundBuffer,this.backCityBuffer])if(b)gl.deleteBuffer(b);
    this.uploadSnapshots.clear();this.geometryKey=null;gl.deleteProgram(this.program);
  }
}
