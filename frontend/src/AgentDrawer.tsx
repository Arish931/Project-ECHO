import React, { useEffect, useRef } from 'react';
import type { Profile, WorldAgent, Message } from './types';

export function AgentDrawer({profile,actor,messages,onClose,onMemory}:{profile:Profile;actor:WorldAgent;messages:Message[];onClose:()=>void;onMemory:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=dialog.current;const previous=document.activeElement as HTMLElement|null;
    el?.showModal();
    return ()=>{el?.close();if(previous?.isConnected)previous.focus();};
  },[]);
  const recent=messages.filter(m=>m.agent_id===profile.id||m.recipient_id===profile.id).slice(0,5);
  return <dialog ref={dialog} className="agent-drawer" aria-labelledby="drawer-title" onCancel={e=>{e.preventDefault();onClose();}}>
    <div className="drawer-header"><div><div className="eyebrow">Agent details</div><h2 id="drawer-title">{profile.name}</h2></div>
      <button className="drawer-close" autoFocus onClick={onClose} aria-label="Close agent details">×</button></div>
    <div className="drawer-body"><p className="subtle">{profile.role} · {actor.location}</p>
      {[['Activity',actor.activity],['Personality',profile.personality],['Background',profile.background??profile.description],['Goal',profile.goal??profile.description]].map(([label,value])=>
        <section className="detail-block" key={label}><h3>{label}</h3><p>{value}</p></section>)}
      <section className="detail-block"><h3>Skills</h3><div className="chip-list">{(profile.skills??[]).map((s,i)=><span className="chip" key={`${s}${i}`}>{s}</span>)}</div></section>
      <section className="detail-block"><h3>Recent conversations</h3>{recent.map(m=><div className="timeline-entry" key={m.id}><small>{new Date(m.created_at).toLocaleString()}</small><strong>{m.agent_name}</strong><p>{m.content}</p></div>)}
        {!recent.length&&<p className="subtle">No recent conversations.</p>}</section>
      <button className="more-button" onClick={onMemory}>Open memory library</button>
    </div>
  </dialog>;
}
