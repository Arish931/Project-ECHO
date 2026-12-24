import React, { useEffect, useRef, useState } from 'react';

type Mode='single'|'independent'|'collaborative';
type Config={mode:Mode;rounds:number;seed:number;temperature:number;max_tokens:number;max_cost_usd:number;input_usd_per_million:number;output_usd_per_million:number};
type Metrics={turns:number;actions:number;messages:number;tasks:number;completed_tasks:number;failed_tasks:number;latency_ms:number;mean_latency_ms:number;input_tokens:number;output_tokens:number;estimated_cost_usd:number|null;estimated_usage_turns:number;fallback_turns:number};
type Run={id:string;name:string;hypothesis:string;objective:string;config:Config;model:string;prompt_version:string;status:string;created_at:string;started_at:string|null;ended_at:string|null;reason:string|null;metrics:Metrics};
type Step={id:number;round:number;agent_id:string;action:Record<string,unknown>;result:string;latency_ms:number;input_tokens:number;output_tokens:number;usage_source:string;actual_model:string};
type Task={id:number;title:string;status:string;report:string|null};
type Report={run:Run;metrics:Metrics;steps:Step[];tasks:Task[]};
type Settings={model:string;prompt_version:string;objective:string;input_usd_per_million:number;output_usd_per_million:number};
async function request(path:string,method='GET',body?:object){
  const r=await fetch(path,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
  const data=await r.json();if(!r.ok)throw new Error(typeof data.detail==='string'?data.detail:'Request failed.');return data;
}

export function ExperimentLab({running,active,revision,onClose}:{running:boolean;active:boolean;revision?:string;onClose:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);const [settings,setSettings]=useState<Settings|null>(null);
  const [runs,setRuns]=useState<Run[]>([]);const [selected,setSelected]=useState('');const [report,setReport]=useState<Report|null>(null);
  const [compare,setCompare]=useState<string[]>([]);const [comparison,setComparison]=useState<{run:Run;metrics:Metrics}[]>([]);
  const [view,setView]=useState<'runs'|'create'|'compare'>('runs');const [error,setError]=useState('');const [busy,setBusy]=useState(false);
  const refreshKey=active?'active':revision;
  const [draft,setDraft]=useState({name:'',hypothesis:'',objective:'',mode:'collaborative' as Mode,rounds:3,seed:42,temperature:0.7,max_tokens:50000,max_cost_usd:0});
  useEffect(()=>{const el=dialog.current;const previous=document.activeElement as HTMLElement|null;el?.showModal();
    return ()=>{el?.close();if(previous?.isConnected)previous.focus();};},[]);
  useEffect(()=>{let cancelled=false;request('/api/experiments/settings').then((s:Settings)=>{if(!cancelled){setSettings(s);setDraft(d=>({...d,objective:s.objective}));}}).catch(e=>{if(!cancelled)setError(e.message);});return ()=>{cancelled=true;};},[]);
  useEffect(()=>{
    let cancelled=false;
    const refresh=()=>{request('/api/experiments').then((data:{runs:Run[]})=>{if(!cancelled)setRuns(data.runs);}).catch(e=>{if(!cancelled)setError(e.message);});};
    refresh();const timer=active?window.setInterval(refresh,1500):undefined;
    return ()=>{cancelled=true;window.clearInterval(timer);};
  },[active,refreshKey]);
  useEffect(()=>{
    if(!selected){setReport(null);return;}let cancelled=false;
    const refresh=()=>request(`/api/experiments/${selected}`).then((r:Report)=>{if(!cancelled)setReport(r);}).catch(e=>{if(!cancelled)setError(e.message);});
    void refresh();const timer=active?window.setInterval(refresh,1500):undefined;
    return ()=>{cancelled=true;window.clearInterval(timer);};
  },[selected,refreshKey,active]);
  const act=async(path:string,body?:object)=>{setBusy(true);setError('');try{return await request(path,'POST',body);}catch(e){setError((e as Error).message);return null;}finally{setBusy(false);}};
  const create=async(e:React.FormEvent)=>{e.preventDefault();const data=await act('/api/experiments',draft);if(data){setSelected(data.id);setReport(null);setView('runs');setDraft(d=>({...d,name:'',hypothesis:''}));}};
  const start=async(id:string)=>{await act(`/api/experiments/${id}/start`);};
  const repeat=async(id:string)=>{const data=await act(`/api/experiments/${id}/clone`);if(data){setSelected(data.id);setReport(null);setView('runs');}};
  const toggleCompare=(id:string)=>setCompare(old=>old.includes(id)?old.filter(x=>x!==id):old.length<4?[...old,id]:old);
  const showCompare=async()=>{setError('');try{const p=new URLSearchParams();compare.forEach(id=>p.append('run_id',id));const data=await request(`/api/experiments/compare?${p}`);setComparison(data.runs);setView('compare');}catch(e){setError((e as Error).message);}};
  const select=(id:string)=>{setSelected(id);setReport(null);setView('runs');setError('');};
  const num=(key:'rounds'|'seed'|'temperature'|'max_tokens'|'max_cost_usd',value:string)=>setDraft(d=>({...d,[key]:Number(value)}));
  return <dialog ref={dialog} className="experiment-lab" aria-labelledby="lab-title" onCancel={e=>{e.preventDefault();onClose();}}>
    <header className="lab-header"><div><div className="eyebrow">Project ECHO</div><h2 id="lab-title">Experiment laboratory</h2></div><button autoFocus onClick={onClose} aria-label="Close laboratory">×</button></header>
    <div className="lab-nav"><button onClick={()=>setView('runs')} aria-pressed={view==='runs'}>Runs</button><button onClick={()=>{setError('');setView('create');}} aria-pressed={view==='create'}>New experiment</button>
      <button disabled={compare.length<2} onClick={showCompare} aria-pressed={view==='compare'}>Compare ({compare.length})</button></div>
    {error&&<p role="alert" className="lab-error">{error}</p>}
    <div className="lab-body">
      {view==='create'?<form className="lab-form" onSubmit={create}><h3>Configure a run</h3>
        <label>Name<input required maxLength={120} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
        <label>Hypothesis<textarea required maxLength={1000} value={draft.hypothesis} onChange={e=>setDraft({...draft,hypothesis:e.target.value})}/></label>
        <label>Objective<textarea required minLength={5} maxLength={1000} value={draft.objective} onChange={e=>setDraft({...draft,objective:e.target.value})}/></label>
        <label>Mode<select value={draft.mode} onChange={e=>setDraft({...draft,mode:e.target.value as Mode})}><option value="single">Single agent</option><option value="independent">Ten independent agents</option><option value="collaborative">Ten collaborating agents</option></select></label>
        <div className="lab-fields"><label>Rounds<input type="number" min="1" max="20" required value={draft.rounds} onChange={e=>num('rounds',e.target.value)}/></label>
          <label>Seed<input type="number" min="0" max="2147483646" required value={draft.seed} onChange={e=>num('seed',e.target.value)}/></label>
          <label>Temperature<input type="number" min="0" max="2" step="0.1" required value={draft.temperature} onChange={e=>num('temperature',e.target.value)}/></label>
          <label>Token limit<input type="number" min="1" max="1000000000" required value={draft.max_tokens} onChange={e=>num('max_tokens',e.target.value)}/></label>
          <label>Cost limit USD (0 disables)<input type="number" min="0" step="any" required value={draft.max_cost_usd} onChange={e=>num('max_cost_usd',e.target.value)}/></label></div>
        <p className="subtle">Model {settings?.model??'…'} · Prompt {settings?.prompt_version??'…'}. Prices come from the Tasks run budget.</p>
        <button disabled={busy||!settings}>Save draft</button></form>:
      view==='compare'?<section><h3>Run comparison</h3><p className="subtle">Compare recorded measurements. Output quality requires separate evaluation.</p>
        <div className="lab-table-wrap"><table><thead><tr><th>Measure</th>{comparison.map(c=><th key={c.run.id}>{c.run.name}</th>)}</tr></thead><tbody>
          {(['status','mode','model','prompt_version','rounds','turns','messages','completed_tasks','failed_tasks','mean_latency_ms','input_tokens','output_tokens','estimated_cost_usd','fallback_turns'] as const).map(k=><tr key={k}><th>{k.replace(/_/g,' ')}</th>{comparison.map(c=><td key={c.run.id}>{String((k==='mode'||k==='rounds'?c.run.config[k]:k in c.run?c.run[k as keyof Run]:c.metrics[k as keyof Metrics])??'Not priced')}</td>)}</tr>)}
        </tbody></table></div></section>:
      <div className="lab-split"><section className="lab-run-list"><h3>Saved runs</h3><p className="subtle">Select two to four runs to compare.</p>
        {runs.map(r=><div className="lab-run" key={r.id}><input type="checkbox" aria-label={`Compare ${r.name}`} checked={compare.includes(r.id)} onChange={()=>toggleCompare(r.id)}/>
          <button aria-pressed={selected===r.id} onClick={()=>select(r.id)}><strong>{r.name}</strong><small>{r.config.mode} · {r.status}</small></button></div>)}
        {!runs.length&&<p className="empty">No saved experiments yet.</p>}</section>
        <section className="lab-report">{report&&report.run.id===selected?<><h3>{report.run.name}</h3><p className="subtle">{report.run.status} · {report.run.model} · {report.run.prompt_version}</p>
          <p><b>Hypothesis</b> {report.run.hypothesis}</p><p><b>Objective</b> {report.run.objective}</p>
          <p className="subtle">Run ID {report.run.id}<br/>Started {report.run.started_at??'—'}<br/>Ended {report.run.ended_at??'—'}</p>
          {report.run.reason&&<p role="status">{report.run.reason}</p>}
          <div className="memory-tools">{report.run.status==='draft'&&<button disabled={busy||running||active} onClick={()=>start(report.run.id)}>Start run</button>}
            {report.run.status==='running'&&<button disabled={busy} onClick={()=>act(`/api/experiments/${report.run.id}/stop`)}>Stop run</button>}
            <button disabled={busy} onClick={()=>repeat(report.run.id)}>Repeat configuration</button>
            <a href={`/api/experiments/${report.run.id}/export?format=json`} download>JSON</a><a href={`/api/experiments/${report.run.id}/export?format=csv`} download>CSV</a></div>
          {running&&<p className="subtle">Pause the world before starting a run.</p>}
          <div className="lab-metrics">{[['Turns',report.metrics.turns],['Messages',report.metrics.messages],['Tasks completed',`${report.metrics.completed_tasks}/${report.metrics.tasks}`],['Mean latency',`${report.metrics.mean_latency_ms} ms`],['Tokens',report.metrics.input_tokens+report.metrics.output_tokens],['Estimated USD',report.metrics.estimated_cost_usd===null?'Not priced':report.metrics.estimated_cost_usd.toFixed(4)]].map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
          {(report.metrics.fallback_turns>0||report.metrics.estimated_usage_turns>0)&&<p role="status" className="subtle">{report.metrics.fallback_turns} fallback turns · {report.metrics.estimated_usage_turns} turns with estimated token usage.</p>}
          <details><summary>Saved configuration</summary><pre>{JSON.stringify(report.run.config,null,2)}</pre></details>
          <h4>Task outcomes</h4>{report.tasks.map(t=><p key={t.id}>{t.title} · {t.status}{t.report?` · ${t.report}`:''}</p>)}{!report.tasks.length&&<p className="subtle">No tasks recorded.</p>}
          <h4>Messages and actions</h4>{report.steps.map(s=><details className="lab-step" key={s.id}><summary>Round {s.round} · {s.agent_id} · {String(s.action.type)} · {s.latency_ms} ms</summary><p>{s.result} · {s.actual_model} · {s.usage_source}</p><pre>{JSON.stringify(s.action,null,2)}</pre></details>)}
        </>:<p className="empty">Select a saved run to view its report.</p>}</section></div>}
    </div>
  </dialog>;
}
