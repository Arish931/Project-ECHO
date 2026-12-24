import layout from './map.json';

type Rect = { x: number; y: number; w: number; h: number };
type Fixture = Rect & { kind: string };
type Site = Rect & { kind: string; name: string; fixtures: Fixture[]; door: number[] };
const W = layout.width, H = layout.height;
type Paint = CanvasRenderingContext2D;
const rect = (c: Paint, color: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = color; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function border(c: Paint, color: string, x: number, y: number, w: number, h: number, t = 1) {
  rect(c,color,x,y,w,t); rect(c,color,x,y+h-t,w,t); rect(c,color,x,y,t,h); rect(c,color,x+w-t,y,t,h);
}
function leaf(c: Paint, x: number, y: number, w: number, h: number, seed: number, autumn=false) {
  const random = rng(seed);
  const colors = autumn ? ['#775438','#98633b','#ad7841','#c48b49','#dba65d','#e9bb74'] : ['#285b37','#347442','#40834a','#52964e','#70aa58','#8cb963'];
  for (let py=0; py<h; py+=2) for (let px=0; px<w; px+=2) {
    const nx=(px-w/2)/(w/2), ny=(py-h/2)/(h/2);
    if (nx*nx+ny*ny > .82+random()*.24) continue;
    const light = (1-ny)*1.15 + (1-nx)*.45 + random()*2;
    rect(c,colors[Math.min(colors.length-1,Math.floor(light))],x+px,y+py,2,2);
  }
}
function tree(c: Paint, x: number, y: number, seed: number) {
  rect(c,'#426d3a',x+4,y+19,20,4); rect(c,'#705038',x+10,y+14,5,8);
  rect(c,'#a37845',x+11,y+15,2,6);
  leaf(c,x-1,y-3,26,22,seed,seed%9===0);
  leaf(c,x+1,y-5,20,16,seed+27,seed%9===0);
  const r=rng(seed+14);
  if (seed%4===0) for(let i=0;i<5;i++) {
    const px=x+4+Math.floor(r()*16), py=y+2+Math.floor(r()*11);
    rect(c,'#b76d38',px,py,3,3); rect(c,'#e6a04c',px,py,2,1);
  }
}
function flower(c: Paint, x: number, y: number, seed: number) {
  const r=rng(seed), colors=['#f2ce60','#e98b8d','#eee7b6','#b8a4e4'];
  for(let i=0;i<5;i++) {
    const px=x+Math.floor(r()*18), py=y+Math.floor(r()*18);
    rect(c,'#3d793e',px,py+2,1,3); rect(c,colors[Math.floor(r()*colors.length)],px-1,py,3,3);
    rect(c,'#ffe49a',px,py+1,1,1);
  }
}
function fixture(c: Paint, f: Fixture, ox: number, oy: number, seed: number) {
  const x=ox+f.x, y=oy+f.y, w=f.w, h=f.h;
  const wood='#87543a', edge='#563f32', light='#c78c57', gold='#e3b675';
  const box=(col: string, dx: number, dy: number, ww: number, hh: number)=>rect(c,col,x+dx,y+dy,ww,hh);
  if(f.kind==='partition') {
    box('#867454',1,0,5,h); box('#e3d0a4',0,0,4,h-2); box('#b8a77e',4,0,2,h-2);
    box('#f0dcb0',0,0,5,2); box('#725640',0,h-3,6,3); return;
  }
  if(f.kind==='tree') { tree(c,x,y+4,seed); return; }
  if(f.kind==='plant') {
    box('#6b5035',4,10,8,5); box('#b46e43',5,10,6,4); leaf(c,x+2,y,12,12,seed); return;
  }
  if(f.kind==='flowerbed') {
    box('#72563a',0,0,w,h); box('#624b34',2,2,w-4,h-4);
    for(let a=4;a<w-3;a+=5) for(let b=4;b<h-3;b+=5) {
      box('#4d8d44',a,b,3,3); box(['#edb659','#e98591','#c0a5de','#eee3a5'][(a+b+seed)%4],a,b,2,2);
    } return;
  }
  if(f.kind==='pond') {
    box('#8f8055',4,0,w-8,h); box('#8f8055',0,5,w,h-10);
    box('#477d76',4,2,w-8,h-4); box('#477d76',2,6,w-4,h-12);
    box('#5b9d97',5,4,w-10,h-8);
    for(let i=0;i<7;i++) box('#83b8a8',5+(i*7)%(w-12),5+(i*5)%(h-10),4,1);
    box('#548d47',8,8,5,3); box('#f1c0a0',10,7,2,2); return;
  }
  if(f.kind==='bed') {
    box(edge,0,0,w,h); box(wood,1,1,w-2,h-2); box('#e7c99b',3,3,w-6,h-6);
    box('#f7e2b4',5,4,w-10,6); box('#8f5752',3,12,w-6,h-15); box('#b97567',4,13,w-8,h-17);
    for(let a=5;a<w-3;a+=5) box('#d49279',a,14,1,h-19); return;
  }
  if(f.kind==='sofa') {
    box(edge,0,1,w,h-1); box('#55776d',1,0,w-2,h-3); box('#79988a',3,2,w-6,4);
    for(let a=4;a<w-4;a+=8) { box('#94aa93',a,7,7,h-11); box('#718c7c',a,7,1,h-11); }
    box('#628171',1,5,3,h-7); box('#628171',w-4,5,3,h-7); return;
  }
  if(f.kind==='table') {
    box('#785b40',5,h-1,5,4); box('#785b40',w-10,h-1,5,4);
    box('#a87a50',5,h-2,5,3); box('#a87a50',w-10,h-2,5,3);
    box(wood,2,2,w-4,h-3); box(light,2,1,w-4,h-5); box(gold,3,2,w-6,2);
    box('#a66b43',4,h/2,w-8,1); box('#eee0b8',w/2-3,5,6,5); box('#77925c',w/2,6,2,2);
    box(edge,4,h-3,5,3); box(edge,w-9,h-3,5,3); return;
  }
  if(f.kind==='books') {
    box(edge,0,0,w,h); box(wood,1,1,w-2,h-2); box('#6f4936',2,3,w-4,h-6);
    const cols=['#b95d4e','#d09b50','#638d70','#6a7e94','#c18c75','#d2be86'];
    for(let by=3;by<h-4;by+=7) {
      for(let bx=3;bx<w-4;bx+=4) box(cols[(bx+by+seed)%cols.length],bx,by,3,5);
      box(light,1,by+5,w-2,2);
    } return;
  }
  if(f.kind==='kitchen' || f.kind==='labbench') {
    box(edge,0,1,w,h-1); box(f.kind==='kitchen'?'#bf8b59':'#8b9b91',1,0,w-2,h-3);
    box(f.kind==='kitchen'?'#e7c994':'#c5d0bb',2,1,w-4,h-6);
    if(f.kind==='kitchen') {
      box('#839d96',3,3,9,7); box('#a8bdb0',4,4,7,4); box('#5b655b',w-12,3,9,7);
      box('#d5cba2',w-10,4,2,2); box('#d5cba2',w-6,7,2,2);
    } else for(let a=4;a<w-4;a+=7) {
      box('#537c79',a,4,4,7); box(['#83b9a4','#d79a63','#9e9ac2'][a%3],a+1,6,2,4);
    } return;
  }
  if(f.kind==='computer') {
    box(edge,0,3,w,h-3); box(light,1,3,w-2,h-7); box(gold,2,3,w-4,2);
    box('#3e514c',w/2-6,1,12,11); box('#669e9a',w/2-5,2,10,7); box('#a0c2a7',w/2-4,3,5,1);
    box('#5d6454',w/2-7,13,14,3); box('#c9bb91',w/2-6,13,12,2); return;
  }
  if(f.kind==='stall') {
    box(wood,1,4,w-2,h-4); box(light,2,7,w-4,h-12);
    for(let a=0;a<w;a+=4) box(a%8===0?'#e5b562':'#b9674d',a,0,4,8);
    for(let a=4;a<w-4;a+=5) box(['#75934a','#c97b40','#be6250'][a%3],a,12,4,4); return;
  }
  if(f.kind==='bench' || f.kind==='nightstand') {
    box(edge,1,2,w-2,h-3); box(light,1,1,w-2,h-5);
    box(wood,2,5,w-4,1); box(wood,2,9,w-4,1); return;
  }
}
function siteArt(c: Paint, s: Site, seed: number) {
  const {x,y,w,h,kind}=s, outdoor=kind==='park'||kind==='garden';
  rect(c,'#365f39',x-3,y-3,w+6,h+6); rect(c,'#729653',x-2,y-2,w+4,h+4);
  if(outdoor) {
    rect(c,'#76a655',x,y,w,h); border(c,'#a6b66b',x,y,w,h,2);
    rect(c,'#c5a36d',x+w/2-6,y+12,12,h-12); rect(c,'#c5a36d',x+12,y+56,w-24,8);
  } else {
    const floor=kind==='lab'||kind==='workshop'?'#b5b9a1':kind==='office'?'#c3a77e':kind==='cafe'?'#c89269':kind==='library'?'#ae875f':'#d0ad7e';
    rect(c,'#534334',x,y,w,h); rect(c,'#e3d0a1',x+1,y+1,w-2,h-2);
    rect(c,floor,x+5,y+6,w-10,h-13);
    const tile=(kind==='lab'||kind==='cafe'||kind==='market')?4:8;
    for(let yy=8;yy<h-8;yy+=tile) for(let xx=8;xx<w-8;xx+=tile) {
      if(kind==='lab'||kind==='cafe'||kind==='market') {
        if(((xx+yy)/tile)%2===0) rect(c,kind==='lab'?'#aab5a1':'#d5bd91',x+xx,y+yy,tile-1,tile-1);
      } else {
        rect(c,'#ba9972',x+xx,y+yy,8,1); if((yy/8)%2===0) rect(c,'#c09f77',x+xx,y+yy,1,7);
        if((xx+yy)%24===0) rect(c,'#c5a47a',x+xx+2,y+yy+4,3,1);
      }
    }
    // Cutaway walls, a low front facade and a coloured roof rim.
    const trim=kind==='home'?'#a85c47':kind==='lab'?'#67847e':kind==='library'?'#7d644b':kind==='cafe'?'#b76c50':'#8b7454';
    rect(c,trim,x,y,w,5); rect(c,'#e5d5ab',x+2,y+5,w-4,3);
    rect(c,'#d8c79d',x+1,y+6,4,h-9); rect(c,'#b8a57b',x+w-5,y+6,4,h-9);
    rect(c,'#e2c999',x+1,y+h-7,w-2,5); rect(c,trim,x,y+h-2,w,2);
    for(let xx=12;xx<w-14;xx+=20) {
      rect(c,'#715b42',x+xx,y+h-7,12,4); rect(c,'#80a5a0',x+xx+1,y+h-6,10,2);
    }
    rect(c,'#76543b',x+w/2-8,y+h-8,16,8); rect(c,'#ad8054',x+w/2-6,y+h-7,12,6);
    if(kind==='home') {
      rect(c,'#b87962',x+w/2-13,y+h-34,26,15); border(c,'#d39576',x+w/2-12,y+h-33,24,13);
      for(let n=0;n<5;n++) rect(c,'#d9a887',x+w/2-10+n*4,y+h-30,2,8);
    } else if(kind==='library'||kind==='office'||kind==='community') {
      rect(c,'#927451',x+w/2-11,y+h-31,22,13);
      rect(c,'#a78362',x+w/2-10,y+h-30,20,11);
      border(c,'#c1a176',x+w/2-8,y+h-28,16,7);
    }
    // Wall pictures, trim and small lights give the rooms a furnished edge.
    for(let xx=18;xx<w-12;xx+=32) {
      rect(c,'#74513a',x+xx,y+4,10,3); rect(c,'#a8bbb0',x+xx+1,y+4,8,2);
      rect(c,'#e5d5aa',x+xx+4,y+4,1,2);
    }
  }
  s.fixtures.forEach((f,i)=>fixture(c,f,x,y,seed+i*11));
}
function siteSign(c: Paint, s: Site) {
  const {x,y,w}=s;
  // Small painted sign above each plot.
  c.font='bold 7px monospace'; c.textAlign='center';
  const labelW=Math.min(w-8,Math.ceil(c.measureText(s.name).width)+8), lx=x+w/2-labelW/2;
  rect(c,'#4e5134',lx,y-8,labelW,9); rect(c,'#e5c78b',lx+1,y-7,labelW-2,7);
  c.fillStyle='#493d2b'; c.fillText(s.name,x+w/2,y-2);
}
export function drawWorld(): HTMLCanvasElement {
  const canvas=document.createElement('canvas'); canvas.width=W; canvas.height=H;
  const c=canvas.getContext('2d')!; c.imageSmoothingEnabled=false;
  rect(c,'#75a456',0,0,W,H);
  const r=rng(901);
  const grass=['#719f51','#7ca95a','#83ad60','#67984e','#8bb565'];
  for(let y=0;y<H;y+=4) for(let x=0;x<W;x+=4) {
    if(r()<.64) rect(c,grass[Math.floor(r()*grass.length)],x+Math.floor(r()*3),y+Math.floor(r()*3),r()<.22?2:1,1);
  }
  for(const road of layout.roads) {
    const {x,y,w,h}=road;
    rect(c,'#8f8752',x,y,w,h); rect(c,'#bc8957',x+2,y+2,w-4,h-4);
    rect(c,'#c58f5c',x+4,y+4,w-8,h-8);
    for(let yy=y+4;yy<y+h-4;yy+=4) for(let xx=x+4;xx<x+w-4;xx+=5) {
      if(r()<.38) rect(c,r()<.5?'#b78150':'#d19c66',xx+Math.floor(r()*3),yy,2,1);
    }
  }
  // Short paths connect each front door to its street.
  for(const s of layout.sites) {
    const end=s.y<100?144:s.y<300?320:s.y<500?536:680;
    rect(c,'#a17e50',s.door[0]-7,s.y+s.h,14,Math.max(0,end-(s.y+s.h)+4));
    rect(c,'#d0a36b',s.door[0]-5,s.y+s.h,10,Math.max(0,end-(s.y+s.h)+4));
  }
  layout.sites.forEach((s,i)=>siteArt(c,s,i*17+3));
  layout.decor.forEach((d,i)=>d.kind==='tree'?tree(c,d.x,d.y+3,i+1):d.kind==='street_tree'?tree(c,d.x-8,d.y-14,i+1):flower(c,d.x+2,d.y+2,i+1));
  layout.sites.forEach(s=>siteSign(c,s));
  // Low planted borders along the side of each plot.
  for(const s of layout.sites) for(let yy=s.y+10;yy<s.y+s.h-5;yy+=5) {
    rect(c,'#457d40',s.x-5,yy,3,4); rect(c,'#72a34d',s.x-4,yy,2,2);
    rect(c,'#457d40',s.x+s.w+2,yy,3,4); rect(c,'#72a34d',s.x+s.w+2,yy,2,2);
  }
  return canvas;
}

const palettes = [
  ['#e4b584','#624337','#548b72','#345c4a'],['#bd855f','#3f3432','#718eae','#465f83'],
  ['#eac094','#574938','#ad7059','#784b40'],['#a66f52','#292d32','#8b80ad','#5e537e'],
  ['#d6a47a','#493932','#c28d54','#825e3a'],['#f0c59c','#9b6041','#719f9d','#496e72'],
  ['#bb8969','#38352e','#8d9a58','#596938'],['#dba980','#483833','#b46e86','#7e4d62'],
  ['#e1b28a','#6d6255','#7f8e9a','#4e5c6b'],['#a97657','#35302b','#a48a59','#6d583b'],
];
export function drawCharacter(id: string, direction=0, frame=0): HTMLCanvasElement {
  const index=Math.max(0,(Number(id.replace(/\D/g,''))||1)-1)%palettes.length;
  const [skin,hair,shirt,pants]=palettes[index];
  const canvas=document.createElement('canvas'); canvas.width=20; canvas.height=28;
  const c=canvas.getContext('2d')!; c.imageSmoothingEnabled=false;
  const b=(col:string,x:number,y:number,w:number,h:number)=>rect(c,col,x,y,w,h);
  const step=frame%4===1?1:frame%4===3?-1:0;
  b('#42633e',4,24,12,2); b('#34453b',6,22+step,4,3); b('#34453b',11,22-step,4,3);
  b(pants,6,18,4,5+step); b(pants,11,18,4,5-step);
  b('#394a40',5,13,11,7); b(shirt,6,13,9,7); b(shirt,4,14-step,3,5); b(shirt,15,14+step,3,5);
  b(skin,4,18-step,3,3); b(skin,15,18+step,3,3); b('#e2d2a1',9,14,2,2);
  b('#493b31',5,3,11,11); b(skin,6,5,10,8); b(hair,5,3,11,5); b(hair,4,5,3,7);
  b(hair,7,2,7,2); b('#8a6447',7,3,5,1);
  if(direction===1) { b(hair,5,5,11,9); b(hair,7,12,7,3); }
  else {
    const ex=direction===2?12:direction===3?7:8;
    b('#40372f',ex,9,2,2); if(direction===0) b('#40372f',13,9,2,2);
    b('#bd8261',10,12,3,1);
  }
  if(index===2||index===8) { b('#4e5148',7,8,3,1); b('#4e5148',12,8,3,1); }
  if(index===1) { b(hair,2,5,4,5); b(hair,3,9,3,4); }
  if(index===3) { b(hair,3,3,4,4); b(hair,14,3,4,5); b(hair,5,1,10,3); }
  if(index===4) { b('#a66a3d',5,2,11,4); b('#d4a35e',4,5,14,2); }
  if(index===8) { b('#505249',7,10,3,1); b('#505249',12,10,3,1); b('#505249',10,9,2,1); }
  if(index===9) { b('#cead6b',7,13,7,2); b('#cead6b',12,15,2,4); }
  if(index===6) { b('#657444',4,3,13,3); b('#889653',6,1,8,3); }
  if(index===5||index===7) { b(hair,15,7,3,7); b('#d5a66c',15,6,2,2); }
  return canvas;
}
