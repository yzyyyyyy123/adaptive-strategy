'use client';
import {createContext,useContext,useEffect,useMemo,useRef,useState} from 'react';
import {FileUp,Search,Trash2,RotateCcw,Check,ArrowRight} from 'lucide-react';
import {api,appPath,message} from '@/lib/client';
import type {Strategy,User,Annotation,Taxonomy,Paper} from '@/lib/types';
import {availableSources,readReference,readAuditCsv,serializeReference,labelNames,type RoundData,type Reference,type RoundRecord} from '@/lib/round2';
import {TagList} from './Tags';

type Scope={user:User;strategies:Strategy[];papers:Paper[]};
type Tools={
 user:User;refBook?:Reference;sources:Reference[];select:(v:string)=>void;
 error:string;waiting:boolean;notice:string;openFile:()=>void;forget:()=>void;
 remove:(s:Strategy)=>void;goToBook:()=>void;
};
const Ctx=createContext<Tools|null>(null);
export const useRoundTwo=()=>useContext(Ctx)!;

export function RoundTwoProvider({data,children,onChange,onBook}:{
 data:Scope;children:React.ReactNode;onChange:(s:Strategy)=>void;onBook:()=>void
}){
 const storage='survey:round2:'+appPath()+':'+data.user.id;
 const input=useRef<HTMLInputElement>(null);
 const [remote,setRemote]=useState<RoundData>(),[local,setLocal]=useState<Reference>(),[which,setWhich]=useState('');
 const [fetchError,setFetchError]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
 useEffect(()=>{
  let active=true;
  try{
   const v=localStorage.getItem(storage);
   if(v)setLocal(readReference(v,data.strategies));
  }catch{setError('The saved browser copy could not be opened. Select your file again.')}
  api<RoundData>('round-records').then(value=>{if(active)setRemote(value)}).catch(e=>{if(active)setFetchError(message(e))});
  return ()=>{active=false};
 },[storage]);
 const server=useMemo(()=>availableSources(remote),[remote]);
 const sources=[...(local?[local]:[]),...server.values()];
 const refBook=sources.find(s=>s.key===which)||local||server.get(data.user.id);
 async function load(file:File){
  setError('');setNotice('');
  try{
   if(file.size>16000000)throw new Error('Use a single-reviewer file under 16 MB.');
   const raw=await file.text(),csv=/\.csv$/i.test(file.name);
   if(csv&&!remote)throw new Error('The Round 2 definitions are needed to read CSV. Wait for them to load or open JSON.');
   const ref=csv?readAuditCsv(raw,file.name,remote!.secondTaxonomy,data.strategies):readReference(raw,data.strategies);
   setLocal(ref);setWhich(ref.key);
   try{
    localStorage.setItem(storage,serializeReference(ref,data.strategies));
    setNotice('Saved on this browser. Use Remove local copy to clear it.');
   }catch{setNotice('Available in this tab until you reload. This browser blocked local storage.')}
  }catch(e){setError(message(e))}
 }
 function forget(){
  try{localStorage.removeItem(storage);setLocal(undefined);setWhich('');setError('');setNotice('Local copy cleared. The original file is unchanged.')}
  catch{setError('Local storage is unavailable. Clear this site’s data in your browser.')}
 }
 return <Ctx.Provider value={{user:data.user,sources,refBook,select:setWhich,waiting:!remote&&!fetchError,
  error:error||fetchError,notice,forget,openFile:()=>input.current?.click(),goToBook:onBook,remove:onChange}}>
  <input ref={input} type="file" hidden accept=".json,.csv" onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';if(f)void load(f)}}/>
  {children}
 </Ctx.Provider>
}

function Labels({a,book}:{a:RoundRecord;book:Taxonomy}){
 return <div className="past-labels">
  <div><small>Adaptive Target</small><TagList axis="target" ids={a.targetCodes} facets={book.targets} empty="No target saved"/></div>
  <div><small>Visualization Design</small><TagList axis="design" ids={a.designCodes} facets={book.designs} empty="No design saved"/></div>
 </div>
}

export function EarlierLabels({s}:{s:Strategy}){
 const {refBook,goToBook,waiting}=useRoundTwo();
 const rows=[...new Set([s.id,...(s.review?.combined||[])])].map(id=>refBook?.byId.get(id)).filter((a):a is RoundRecord=>!!a);
 if(!rows.length||!refBook)return <section className="coding-section earlier missing">
  <button className="text-button small" onClick={goToBook}>Round 2 <ArrowRight size={13}/></button>
  {refBook?'No record for '+s.id:waiting?'Loading…':'Open a read-only copy'}
 </section>;
 return <section className="coding-section earlier" aria-label="Round 2 labels">
   <button className="text-button small" onClick={goToBook}>Round 2 · {refBook.name} · {refBook.key==='device'?'Local copy':'Read only'} <ArrowRight size={14}/></button>
   {rows.map((a,i)=>{
    const v=<><Labels a={a} book={refBook.book}/>{a.reason&&<p>{a.reason}</p>}</>;
    const line=a.strategyId+' · '+a.status+' · '+(a.eligible?'Included':'Excluded');
    return i===0?<div key={a.strategyId}><p>{line}</p>{v}</div>:<details key={a.strategyId}><summary>{line}</summary>{v}</details>;
   })}
 </section>
}

export function RoundTwoPage({data,onOpen,onCompare}:{data:Scope;onOpen:(pid:string,sid:string)=>void;onCompare:()=>void}){
 const {sources,refBook:ref,select,error,notice,waiting,openFile,forget}=useRoundTwo();
 const [query,setQuery]=useState(''),[status,setStatus]=useState(''),[limit,setLimit]=useState(45);
 const papers=new Map(data.papers.map(p=>[p.id,p.title])),all=Array.from(ref?.byId.values()||[]);
 const rows=data.strategies.flatMap(s=>{
  const a=ref?.byId.get(s.id);
  if(!ref||!a||status&&a.status!==status)return [];
  if(query&&![s.id,s.paperId,papers.get(s.paperId),s.review?.into,s.example,a.summary,a.reason,...labelNames(a,ref.book,'targets'),...labelNames(a,ref.book,'designs')].join(' ').toLowerCase().includes(query.trim().toLowerCase()))return [];
  return [{s,a}];
 }).sort((x,y)=>x.s.id.localeCompare(y.s.id));
 const counts=['reviewed','draft','discussion'].map(k=>({k,n:all.filter(x=>x.status===k).length}));
 return <main className="rounds past">
  <div className="round-heading"><div><div className="eyebrow">READ ONLY · ORIGINAL LABELS</div>
    <h1>Round 2{ref&&' · '+ref.name}</h1>
    <p>Review the original targets and designs, including strategies later merged or archived.</p>
  </div><div className="past-actions">
    <button className={ref?'secondary':'primary'} onClick={openFile}><FileUp size={16}/>Open local file</button>
    {ref&&<button className="primary" onClick={onCompare}>Compare rounds<ArrowRight size={15}/></button>}
  </div></div>
  {error&&<p className="error-banner" role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  {!!sources.length&&<div className="round-tools">
   <label>Round 2 source<select value={ref?.key||''} onChange={e=>{select(e.target.value);setLimit(45);setQuery('');setStatus('')}}>
    {!ref&&<option value="">Choose reviewer</option>}
    {sources.map(x=><option key={x.key} value={x.key}>{x.name} · {x.byId.size} · {x.key==='device'?'Local':'Workspace'}</option>)}
   </select></label>
   <label>Review status<select value={status} onChange={e=>{setStatus(e.target.value);setLimit(45)}}><option value="">All records</option>
    {counts.map(({k,n})=><option key={k} value={k}>{k} ({n})</option>)}</select></label>
   <label>Find a record<div className="search-input"><Search size={16}/><input type="search" placeholder="Strategy, paper, label or keyword" value={query} onChange={e=>{setQuery(e.target.value);setLimit(45)}}/></div></label>
  </div>}
  {!ref?<section className="surface empty-round">
   <h2>{waiting?'Loading records…':sources.length?'Choose the reviewer above':'No Round 2 records for this session'}</h2>
   <p>Records belong to the original session. A matching name alone cannot retrieve them.</p>
   <p>Open a single reviewer’s Round 2 JSON or CSV to see their labels here, beside each strategy, and in Compare rounds.</p>
   <p>The file stays in this browser. Opening it leaves your account and final coding unchanged.</p>
  </section>:<>
   <div className="round-counts"><strong>{rows.length} of {all.length} records</strong>
    {counts.map(({k,n})=><span key={k}>{n} {k}</span>)}
    {ref.key==='device'&&<button className="text-button small" onClick={forget}>Remove local copy</button>}
   </div>
   <p className="round-help">{ref.key==='device'?'Local file · Only this browser can read this copy.':'Workspace records · Read only.'} Labels use the Round 2 definitions.</p>
   <div className="surface">{rows.slice(0,limit).map(({s,a})=><article className="past-row" key={s.id}>
    <div className="past-heading"><strong>{s.paperId} · {s.id}</strong><span>{a.status} · {a.eligible?'Included':'Excluded'}</span>
    {s.review?.into&&<span>Combined in {s.review.into}</span>}{s.deleted&&<span>Deleted from final</span>}
    <button className="text-button small" onClick={()=>onOpen(s.paperId,s.id)}>{s.archived?'Read source':'Open strategy'}<ArrowRight size={13}/></button></div>
    <h3>{papers.get(s.paperId)}</h3><p>{a.summary}</p>
    <Labels a={a} book={ref.book}/>
    <details><summary>Notes & evidence · v{a.version} · {new Date(a.updatedAt!).toLocaleString()}</summary>
     {a.reason&&<p>{a.reason}</p>}{a.passages.map((e,i)=><p key={i}>p. {e.page} {e.quote||e.description}</p>)}
    </details>
   </article>)}</div>
   {rows.length>limit&&<button className="secondary" onClick={()=>setLimit(limit+60)}>Show more</button>}
   {!rows.length&&<p>No records match your filters.</p>}
  </>}
 </main>
}

export function RemovalButton({s}:{s:Strategy}){
 const {user,remove}=useRoundTwo();
 if(s.deleted==='workspace'&&user.role!=='owner')return <small>Only the workspace lead can restore this strategy.</small>;
 return <button type="button" className={'text-button small '+(s.deleted?'':'danger-link')} onClick={()=>remove(s)}>
 {s.deleted?<><RotateCcw size={14}/>Restore strategy</>:<><Trash2 size={14}/>Delete strategy</>}
 </button>
}

export function SuggestedLabels({s,book,draft,change}:{s:Strategy;book:Taxonomy;draft:Annotation;change:(v:Partial<Annotation>)=>void}){
 const r=s.recommendation;
 const canUse=r&&r.revision===book.revision&&r.targetCodes.every(k=>book.targets.some(f=>!f.archived&&f.id===k))&&r.designCodes.every(k=>book.designs.some(f=>!f.archived&&f.id===k));
 const moreTargets=r?.targetCodes.filter(k=>!draft.targetCodes.includes(k))||[],moreDesigns=r?.designCodes.filter(k=>!draft.designCodes.includes(k))||[];
 const selected=!moreTargets.length&&!moreDesigns.length;
 return <section className={'coding-section rec-box '+(r?.recommendDelete?'caution':'')} aria-label="Suggestions">
  <div className="past-heading"><strong>{!r?'Strategy options':r.recommendDelete?'建议删除 · '+r.category:r.check?'Suggested labels · 请复核':'Suggested labels'}</strong><RemovalButton s={s}/></div>
  {r&&<><p lang="zh-CN">{r.why}</p>
   {r.recommendDelete?<small>仍在终轮队列中。未识别出独立的自适应规则，暂不推荐标签。你可以保留并自行标注。</small>:<>
    <div className="past-labels">
     <div><small>Adaptive Target</small><TagList axis="target" ids={r.targetCodes} facets={book.targets} empty="Needs review"/></div>
     <div><small>Visualization Design</small><TagList axis="design" ids={r.designCodes} facets={book.designs} empty="Needs review"/></div>
    </div>
    {canUse?<button type="button" className="secondary small" disabled={selected} onClick={()=>change({targetCodes:[...draft.targetCodes,...moreTargets],designCodes:[...draft.designCodes,...moreDesigns]})}>
     {selected?<><Check size={14}/>Labels added</>:'Add suggested labels'}</button>:<small>Definitions changed. Review these labels manually.</small>}
    <small className="rec-hint">AI suggestions · Your existing choices and notes are kept.</small>
   </>}
  </>}
 </section>
}
