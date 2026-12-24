import React, { useEffect, useRef, useState } from 'react';
import type { EventRecord, Profile } from './types';

type Page = {items:EventRecord[];has_more:boolean;event_types:string[]};

export function TimelinePanel({profiles,latest}:{profiles:Profile[];latest?:number}) {
  const [agent,setAgent]=useState('');const [kind,setKind]=useState('');const [query,setQuery]=useState('');
  const [items,setItems]=useState<EventRecord[]>([]);const [types,setTypes]=useState<string[]>([]);
  const [more,setMore]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  const filterKey=JSON.stringify([agent,kind,query.trim()]);const currentKey=useRef('');const loadedMore=useRef(false);
  const lastFetch=useRef(0);
  const params=()=>{const p=new URLSearchParams({limit:'40',q:query.trim()});if(agent)p.set('agent_id',agent);if(kind)p.set('event_type',kind);return p;};
  useEffect(()=>{
    const changed=currentKey.current!==filterKey;
    if(changed){currentKey.current=filterKey;loadedMore.current=false;setItems([]);setMore(false);}
    const controller=new AbortController();setError('');
    const timer=window.setTimeout(async()=>{
      lastFetch.current=Date.now();
      setBusy(true);
      try{const r=await fetch(`/api/world/timeline?${params()}`,{signal:controller.signal});if(!r.ok)throw new Error();const page=await r.json() as Page;
        if(controller.signal.aborted)return;
        setTypes(page.event_types);setItems(old=>{
          if(!loadedMore.current)return page.items;
          const merged=new Map([...old,...page.items].map(e=>[e.id,e]));return [...merged.values()].sort((a,b)=>b.id-a.id);
        });
        if(!loadedMore.current)setMore(page.has_more);
      }catch{if(!controller.signal.aborted)setError('Could not load the timeline.');}
      finally{if(!controller.signal.aborted)setBusy(false);}
    },changed?200:Math.max(200,3000-(Date.now()-lastFetch.current)));
    return ()=>{controller.abort();window.clearTimeout(timer);};
  // The newest event refreshes the first page while preserving older loaded pages.
  },[filterKey,latest]);
  const loadMore=async()=>{
    const last=items[items.length-1];if(!last)return;setBusy(true);setError('');const key=filterKey;
    try{const p=params();p.set('before_id',String(last.id));const r=await fetch(`/api/world/timeline?${p}`);if(!r.ok)throw new Error();const page=await r.json() as Page;
      if(currentKey.current!==key)return;loadedMore.current=true;
      setItems(old=>[...new Map([...old,...page.items].map(e=>[e.id,e])).values()].sort((a,b)=>b.id-a.id));setMore(page.has_more);
    }catch{if(currentKey.current===key)setError('Could not load older events.');}finally{setBusy(false);}
  };
  return <section className="timeline-panel" aria-label="Activity timeline"><div className="eyebrow">World history</div><h2>Activity timeline</h2>
    <p className="subtle">Recorded events update as the world runs.</p>
    <div className="dashboard-filters"><label>Agent<select value={agent} onChange={e=>setAgent(e.target.value)}><option value="">All agents</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Event type<select value={kind} onChange={e=>setKind(e.target.value)}><option value="">All events</option>{types.map(t=><option key={t} value={t}>{t.replace(/_/g,' ')}</option>)}</select></label>
      <label>Search events<input value={query} maxLength={200} onChange={e=>setQuery(e.target.value)} placeholder="Search timeline…"/></label></div>
    {error&&<p role="alert">{error}</p>}
    <div className="timeline-list">{items.map(e=><article className="timeline-entry" key={e.id}><small>{new Date(e.created_at).toLocaleString()}</small>
      <strong>{e.agent_name||e.agent_id||'System'} · {(e.event_type||'event').replace(/_/g,' ')}</strong><p>{e.detail}</p></article>)}</div>
    {!items.length&&!busy&&<p className="empty">No matching events.</p>}
    {more&&<button className="more-button" disabled={busy} onClick={loadMore}>Load older events</button>}
    {busy&&<p className="subtle" role="status">Loading events…</p>}
  </section>;
}
