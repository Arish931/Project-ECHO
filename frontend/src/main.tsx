import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { WorldView, type WorldHandle } from './world/WorldView';
import { MemoryPanel } from './MemoryPanel';
import { TaskPanel } from './TaskPanel';
import { TimelinePanel } from './TimelinePanel';
import { AgentDrawer } from './AgentDrawer';
import { ExperimentLab } from './ExperimentLab';
import { useWorld as useDashboardWorld } from './useWorld';
import { drawCharacter, drawWorld } from './world/art';
import layout from './world/map.json';
import type { Message, Profile, Snapshot } from './types';
import './style.css';

type IconName = 'play'|'pause'|'plus'|'minus'|'focus'|'layers'|'bell'|'close'|'search'|'send'|'pin'|'follow'|'users'|'chat'|'clock'|'map'|'route'|'chevron';
const icons: Record<IconName, React.ReactNode> = {
  play:<path d="m8 5 11 7-11 7z"/>, pause:<><path d="M8 5v14M16 5v14"/></>, plus:<path d="M12 5v14M5 12h14"/>, minus:<path d="M5 12h14"/>,
  focus:<><path d="M9 3H3v6M15 3h6v6M3 15v6h6M21 15v6h-6"/><circle cx="12" cy="12" r="3"/></>,
  layers:<><path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/></>,
  bell:<><path d="M6 16h12l-2-3V9a4 4 0 0 0-8 0v4zM10 19h4"/></>, close:<path d="m6 6 12 12M18 6 6 18"/>,
  search:<><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></>, send:<><path d="m3 4 18 8-18 8 4-8zM7 12h14"/></>,
  pin:<><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/></>,
  follow:<><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3"/></>,
  users:<><circle cx="9" cy="8" r="3"/><path d="M3 19c0-4 2-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M17 13c3 0 4 2 4 5"/></>,
  chat:<path d="M4 5h16v12H9l-5 4z"/>, clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/></>,
  map:<><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15"/></>,
  route:<><circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 18h6c5 0 5-6 0-6H9c-4 0-4-6 0-6h8"/></>,
  chevron:<path d="m9 6 6 6-6 6"/>,
};
function Icon({ name, size=17 }: { name: IconName; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={name==='play'?'currentColor':'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{icons[name]}</svg>;
}
function Avatar({ id, size=42 }: { id: string; size?: number }) {
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{ const c=ref.current?.getContext('2d'); if(c) { c.clearRect(0,0,20,28); c.imageSmoothingEnabled=false; c.drawImage(drawCharacter(id),0,0); } },[id]);
  return <span className="avatar-frame" style={{width:size,height:size}}><canvas ref={ref} width={20} height={28}/></span>;
}
function MiniMap({ snapshot, onCenter }: { snapshot: Snapshot | null; onCenter: (x:number,y:number)=>void }) {
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const c=ref.current?.getContext('2d'); if(!c) return;
    const w=192,h=141,s=w/layout.width; c.imageSmoothingEnabled=false;
    c.fillStyle='#74a454'; c.fillRect(0,0,w,h);
    for(const r of layout.roads) { c.fillStyle='#c28d58'; c.fillRect(r.x*s,r.y*s,r.w*s,r.h*s); }
    for(const site of layout.sites) { c.fillStyle=site.kind==='park'||site.kind==='garden'?'#518b49':'#d9bc84'; c.fillRect(site.x*s,site.y*s,site.w*s,site.h*s); }
    for(const a of Object.values(snapshot?.world.agents??{})) { c.fillStyle='#fff4bf'; c.fillRect(a.x*s-1,a.y*s-1,3,3); }
  },[snapshot]);
  return <button className="minimap" title="Click to move the map view" aria-label="Move map view using the village overview" onClick={e=>{
    const r=e.currentTarget.getBoundingClientRect(); onCenter((e.clientX-r.left)/r.width*layout.width,(e.clientY-r.top)/r.height*layout.height);
  }}><canvas ref={ref} width={192} height={141}/><span>Village map</span></button>;
}
function SitePreview({ id }: { id: string }) {
  const ref=useRef<HTMLCanvasElement>(null); const site=layout.sites.find(s=>s.id===id)!;
  useEffect(()=>{
    const c=ref.current?.getContext('2d'); if(!c) return;
    c.imageSmoothingEnabled=false; c.clearRect(0,0,site.w,site.h);
    c.drawImage(drawWorld(),site.x,site.y,site.w,site.h,0,0,site.w,site.h);
  },[site]);
  const names: Record<string,string>={bed:'Bedroom',kitchen:'Kitchen',table:'Dining or work area',sofa:'Living area',books:'Bookshelves',labbench:'Experiment bench',computer:'Computer desk',plant:'Plants',stall:'Market stall',pond:'Pond',flowerbed:'Garden bed',bench:'Seating',nightstand:'Bedside table',tree:'Trees',partition:'Room divider'};
  return <div className="site-preview"><canvas ref={ref} width={site.w} height={site.h}/><h3>Rooms and features</h3><div className="chip-list">{[...new Set(site.fixtures.map(f=>names[f.kind]??f.kind))].map(n=><span className="chip" key={n}>{n}</span>)}</div></div>;
}
function stamp(value: string) {
  const d=new Date(value); return Number.isNaN(d.getTime())?'':d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
}
async function post(path: string, body?: object) {
  const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
  const data=await response.json(); if(!response.ok) throw new Error(typeof data.detail==='string'?data.detail:'Request failed'); return data;
}
type Tab = 'Identity'|'Memory'|'Agents'|'Tasks'|'Timeline';
function App() {
  const {snapshot,connected,connection}=useDashboardWorld(); const worldRef=useRef<WorldHandle>(null);
  const [selected,setSelected]=useState<string|null>('A01'); const [siteId,setSiteId]=useState<string|null>(null);
  const [tab,setTab]=useState<Tab>('Identity'); const [follow,setFollow]=useState(false); const [paths,setPaths]=useState(false);
  const [eventsOpen,setEventsOpen]=useState(false); const [chatTarget,setChatTarget]=useState('all');
  const [search,setSearch]=useState(''); const [draft,setDraft]=useState(''); const [error,setError]=useState('');
  const [filtered,setFiltered]=useState<Message[]|null>(null); const [older,setOlder]=useState<Message[]>([]);
  const [busy,setBusy]=useState(false); const chatFeed=useRef<HTMLDivElement>(null);
  const [drawer,setDrawer]=useState(false);
  const [lab,setLab]=useState(false);
  const profile=snapshot?.profiles.find(p=>p.id===selected); const actor=selected?snapshot?.world.agents[selected]:null;
  const site=layout.sites.find(s=>s.id===siteId);
  const name=(id: string|null|undefined)=>snapshot?.profiles.find(p=>p.id===id)?.name??(id==='HUMAN'?'You':id??'Everyone');
  const selectAgent=(id:string)=>{ setSelected(id);setSiteId(null);setTab('Identity');setFollow(false);worldRef.current?.follow(null); };
  const selectSite=(id:string)=>{setSiteId(id);setSelected(null);setTab('Agents');setFollow(false);worldRef.current?.follow(null);};
  const action=async(path:string,body?:object)=>{try {setError('');setBusy(true);await post(path,body);} catch(e) {setError((e as Error).message);} finally {setBusy(false);} };
  useEffect(()=>{setOlder([]);},[chatTarget,search]);
  useEffect(()=>{
    if(chatTarget==='all'&&!search.trim()) {setFiltered(null);return;}
    setFiltered([]);
    let cancelled=false;
    const timer=window.setTimeout(()=>{
      const params=new URLSearchParams({q:search.trim(),limit:'80'});
      if(chatTarget!=='all') params.set('agent_id',chatTarget);
      fetch(`/api/world/messages?${params}`).then(r=>r.json()).then(data=>{if(!cancelled&&Array.isArray(data))setFiltered(data);}).catch(()=>{});
    },250);
    return ()=>{cancelled=true;window.clearTimeout(timer);};
  },[chatTarget,search]);
  const loadEarlier=async()=>{
    const base=filtered??snapshot?.messages??[]; const last=older[older.length-1]??base[base.length-1]; if(!last)return;
    const params=new URLSearchParams({before_id:String(last.id),limit:'80',q:search.trim()});
    if(chatTarget!=='all')params.set('agent_id',chatTarget);
    try {const r=await fetch(`/api/world/messages?${params}`);const data=await r.json();if(Array.isArray(data))setOlder(old=>[...old,...data]);}catch {setError('Could not load earlier messages.');}
  };
  const chatMessages=useMemo(()=>{
    const q=search.trim().toLowerCase();
    const messages=[...(snapshot?.messages??[]),...(filtered??[]),...older];
    const unique=[...new Map(messages.map(m=>[m.id,m])).values()].sort((a,b)=>b.id-a.id);
    return unique.reverse().filter(m=>(chatTarget==='all'||m.agent_id===chatTarget||m.recipient_id===chatTarget)&&(!q||`${m.agent_name} ${m.content} ${m.recipient_id??''}`.toLowerCase().includes(q)));
  },[snapshot?.messages,filtered,older,chatTarget,search]);
  const newest=chatMessages[chatMessages.length-1]?.id;
  useEffect(()=>{ if(chatFeed.current) chatFeed.current.scrollTop=chatFeed.current.scrollHeight; },[newest,chatTarget]);
  const send=async(e:React.FormEvent)=>{e.preventDefault();if(!draft.trim())return;try {await post('/api/message',{content:draft.trim(),recipient_id:chatTarget==='all'?null:chatTarget});setDraft('');setError('');}catch(e){setError((e as Error).message);} };
  const toggleFollow=()=>{ if(!selected)return;const next=!follow;setFollow(next);worldRef.current?.follow(next?selected:null); };
  const recentFor=(id:string):Message|undefined=>snapshot?.messages.find(m=>m.agent_id===id||m.recipient_id===id);
  return <div className="app-shell">
    <header className="app-header">
      <div className="brand flex items-center"><span className="brand-mark" aria-hidden="true"><i/><i/><i/><i/><i/><i/><i/><i/><i/></span><div><strong>Project ECHO</strong><small>Civilization observatory</small></div></div>
      <div className="header-right"><span className="district"><Icon name="map" size={15}/> Willow District</span>{snapshot&&<span className="mode-label">{snapshot.mode}</span>}<span role="status" className={`connection ${connected?'online':''}`}><i/> {connection==='live'?'Live':connection==='polling'?'Polling':connection==='offline'?'Offline':'Connecting'}</span></div>
    </header>
    <main className="workspace">
      <section className="world-panel" aria-label="Village world">
        <div className="world-bar">
          <div className="play-controls"><button className={snapshot?.running?'selected-control':''} disabled={!connected||busy} onClick={()=>action('/api/start')} title="Play simulation"><Icon name="play"/> <span>Play</span></button><button className={!snapshot?.running?'selected-control':''} disabled={!connected||busy} onClick={()=>action('/api/pause')} title="Pause simulation"><Icon name="pause"/> <span>Pause</span></button></div>
          <div className="speed-controls" aria-label="Simulation speed">{[1,2,5,10].map(s=><button key={s} className={snapshot?.world.speed===s?'active':''} disabled={!connected} onClick={()=>action('/api/world/speed',{speed:s})}>{s}×</button>)}</div>
          <div className="world-clock"><Icon name="clock" size={16}/><span>Day {snapshot?.world.day??'—'} <b>{snapshot?.world.time??'--:--'}</b></span></div>
          <div className="population" title="Population and active agents"><Icon name="users" size={16}/><span>{snapshot?.profiles.length??0} agents · {snapshot?.running?snapshot.profiles.length:0} active</span></div>
          <button className="more-button" onClick={()=>{setSiteId(null);setTab('Tasks');}}>Tasks</button>
          <button className="more-button" onClick={()=>{setSiteId(null);setTab('Timeline');}}>Timeline</button>
          <button className="more-button" onClick={()=>setLab(true)}>Experiments</button>
          <div className="event-wrap"><button className="icon-button" title="World notifications" aria-label="World notifications" onClick={()=>setEventsOpen(v=>!v)}><Icon name="bell"/></button>
            {eventsOpen&&<div className="event-popover"><strong>World activity</strong>{(snapshot?.events??[]).slice(0,12).map(e=><div key={e.id}><small>{stamp(e.created_at)}</small>{e.detail}</div>)}{!snapshot?.events.length&&<p>No events yet.</p>}</div>}
          </div>
        </div>
        <div className="world-stage">
          <WorldView ref={worldRef} snapshot={snapshot} selected={selected} showPaths={paths} onAgent={selectAgent} onSite={selectSite} onPan={()=>setFollow(false)}/>
          {!connected&&<div className="connection-note">Connecting to the ECHO world…</div>}
          <div className="map-bottom"><MiniMap snapshot={snapshot} onCenter={(x,y)=>{setFollow(false);worldRef.current?.center(x,y);}}/>
            <div className="map-tools"><button title="Zoom out" aria-label="Zoom out" onClick={()=>worldRef.current?.zoom(1/1.2)}><Icon name="minus"/></button><button title="Zoom in" aria-label="Zoom in" onClick={()=>worldRef.current?.zoom(1.2)}><Icon name="plus"/></button><button title="Reset map view" aria-label="Reset map view" onClick={()=>{setFollow(false);worldRef.current?.reset();}}><Icon name="focus"/></button><button className={paths?'active':''} title="Show selected agent path" aria-label="Toggle movement paths" onClick={()=>setPaths(v=>!v)}><Icon name="route"/></button></div>
          </div>
          <div className="map-hint">Drag to pan · Scroll to zoom</div>
        </div>
      </section>
      <aside className="sidebar">
        <div className="side-head"><div className="side-title">{tab==='Tasks'||tab==='Timeline'?<span className="side-symbol"><Icon name="layers" size={21}/></span>:profile&&!site?<Avatar id={profile.id} size={38}/>:<span className="side-symbol"><Icon name="map" size={21}/></span>}<div><strong>{tab==='Tasks'?'Task workspace':tab==='Timeline'?'World timeline':site?.name??profile?.name??'Village directory'}</strong><small>{tab==='Tasks'?'Collaboration':tab==='Timeline'?'Activity history':site?'Building inspection':profile&&actor?actor.activity:'Agent directory'}</small></div></div>
          {(selected||siteId)&&<button className="close-side" aria-label="Close profile" onClick={()=>{setSelected(null);setSiteId(null);setTab('Agents');setFollow(false);worldRef.current?.follow(null);}}><Icon name="close" size={16}/></button>}
        </div>
        {!site&&<nav className="tabs" aria-label="Workspace information">{(['Identity','Memory','Agents','Tasks','Timeline'] as Tab[]).map(t=><button key={t} aria-pressed={tab===t} className={tab===t?'active':''} onClick={()=>setTab(t)}>{t}</button>)}</nav>}
        <div className="side-content">
          {site?<><div className="eyebrow">Village location</div><h2>{site.name}</h2><p className="subtle">{site.kind==='home'?'Residential building':site.kind==='park'||site.kind==='garden'?'Outdoor gathering space':'Community building'}</p><SitePreview id={site.id}/><h3>Agents here</h3>{Object.entries(snapshot?.world.agents??{}).filter(([,a])=>a.location===site.name).map(([id])=><button className="inline-agent" key={id} onClick={()=>selectAgent(id)}><Avatar id={id} size={29}/>{name(id)}<Icon name="chevron" size={14}/></button>)}{!Object.values(snapshot?.world.agents??{}).some(a=>a.location===site.name)&&<p className="subtle">No agents currently here.</p>}</>:
          tab==='Identity'&&profile&&actor?<Identity key={profile.id} profile={profile} actor={actor} objective={snapshot?.objective??''} follow={follow} onDetails={()=>setDrawer(true)} onFollow={toggleFollow} onLocate={()=>{worldRef.current?.center(actor.x,actor.y);setFollow(false);}}/>:
          tab==='Timeline'?<TimelinePanel profiles={snapshot?.profiles??[]} latest={snapshot?.events[0]?.id}/>:
          tab==='Tasks'?<TaskPanel profiles={snapshot?.profiles??[]} revision={snapshot?.task_revision} budget={snapshot?.budget} running={snapshot?.running??false}/>:
          tab==='Memory'&&profile?<MemoryPanel key={profile.id} agentId={profile.id} agentName={profile.name} revision={snapshot?.memory_revision}/>:
          <><div className="eyebrow">Population</div><h2>Agents <span className="count">{snapshot?.profiles.length??0}</span></h2><div className="contacts">{snapshot?.profiles.map(p=><button className="contact" key={p.id} onClick={()=>selectAgent(p.id)}><Avatar id={p.id} size={36}/><span><strong>{p.name}</strong><small>{snapshot.world.agents[p.id]?.activity??'Idle'}</small><small className="contact-preview">{recentFor(p.id)?.content??'No recent messages'}</small></span><Icon name="chevron" size={14}/></button>)}</div></>}
        </div>
        <section className="chat-section">
          <div className="chat-heading"><div><div className="eyebrow">Communication</div><h2><Icon name="chat" size={17}/> Live chat</h2></div><span className="live-dot" title={connected?'Live connection':'Disconnected'}/></div>
          <div className="chat-filters"><select aria-label="Conversation contact" value={chatTarget} onChange={e=>setChatTarget(e.target.value)}><option value="all">All conversations</option>{snapshot?.profiles.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><div className="search"><Icon name="search" size={14}/><input aria-label="Search conversations" placeholder="Search" value={search} onChange={e=>setSearch(e.target.value)}/></div></div>
          <div className="chat-feed" ref={chatFeed}>{chatMessages.length>0&&<button className="more-button" onClick={loadEarlier}>Load earlier messages</button>}{chatMessages.map(m=><div className="chat-message" key={m.id}><div><strong>{m.agent_name}</strong><time>{stamp(m.created_at)}</time></div>{m.recipient_id&&<small>To {name(m.recipient_id)}{m.source==='world'?' · World interaction':''}{m.reply_to_id?` · Reply to #${m.reply_to_id}`:''}</small>}<p>{m.content}</p></div>)}{!chatMessages.length&&<p className="empty">{search?'No matching messages.':'Conversations will appear here.'}</p>}</div>
          {snapshot?.profiles.some(p=>p.status==='thinking')&&<div className="typing">{snapshot.profiles.filter(p=>p.status==='thinking').map(p=>p.name).join(', ')} is working…</div>}
          <form className="compose" onSubmit={send}><input value={draft} maxLength={1000} onChange={e=>setDraft(e.target.value)} placeholder={chatTarget==='all'?'Message everyone…':`Message ${name(chatTarget)}…`} aria-label="Message text"/><button disabled={!connected||!draft.trim()} title="Send message" aria-label="Send message"><Icon name="send" size={16}/></button></form>
        </section>
      </aside>
    </main>
    {error&&<div role="alert" className="toast">{error}<button onClick={()=>setError('')} aria-label="Dismiss"><Icon name="close" size={14}/></button></div>}
    {drawer&&profile&&actor&&<AgentDrawer profile={profile} actor={actor} messages={snapshot?.messages??[]} onClose={()=>setDrawer(false)} onMemory={()=>{setDrawer(false);setTab('Memory');}}/>}
    {lab&&<ExperimentLab running={snapshot?.running??false} active={snapshot?.experiment_active??false} revision={snapshot?.experiment_revision} onClose={()=>setLab(false)}/>}
  </div>;
}
function Identity({profile,actor,objective,follow,onFollow,onLocate,onDetails}:{profile:Profile;actor:NonNullable<Snapshot['world']['agents'][string]>;objective:string;follow:boolean;onFollow:()=>void;onLocate:()=>void;onDetails:()=>void}) {
  const [editing,setEditing]=useState(false);
  if(editing) return <ProfileEditor profile={profile} onDone={()=>setEditing(false)}/>;
  return <><div className="eyebrow">Agent identity</div><h2>{profile.name}</h2><div className="location-line"><Icon name="pin" size={14}/>{actor.location}</div>
    <div className="detail-actions"><button onClick={onLocate}><Icon name="focus" size={14}/> Locate</button><button className={follow?'active':''} onClick={onFollow}><Icon name="follow" size={14}/> {follow?'Following':'Follow'}</button><button onClick={onDetails}>Details</button><button onClick={()=>setEditing(true)}>Edit profile</button></div>
    <div className="detail-block"><h3>Personality</h3><p>{profile.personality}</p></div>
    <div className="detail-block"><h3>Background</h3><p>{profile.background??profile.description}</p></div>
    <div className="detail-block"><h3>Individual goal</h3><p>{profile.goal??profile.description}</p></div>
    <div className="detail-block"><h3>Shared objective</h3><p>{objective}</p></div>
    <div className="detail-block"><h3>Skills</h3><div className="chip-list">{(profile.skills??[]).map(s=><span className="chip" key={s}>{s}</span>)}</div></div>
    <div className="detail-block"><h3>Activity</h3><p>{actor.activity}</p></div>
    {actor.task&&<div className="detail-block"><h3>Current work</h3><p>{actor.task}</p></div>}
  </>;
}
function ProfileEditor({profile,onDone}:{profile:Profile;onDone:()=>void}) {
  const [draft,setDraft]=useState({name:profile.name,role:profile.role,description:profile.description,
    personality:profile.personality,background:profile.background??profile.description,goal:profile.goal??profile.description,
    skills:(profile.skills??[]).join(', ')});
  const [error,setError]=useState(''); const [saving,setSaving]=useState(false);
  const save=async(e:React.FormEvent)=>{e.preventDefault();setSaving(true);try {
    const response=await fetch(`/api/agents/${profile.id}/profile`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({...draft,skills:draft.skills.split(',').map(s=>s.trim()).filter(Boolean)})});
    if(!response.ok){const data=await response.json();throw new Error(typeof data.detail==='string'?data.detail:'Could not save profile.');}onDone();
  }catch(e){setError((e as Error).message);}finally{setSaving(false);}};
  const fields: [keyof typeof draft,string][]=[['name','Name'],['role','Role'],['description','Responsibilities'],['personality','Personality'],['background','Background'],['goal','Individual goal'],['skills','Skills, separated by commas']];
  return <form className="profile-editor" onSubmit={save}><div className="eyebrow">Agent configuration</div><h2>Edit profile</h2>
    {fields.map(([key,label])=><label key={key}>{label}{key==='name'||key==='role'||key==='skills'?
      <input required={key!=='skills'} value={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.value})}/>:
      <textarea required value={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.value})}/>}</label>)}
    {error&&<p role="alert">{error}</p>}<div className="editor-actions"><button type="submit" disabled={saving}>{saving?'Saving…':'Save profile'}</button><button type="button" onClick={onDone}>Cancel</button></div>
  </form>;
}
createRoot(document.getElementById('root')!).render(<App/>);
