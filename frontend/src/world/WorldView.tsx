import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import Phaser from 'phaser';
import layout from './map.json';
import { drawCharacter, drawWorld } from './art';
import type { Snapshot } from '../types';

export interface WorldHandle { zoom: (factor: number) => void; center: (x: number, y: number) => void; follow: (id: string | null) => void; reset: () => void }
interface Props { snapshot: Snapshot | null; selected: string | null; showPaths: boolean; onAgent: (id: string) => void; onSite: (id: string) => void; onPan: () => void }
type Actor = { sprite: Phaser.GameObjects.Sprite; label: Phaser.GameObjects.Text; dir: number; lastText: string };
interface SceneControls { changeZoom: (f: number) => void; centerAt: (x: number, y: number) => void; followAgent: (id: string | null) => void; resetCamera: () => void }

export const WorldView = forwardRef<WorldHandle, Props>(function WorldView(props, ref) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props); latest.current = props;
  const sceneRef = useRef<SceneControls | null>(null);
  useImperativeHandle(ref, () => ({
    zoom: f => sceneRef.current?.changeZoom(f), center: (x,y) => sceneRef.current?.centerAt(x,y),
    follow: id => sceneRef.current?.followAgent(id), reset: () => sceneRef.current?.resetCamera(),
  }), []);
  useEffect(() => {
    if (!host.current) return;
    class Scene extends Phaser.Scene {
      actors: Record<string, Actor> = {};
      ring!: Phaser.GameObjects.Graphics;
      paths!: Phaser.GameObjects.Graphics;
      dragging = false;
      down = { x: 0, y: 0 };
      last = { x: 0, y: 0 };
      following: string | null = null;
      minZoom = 1;
      constructor() { super('echo-world'); }
      ensureTexture(id: string) {
        if(this.textures.exists(id)) return;
        const sheet=document.createElement('canvas'); sheet.width=80; sheet.height=112;
        const ctx=sheet.getContext('2d')!;
        for(let d=0;d<4;d++) for(let f=0;f<4;f++) ctx.drawImage(drawCharacter(id,d,f),f*20,d*28);
        const texture=this.textures.addCanvas(id,sheet)!;
        this.textures.addSpriteSheet('',texture,{frameWidth:20,frameHeight:28});
        for(let d=0;d<4;d++) this.anims.create({key:`${id}-${d}`,frames:this.anims.generateFrameNumbers(id,{start:d*4,end:d*4+3}),frameRate:7,repeat:-1});
      }
      create() {
        sceneRef.current = this;
        this.textures.addCanvas('village', drawWorld());
        this.add.image(0,0,'village').setOrigin(0).setDepth(0);
        this.ring=this.add.graphics().setDepth(2);
        this.paths=this.add.graphics().setDepth(1);
        this.cameras.main.setBounds(0,0,layout.width,layout.height);
        this.resetCamera();
        this.scale.on('resize', () => { this.updateMinimum(); });
        this.input.mouse?.disableContextMenu();
        this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
          this.down={x:p.x,y:p.y}; this.last={x:p.x,y:p.y}; this.dragging=false;
        });
        this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
          if(!p.isDown) return;
          if(Math.hypot(p.x-this.down.x,p.y-this.down.y)>4) this.dragging=true;
          if(this.dragging) {
            if(this.following) { this.followAgent(null); latest.current.onPan(); }
            const cam=this.cameras.main;
            cam.scrollX-=(p.x-this.last.x)/cam.zoom; cam.scrollY-=(p.y-this.last.y)/cam.zoom;
          }
          this.last={x:p.x,y:p.y};
        });
        this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
          if(this.dragging) return;
          const point=this.cameras.main.getWorldPoint(p.x,p.y);
          const hit=Object.entries(this.actors).find(([,a])=>Math.abs(a.sprite.x-point.x)<13 && point.y>a.sprite.y-26 && point.y<a.sprite.y+6);
          if(hit) { latest.current.onAgent(hit[0]); return; }
          const site=layout.sites.find(s=>point.x>=s.x&&point.x<=s.x+s.w&&point.y>=s.y&&point.y<=s.y+s.h);
          if(site) latest.current.onSite(site.id);
        });
        this.input.on('wheel', (_p: Phaser.Input.Pointer, _objs: unknown, _dx: number, dy: number) => this.changeZoom(dy>0?1/1.16:1.16));
      }
      updateMinimum() {
        this.minZoom=Math.max(this.scale.width/layout.width,this.scale.height/layout.height,0.7);
        if(this.cameras.main.zoom<this.minZoom) this.cameras.main.setZoom(this.minZoom);
      }
      resetCamera() {
        this.followAgent(null); this.updateMinimum();
        const preferred=Math.min(1.65,this.scale.width/660,this.scale.height/480);
        this.cameras.main.setZoom(Math.max(this.minZoom,preferred));
        this.cameras.main.centerOn(320,350);
      }
      changeZoom(f: number) { const c=this.cameras.main; c.setZoom(Phaser.Math.Clamp(c.zoom*f,this.minZoom,4)); }
      centerAt(x: number,y: number) { this.followAgent(null); this.cameras.main.centerOn(x,y); }
      followAgent(id: string | null) {
        this.following=id;
        if(id && this.actors[id]) this.cameras.main.startFollow(this.actors[id].sprite,true,.09,.09);
        else this.cameras.main.stopFollow();
      }
      update(_t: number, delta: number) {
        const { snapshot, selected, showPaths }=latest.current;
        if(!snapshot) return;
        const blend=1-Math.exp(-10*Math.min(delta,100)/1000);
        const labels: {x:number;y:number;w:number;h:number}[]=[];
        const population=Object.keys(snapshot.world.agents).length;
        for(const [id,a] of Object.entries(snapshot.world.agents)) {
          let actor=this.actors[id];
          if(!actor) {
            this.ensureTexture(id);
            const sprite=this.add.sprite(a.x,a.y,id,0).setOrigin(.5,.87).setDepth(10+a.y/1000);
            const label=this.add.text(a.x,a.y-25,'',{fontFamily:'Arial, sans-serif',fontSize:'8px',color:'#343e32',backgroundColor:'#fffdf0',padding:{x:3,y:2}}).setOrigin(.5,1).setDepth(30);
            actor=this.actors[id]={sprite,label,dir:0,lastText:''};
          }
          const dx=a.x-actor.sprite.x, dy=a.y-actor.sprite.y;
          const moving=Math.hypot(dx,dy)>.3;
          if(moving) {
            actor.dir=Math.abs(dx)>Math.abs(dy)?(dx>0?2:3):(dy>0?0:1);
            actor.sprite.setPosition(actor.sprite.x+dx*blend,actor.sprite.y+dy*blend);
            const key=`${id}-${actor.dir}`;
            if(actor.sprite.anims.currentAnim?.key!==key) actor.sprite.play(key,true);
          } else { actor.sprite.anims.stop(); actor.sprite.setFrame(actor.dir*4); }
          actor.sprite.setDepth(10+actor.sprite.y/1000);
          const text=a.activity.replace(/A\d\d/g, match=>snapshot.profiles.find(p=>p.id===match)?.name??match);
          if(text!==actor.lastText) { actor.label.setText(text); actor.lastText=text; }
          const visible=selected===id || (this.cameras.main.zoom>=1.35 && (population<=30 || !!a.partner));
          let ly=actor.sprite.y-25;
          if(visible) {
            const w=actor.label.width, h=actor.label.height, x=actor.sprite.x-w/2;
            for(let attempt=0;attempt<4;attempt++) {
              if(!labels.some(b=>x<b.x+b.w&&x+w>b.x&&ly-h<b.y+b.h&&ly>b.y)) break;
              ly-=h+1;
            }
            labels.push({x,y:ly-h,w,h});
          }
          actor.label.setPosition(actor.sprite.x,ly).setVisible(visible);
        }
        this.ring.clear(); this.paths.clear();
        if(selected && this.actors[selected]) {
          const s=this.actors[selected].sprite;
          this.ring.lineStyle(2,0xffe08a,1).strokeEllipse(s.x,s.y+1,17,7);
          if(showPaths) {
            const a=snapshot.world.agents[selected];
            this.paths.lineStyle(2,0xffe19a,.9).beginPath().moveTo(s.x,s.y);
            for(const p of a.path) this.paths.lineTo(p[0],p[1]);
            this.paths.strokePath();
          }
        }
      }
    }
    const game=new Phaser.Game({
      type:Phaser.AUTO,parent:host.current,width:host.current.clientWidth,height:host.current.clientHeight,
      backgroundColor:'#75a456',pixelArt:true,roundPixels:true,antialias:false,
      scale:{mode:Phaser.Scale.RESIZE,autoCenter:Phaser.Scale.CENTER_BOTH},scene:Scene,
      input:{mouse:{preventDefaultWheel:true}},
    });
    return () => { sceneRef.current=null; game.destroy(true); };
  }, []);
  return <div ref={host} className="phaser-host" aria-label="Interactive pixel art village map" />;
});
