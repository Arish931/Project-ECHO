import React, { useEffect, useMemo, useState } from 'react';

type Memory = { id:number; owner_id:string|null; title:string; content:string; source:string; tags:string[]; created_at:string };
type Page = { items:Memory[]; has_more:boolean };

export function MemoryPanel({ agentId, agentName, revision }: { agentId:string; agentName:string; revision?:string }) {
  const [scope,setScope]=useState<'agent'|'shared'>('agent');
  const [query,setQuery]=useState('');
  const [items,setItems]=useState<Memory[]>([]);
  const [more,setMore]=useState(false);
  const [loading,setLoading]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const [editing,setEditing]=useState(false);
  const [title,setTitle]=useState(''); const [content,setContent]=useState(''); const [tags,setTags]=useState('');
  const [deleting,setDeleting]=useState<number|null>(null);
  const [error,setError]=useState('');
  const params=useMemo(()=>{
    const p=new URLSearchParams({scope,q:query.trim()});
    if(scope==='agent')p.set('agent_id',agentId);
    return p.toString();
  },[scope,agentId,query]);
  useEffect(()=>{
    let cancelled=false;
    setLoading(true);setItems([]);setMore(false);setError('');
    const timer=window.setTimeout(()=>{
      fetch(`/api/memories?${params}`).then(async r=>{if(!r.ok)throw new Error();return r.json() as Promise<Page>;})
        .then(page=>{if(!cancelled){setItems(page.items);setMore(page.has_more);}})
        .catch(()=>{if(!cancelled)setError('Could not load memories.');})
        .finally(()=>{if(!cancelled)setLoading(false);});
    },200);
    return ()=>{cancelled=true;window.clearTimeout(timer);};
  },[params,revision,refresh]);
  const loadMore=async()=>{
    setLoading(true);
    try {
      const r=await fetch(`/api/memories?${params}&offset=${items.length}`);
      if(!r.ok)throw new Error();const page=await r.json() as Page;
      setItems(old=>[...old,...page.items.filter(m=>!old.some(x=>x.id===m.id))]);setMore(page.has_more);
    }catch{setError('Could not load older memories.');}finally{setLoading(false);}
  };
  const save=async(e:React.FormEvent)=>{
    e.preventDefault();setError('');
    try{
      const r=await fetch('/api/memories',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({owner_id:scope==='agent'?agentId:null,title,content,tags:tags.split(',').map(t=>t.trim()).filter(Boolean).slice(0,12)})});
      if(!r.ok)throw new Error();setTitle('');setContent('');setTags('');setEditing(false);setRefresh(v=>v+1);
    }catch{setError('Could not save the memory.');}
  };
  const remove=async(id:number)=>{
    try{const r=await fetch(`/api/memories/${id}`,{method:'DELETE'});if(!r.ok)throw new Error();
      setDeleting(null);setRefresh(v=>v+1);
    }catch{setError('Could not delete the memory.');}
  };
  return <div className="memory-panel">
    <div className="eyebrow">Long-term memory</div><h2>Memory library</h2>
    <p className="subtle">Browse saved experiences available to {agentName}.</p>
    <div className="memory-scopes"><button className={scope==='agent'?'active':''} onClick={()=>{setScope('agent');setEditing(false);setDeleting(null);}}>Personal</button>
      <button className={scope==='shared'?'active':''} onClick={()=>{setScope('shared');setEditing(false);setDeleting(null);}}>Shared</button></div>
    <input className="memory-search" aria-label="Search memories" placeholder="Search memories…" value={query} onChange={e=>setQuery(e.target.value)}/>
    <div className="memory-tools"><button onClick={()=>setEditing(v=>!v)}>{editing?'Cancel':'Add memory'}</button>
      <a href={`/api/memories/export?${params}`} download>Export view</a><a href="/api/memories/export" download>Export all</a></div>
    {editing&&<form className="profile-editor" onSubmit={save}>
      <label>Title<input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <label>Memory<textarea required maxLength={4000} value={content} onChange={e=>setContent(e.target.value)}/></label>
      <label>Tags, separated by commas<input maxLength={300} value={tags} onChange={e=>setTags(e.target.value)}/></label>
      <div className="editor-actions"><button type="submit">Save memory</button></div>
    </form>}
    {error&&<p role="alert">{error}</p>}
    {items.map(m=><article className="memory-card" key={m.id}>
      <small>{new Date(m.created_at).toLocaleString()} · {m.source}</small><strong>{m.title}</strong><p>{m.content}</p>
      <div className="chip-list">{m.tags.map((t,i)=><span className="chip" key={`${t}${i}`}>{t}</span>)}</div>
      {deleting===m.id?<div className="memory-tools"><button onClick={()=>remove(m.id)}>Confirm delete</button><button onClick={()=>setDeleting(null)}>Cancel</button></div>:
        <button className="memory-delete" onClick={()=>setDeleting(m.id)}>Delete memory</button>}
    </article>)}
    {!items.length&&!loading&&<p className="empty">No matching memories.</p>}
    {loading&&<p className="empty">Loading memories…</p>}
    {more&&<button className="more-button" disabled={loading} onClick={loadMore}>Load older memories</button>}
    <p className="subtle memory-note">Deleting a memory removes it from recall and exports. Original chat and activity records remain.</p>
  </div>;
}
