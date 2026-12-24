import React, { useEffect, useMemo, useState } from 'react';
import type { Budget, BudgetLimits, Profile } from './types';

type Task = {id:number; title:string; description:string; status:string; assignee_id:string|null; dependencies:number[]; blocked_by:number[]; completion_report:string|null; turns:number};
async function send(path:string, method:string, body?:object) {
  const r=await fetch(path,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
  const data=await r.json();if(!r.ok)throw new Error(typeof data.detail==='string'?data.detail:'Request failed.');return data;
}

export function TaskPanel({profiles,revision,budget,running}:{profiles:Profile[];revision?:string;budget?:Budget;running:boolean}) {
  const [tasks,setTasks]=useState<Task[]>([]);const [filter,setFilter]=useState('all');const [error,setError]=useState('');
  const [agentFilter,setAgentFilter]=useState('');const [query,setQuery]=useState('');
  const [refresh,setRefresh]=useState(0);const [creating,setCreating]=useState(false);const [showBudget,setShowBudget]=useState(false);
  const [title,setTitle]=useState('');const [description,setDescription]=useState('');const [assignee,setAssignee]=useState('');
  const [deps,setDeps]=useState<number[]>([]);const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let cancelled=false;const timer=window.setTimeout(()=>{
      fetch('/api/tasks').then(async r=>{if(!r.ok)throw new Error();return r.json();})
        .then(data=>{if(!cancelled)setTasks(data.tasks);}).catch(()=>{if(!cancelled)setError('Could not load tasks.');});
    },200);
    return ()=>{cancelled=true;window.clearTimeout(timer);};
  },[revision,refresh]);
  const name=(id:string|null)=>profiles.find(p=>p.id===id)?.name??id??'Unassigned';
  const submit=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError('');try{
    await send('/api/tasks','POST',{title,description,assignee_id:assignee||null,dependencies:deps});
    setTitle('');setDescription('');setAssignee('');setDeps([]);setCreating(false);setRefresh(v=>v+1);
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}};
  const control=async(id:number,action:string)=>{setError('');try{await send(`/api/tasks/${id}`,'PATCH',{action});setRefresh(v=>v+1);}catch(e){setError((e as Error).message);}};
  const shown=useMemo(()=>tasks.filter(t=>(filter==='all'||(filter==='blocked'?t.blocked_by.length>0&&t.status==='proposed':t.status===filter))
    &&(!agentFilter||t.assignee_id===agentFilter)&&(!query.trim()||`${t.title} ${t.description} ${t.completion_report??''}`.toLowerCase().includes(query.trim().toLowerCase()))),[tasks,filter,agentFilter,query]);
  return <div className="task-panel"><div className="eyebrow">Collaboration</div><h2>Task board</h2>
    <p className="subtle">The orchestrator assigns eligible proposals and agents report simulated results.</p>
    <div className="memory-tools"><button onClick={()=>setCreating(v=>!v)}>{creating?'Cancel':'Propose task'}</button>
      <button onClick={()=>setShowBudget(v=>!v)}>{showBudget?'Hide budget':'Run budget'}</button></div>
    {budget&&<p className="subtle">{budget.usage.cycles} / {budget.limits.max_cycles} cycles · {budget.usage.actions} / {budget.limits.max_actions} actions</p>}
    {budget?.usage.stop_reason&&<p role="alert">{budget.usage.stop_reason} Update or reset the budget to continue.</p>}
    {showBudget&&budget&&<BudgetEditor budget={budget} running={running} onError={setError} onChange={()=>setRefresh(v=>v+1)}/>}
    {creating&&<form className="profile-editor task-form" onSubmit={submit}>
      <label>Title<input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <label>Description<textarea required maxLength={1000} value={description} onChange={e=>setDescription(e.target.value)}/></label>
      <label>Preferred agent<select value={assignee} onChange={e=>setAssignee(e.target.value)}><option value="">Automatic assignment</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Dependencies<select multiple value={deps.map(String)} onChange={e=>setDeps(Array.from(e.target.selectedOptions,o=>Number(o.value)))}>
        {tasks.filter(t=>!['failed','cancelled'].includes(t.status)).map(t=><option key={t.id} value={t.id}>#{t.id} {t.title}</option>)}</select></label>
      <small className="subtle">Use Ctrl to select multiple dependencies on Windows.</small>
      <div className="editor-actions"><button disabled={busy}>Submit proposal</button></div>
    </form>}
    <select className="memory-search task-filter" aria-label="Filter tasks" value={filter} onChange={e=>setFilter(e.target.value)}>
      {['all','proposed','blocked','ready','in_progress','completed','failed','cancelled'].map(s=><option key={s} value={s}>{s.replace('_',' ')}</option>)}
    </select>
    <div className="dashboard-filters"><label>Assigned agent<select value={agentFilter} onChange={e=>setAgentFilter(e.target.value)}><option value="">All agents</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Search tasks<input value={query} maxLength={200} onChange={e=>setQuery(e.target.value)} placeholder="Search tasks…"/></label></div>
    {error&&<p role="alert">{error}</p>}
    {shown.map(t=><article className="memory-card" key={t.id}><small>#{t.id} · {t.status.replace('_',' ')}</small><strong>{t.title}</strong><p>{t.description}</p>
      <small>Assigned to {name(t.assignee_id)}</small>{t.dependencies.length>0&&<small>Depends on {t.dependencies.map(id=>`#${id}`).join(', ')}</small>}
      {t.blocked_by.length>0&&t.status==='proposed'&&<small>Waiting for {t.blocked_by.map(id=>`#${id}`).join(', ')}</small>}
      {t.completion_report&&<p className="task-report">Report: {t.completion_report}</p>}
      {['proposed','ready','in_progress'].includes(t.status)&&<button className="memory-delete" onClick={()=>control(t.id,'cancel')}>Cancel task</button>}
      {t.status==='failed'&&<button className="memory-delete" onClick={()=>control(t.id,'retry')}>Retry task</button>}
    </article>)}
    {!shown.length&&<p className="empty">No matching tasks.</p>}
  </div>;
}

function BudgetEditor({budget,running,onError,onChange}:{budget:Budget;running:boolean;onError:(s:string)=>void;onChange:()=>void}) {
  const [draft,setDraft]=useState<BudgetLimits>(budget.limits);const [confirm,setConfirm]=useState(false);
  const limitsKey=JSON.stringify(budget.limits);
  useEffect(()=>{setDraft(JSON.parse(limitsKey));},[limitsKey]);
  const labels: [keyof BudgetLimits,string][]=[['max_cycles','Maximum cycles'],['max_actions','Maximum total actions'],
    ['max_actions_per_cycle','Actions per cycle'],['max_tokens','Maximum tokens'],['max_cost_usd','Cost limit USD (0 disables)'],
    ['input_usd_per_million','Input USD / million tokens'],['output_usd_per_million','Output USD / million tokens']];
  const save=async(e:React.FormEvent)=>{e.preventDefault();onError('');try{await send('/api/budget','PUT',draft);onChange();}catch(e){onError((e as Error).message);}};
  const reset=async()=>{onError('');try{await send('/api/budget/reset','POST');setConfirm(false);onChange();}catch(e){onError((e as Error).message);}};
  const u=budget.usage;
  return <div className="budget-editor"><p className="subtle">Tokens used {u.input_tokens+u.output_tokens}. Estimated cost ${u.cost_usd.toFixed(4)}{!budget.limits.input_usd_per_million?' (rates not set)':''}.</p>
    {running&&<p className="subtle">Pause ECHO to edit limits or reset the budget.</p>}
    <form className="profile-editor" onSubmit={save}>{labels.map(([key,label])=><label key={key}>{label}
      <input type="number" min={key.startsWith('max_')&&!['max_cost_usd'].includes(key)?1:0} step={key.includes('usd')?'any':'1'} required disabled={running} value={draft[key]} onChange={e=>setDraft({...draft,[key]:Number(e.target.value)})}/></label>)}
      <div className="editor-actions"><button disabled={running}>Save limits</button></div></form>
    {confirm?<div className="memory-tools"><button disabled={running} onClick={reset}>Confirm reset</button><button onClick={()=>setConfirm(false)}>Cancel</button></div>:
      <button className="memory-delete" disabled={running} onClick={()=>setConfirm(true)}>Reset run usage</button>}
  </div>;
}
