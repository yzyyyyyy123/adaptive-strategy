'use client';
import {useEffect,useMemo,useState} from 'react';
import {Download,Search} from 'lucide-react';
import type {Strategy,Taxonomy,Paper,User} from '@/lib/types';
import {api,message} from '@/lib/client';
import FileLink from './FileLink';

import type {RoundRecord as Item} from '@/lib/round2';
import {useRoundTwo} from './RoundTwo';
type ResponseData={secondTaxonomy:Taxonomy;records:Item[]};
type Data={strategies:Strategy[];papers:Paper[];user:User;taxonomy:Taxonomy};
const labels=(a:Item,t:Taxonomy,design=false)=>(design?a.designCodes:a.targetCodes).map(k=>(design?t.designs:t.targets).find(f=>f.id===k)?.label||k).sort();
const diff=(a:string[],b:string[])=>a.filter(x=>!b.includes(x));
const same=(a:any,b:any)=>JSON.stringify(a)===JSON.stringify(b);
function deltas(a:Item,b:Item,old:Taxonomy,book:Taxonomy){
 const items:string[]=[];
 for(const design of [false,true]){
  const before=labels(a,old,design),after=labels(b,book,design),title=design?'Design':'Target';
  for(const x of diff(before,after))items.push(title+' − '+x);
  for(const x of diff(after,before))items.push(title+' + '+x);
 }
 if(a.eligible!==b.eligible)items.push(b.eligible?'Now included':'Now excluded');
 if(a.summary!==b.summary)items.push('Rule edited');
 if(!a.pagesOnly&&a.reason!==b.reason)items.push('Notes edited');
 if(!a.pagesOnly&&!same(a.passages,b.passages))items.push('Evidence edited');
 if(a.status!==b.status)items.push('Status changed');
 return items;
}
function Revisions({a}:{a:Item}){
 const [list,setList]=useState<any[]>(),[error,setError]=useState('');
 return <details onToggle={e=>{if(e.currentTarget.open&&!list)api('history/'+a.strategyId+'?basis='+a.round+'&reviewer='+encodeURIComponent(a.userId||'')+'&mode='+a.mode).then(r=>setList(r.history)).catch(e=>setError(message(e)))}}>
  <summary>Saved versions</summary>
  {error||(!list?'Loading…':!list.length?'No earlier snapshots available.':list.map(r=><details key={r.version}><summary>v{r.version} · {new Date(r.created_at).toLocaleString()}</summary><pre>{JSON.stringify(r.snapshot,null,2)}</pre></details>))}
 </details>
}
function RecordCard({record:a,t,other,second}:{record?:Item;t:Taxonomy;other?:string[];second?:boolean}){
 return <section className="round-card">
  <h3>{second?'Round 2':'Final'} {a&&<small>{a.strategyId} · {a.status} · v{a.version}</small>}</h3>
  {!a?<p>{second?'No second-round record.':'No final record yet.'}</p>:<>
  <p>{a.userName} · {a.eligible?'Included':'Excluded'} · {new Date(a.updatedAt!).toLocaleString()}</p>
  {['Adaptive target','Visualization design'].map((k,i)=>{
   const values=labels(a,t,!!i);
   return <div key={k}><b>{k}</b><div className="round-labels">{values.length?values.map(v=><span key={v} className={other&&!other.includes(v)?second?'removed':'added':''}>{other&&!other.includes(v)?second?'− ':'+ ':''}{v}</span>):'No labels'}</div></div>
  })}
  <p>{a.summary}</p>{a.reason&&<p><b>Notes</b> {a.reason}</p>}
  {!!a.passages.length&&<details><summary>{a.passages.length} source passages</summary>{a.passages.map((p,i)=><p key={i}>p. {p.page} · {p.quote||p.description||'Selected region'}</p>)}</details>}
  {a.fromFile?<small>Read-only local copy</small>:<Revisions a={a}/>}</>}
 </section>
}
function cards(a:Item|undefined,b:Item|undefined,old:Taxonomy,book:Taxonomy){
 const all=(x:Item|undefined,t:Taxonomy)=>x?[...labels(x,t),...labels(x,t,true)]:undefined;
 return <div className="round-cards"><RecordCard second record={a} t={old} other={all(b,book)}/><RecordCard record={b} t={book} other={all(a,old)}/></div>
}
const quote=(x:string)=>'"'+(/^[=+@-]/.test(x)?"'":'')+x.replaceAll('"','""')+'"';
function csv(rows:string[][]){
 const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='round-2-vs-final.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
export default function Rounds({data,onOpen}:{data:Data;onOpen:(pid:string,sid:string)=>void}){
 const {refBook,goToBook}=useRoundTwo();
 const [r,setR]=useState<ResponseData>(),[error,setError]=useState(''),[who,setWho]=useState(refBook&&refBook.key!=='device'?refBook.key:data.user.id),[query,setQuery]=useState(''),[filter,setFilter]=useState('All'),[limit,setLimit]=useState(60);
 useEffect(()=>{api('round-records').then(setR).catch(e=>setError(message(e)))},[]);
 const papers=useMemo(()=>new Map(data.papers.map(p=>[p.id,p.title])),[data]);
 const sources=useMemo(()=>new Map(data.strategies.map(s=>[s.id,s])),[data]);
 const reviewers=new Map([[data.user.id,'My coding']]);
 const records=new Map<string,Item>();
 for(const a of r?.records||[]){
  const key=a.mode==='consensus'?'consensus':a.userId!;
  if(!reviewers.has(key))reviewers.set(key,key==='consensus'?'Consensus':a.userName||'Reviewer');
  if(key===who)records.set(a.round+a.strategyId,a);
 }
 if(error)return <main className="team-page"><p role="alert">{error}</p></main>;
 if(!r)return <main className="team-page">Loading the two rounds…</main>;
 const local=who===data.user.id&&refBook?.key==='device'?refBook:undefined;
 const old=local?.book||r.secondTaxonomy,book=data.taxonomy;
 const totals=new Map<string,number>();
 for(const row of r.records)if(row.round==='second'&&row.mode==='personal'&&row.userId)totals.set(row.userId,(totals.get(row.userId)||0)+1);
 const rows=data.strategies.map(s=>{
  const dest=sources.get(s.review?.into||'')||s;
  const a=local?local.byId.get(s.id):records.get('second'+s.id),b=records.get('final'+dest.id);
  const changes=a&&b?deltas(a,b,old,book):[];
  const state=s.review?.into?'Merged':s.archived?'Archived':a&&b?(changes.length?'Changed':'Unchanged'):a?'Awaiting final':b?'Final only':'Unlabeled';
  return {s,a,b,changes,state,dest};
 });
 const hasSecond=rows.filter(x=>x.a).length,hasFinal=rows.filter(x=>x.s===x.dest&&x.b).length;
 const filtered=rows.filter(({s,a,b,state,dest})=>{
  if(filter==='Has round 2'?!a:filter==='Has final'?(!b||s!==dest):filter==='Scope review'?s.review?.action!=='review':filter!=='All'&&filter!==state)return false;
  return !query||[s.id,dest.id,s.paperId,papers.get(s.paperId),s.example,s.summary,s.review?.reason,a?.summary,b?.summary,...(a?[...labels(a,old),...labels(a,old,true)]:[]),...(b?[...labels(b,book),...labels(b,book,true)]:[])].join(' ').toLowerCase().includes(query.trim().toLowerCase());
 });
 const fields=(a:Item|undefined,t:Taxonomy)=>a?[a.userName||'',a.status,a.eligible?'yes':'no',labels(a,t).join(' | '),labels(a,t,true).join(' | '),a.summary,a.reason,a.updatedAt||'']:Array(8).fill('');
 const download=()=>csv([['Paper','Source ID','Final ID','State','Differences','Source decision','Reason',...['Second','Final'].flatMap(k=>['Reviewer','Status','Included','Targets','Design','Rule','Notes','Date'].map(h=>k+' '+h))],...filtered.map(({s,a,b,changes,state,dest})=>[s.paperId,s.id,dest.archived?'':dest.id,state,changes.join(' | '),s.review?.action||'',s.review?.reason||s.audit?.reason||'',...fields(a,old),...fields(b,book)])]);
 return <main className="rounds">
  <div className="round-heading"><div><div className="eyebrow">REVIEW HISTORY</div><h1>Compare rounds</h1>
  <p>{local?'Round 2 · '+local.name+' · local copy compared with this session’s final labels.':'Round 2 is read-only. Open any row for both records.'} <button className="text-button small" onClick={goToBook}>Choose Round 2 source</button></p></div>
  <button className="secondary" onClick={download}><Download size={16}/>Export comparison</button></div>
  <div className="round-tools"><label>Reviewer<select value={who} onChange={e=>{setWho(e.target.value);setLimit(60)}}>{Array.from(reviewers,([k,v])=><option key={k} value={k}>{v}{k===data.user.id&&local?" · Local file":totals.has(k)?" · "+totals.get(k)+" in Round 2":""}</option>)}</select></label>
  <label>Show<select value={filter} onChange={e=>{setFilter(e.target.value);setLimit(60)}}>{['All','Has round 2','Has final','Changed','Unchanged','Awaiting final','Final only','Unlabeled','Merged','Archived','Scope review'].map(x=><option key={x}>{x}</option>)}</select></label>
  <label>Find strategies<div className="search-input"><Search size={16}/><input type="search" value={query} placeholder="Paper, strategy, label or keyword" onChange={e=>{setQuery(e.target.value);setLimit(60)}}/></div></label></div>
  <div className="round-counts"><strong>{filtered.length} {filtered.length===1?'match':'matches'}</strong><span>{hasSecond} saved in round 2</span><span>{hasFinal} saved in final</span><span>{rows.filter(x=>x.state==='Changed').length} changed</span></div>
  <p className="round-help">Label changes include revised terms. Missing records and merged IDs are counted separately from changed pairs.</p>
  <div className="surface">{filtered.slice(0,limit).map(({s,a,b,changes,state,dest})=><details className="round-row" key={who+s.id}>
    <summary><b>{s.paperId} · {s.id}</b><span>{s.example||s.summary}{dest!==s&&<small>Combined in {dest.id}</small>}</span><span className={'round-state '+state.toLowerCase()}>{state}</span></summary>
    <div className="round-content"><p><strong>{s.review?.action==='review'?'Scope review · ':''}{s.summary}</strong></p>
    {s.review?.previousSummary&&<p>Earlier source wording · {s.review.previousSummary}</p>}
    <p>{s.review?.reason||s.audit?.reason}</p>
    {dest!==s&&<p>Round 2 belongs to {s.id}. The shared final rule is {dest.id} in {dest.paperId}.</p>}
    {changes.length>0&&<p className="round-delta">{changes.join(' · ')}</p>}
    {cards(a,b,old,book)}
    <button className="secondary small" onClick={()=>onOpen(s.paperId,s.id)}>{s.archived?'Read source':'Open final labeling'}</button>
    {dest!==s&&<button className="primary small" onClick={()=>onOpen(dest.paperId,dest.id)}>Open {dest.id}</button>}</div>
  </details>)}</div>
  {filtered.length>limit&&<button className="secondary" onClick={()=>setLimit(limit+60)}>Show more</button>}
  <footer>{!local&&<FileLink path="export?format=json&basis=second" filename="second-round.json">Round 2 records · JSON</FileLink>}<FileLink path="export?format=json" filename="final-round.json">Final records · JSON</FileLink></footer>
 </main>
}
