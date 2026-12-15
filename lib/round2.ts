import type {Annotation,Facet,Strategy,Taxonomy} from './types';

export type RoundRecord = Omit<Annotation,'evidence'> & {
  round:'second'|'final';
  passages:{page:number;quote:string;description?:string}[];
  fromFile?:boolean;
  pagesOnly?:boolean;
};
export type RoundData = { secondTaxonomy:Taxonomy; records:RoundRecord[] };
export type Reference = {key:string;name:string;book:Taxonomy;byId:Map<string,RoundRecord>};
export type Portable = {round:'second';taxonomy:Taxonomy;annotations:any[]};

export function labelNames(a:RoundRecord,book:Taxonomy,axis:'targets'|'designs'){
  return (axis==='targets'?a.targetCodes:a.designCodes).map(id=>book[axis].find(f=>f.id===id)?.label||id);
}

export function availableSources(data:RoundData|undefined){
  const map=new Map<string,Reference>();
  for(const row of data?.records||[]){
    if(row.round!=='second'||row.mode!=='personal'||!row.userId)continue;
    if(!map.has(row.userId))map.set(row.userId,{
      key:row.userId,name:row.userName||'Reviewer',book:data!.secondTaxonomy,byId:new Map()
    });
    map.get(row.userId)!.byId.set(row.strategyId,row);
  }
  return map;
}

const requireValid=(ok:boolean,why:string)=>{if(!ok)throw new Error(why)};
const txt=(value:unknown)=>typeof value==='string'?value:'';
function acceptBook(input:any):Taxonomy {
  function facets(axis:'targets'|'designs'):Facet[] {
    const rows=input?.[axis];
    requireValid(Array.isArray(rows)&&rows.length>0&&rows.length<2000,'The Round 2 label definitions are missing.');
    const seen=new Set<string>();
    return rows.map((f:any)=>{
      const id=txt(f?.id), label=txt(f?.label);
      requireValid(!!id&&!!label&&!seen.has(id),'Invalid or duplicate label in the Round 2 file.');
      seen.add(id);
      return {id,label,definition:txt(f.definition),group:txt(f.group),secondary:txt(f.secondary),references:''};
    });
  }
  return {version:txt(input?.version),revision:Number(input?.revision)||0,targets:facets('targets'),designs:facets('designs'),references:{}};
}

// A file is an independent read-only reference. Drop all server identifiers,
// credentials, markup and fields unrelated to understanding an earlier decision.
export function readReference(raw:string,strategies:Strategy[]):Reference {
  let v:any;
  try{ v=JSON.parse(raw.replace(/^\uFEFF/,'')) }catch{throw new Error('Choose a Round 2 JSON file.')}
  requireValid(v?.round==='second'&&Array.isArray(v.annotations)&&!!v.annotations.length,'Select a non-empty Round 2 export for one reviewer.');
  const book=acceptBook(v.taxonomy);
  const byId=new Map<string,RoundRecord>(), papers=new Map(strategies.map(s=>[s.id,s.paperId]));
  const name=txt(v.annotations[0]?.userName).trim();
  const author=txt(v.annotations[0]?.userId);
  const codes=(ids:unknown,axis:'targets'|'designs')=>{
    if(!Array.isArray(ids)||ids.some(x=>!book[axis].some(f=>f.id===x)))throw new Error('A label is missing from the supplied codebook.');
    return [...new Set<string>(ids)];
  };
  for(const a of v.annotations){
    const id=txt(a?.strategyId);
    requireValid(!!name&&name===txt(a?.userName).trim()&&txt(a?.userId)===author&&a?.mode==='personal','Use a file containing one reviewer’s personal records.');
    requireValid(papers.has(id)&&(!a.paperId||a.paperId===papers.get(id))&&!byId.has(id),'Mismatched or duplicate strategy ID. Check the file and paper library.');
    requireValid(['reviewed','discussion','draft'].includes(a.status)&&typeof a.eligible==='boolean'&&!!txt(a.summary)&&Number.isFinite(Date.parse(a.updatedAt))&&Number.isSafeInteger(a.version),'Invalid review details for '+id+'.');
    const passages=(Array.isArray(a.evidence)?a.evidence:[]).map((e:any)=>{
      requireValid(Number.isInteger(e?.page)&&e.page>0,'Invalid source page for '+id+'.');
      return {page:e.page,quote:txt(e.quote),...(txt(e.description)?{description:txt(e.description)}:{})};
    });
    byId.set(id,{
      round:'second',fromFile:true,strategyId:id,userName:name,mode:'personal',
      targetCodes:codes(a.targetCodes,'targets'),designCodes:codes(a.designCodes,'designs'),
      eligible:a.eligible,status:a.status,updatedAt:txt(a.updatedAt),version:a.version,
      reason:txt(a.reason),summary:a.summary,passages,...(a.pagesOnly===true?{pagesOnly:true}:{})
    });
  }
  return {key:'device',name,book,byId};
}
export function serializeReference(source:Reference,strategies:Strategy[]){
  const assignment=new Map(strategies.map(s=>[s.id,s.paperId]));
  const data:Portable={round:'second',taxonomy:source.book,annotations:Array.from(source.byId.values(),a=>({
    userName:a.userName,mode:'personal',paperId:assignment.get(a.strategyId),strategyId:a.strategyId,
    targetCodes:a.targetCodes,designCodes:a.designCodes,eligible:a.eligible,status:a.status,
    updatedAt:a.updatedAt,version:a.version,reason:a.reason,summary:a.summary,evidence:a.passages,
    ...(a.pagesOnly?{pagesOnly:true}:{})
  }))};
  return JSON.stringify(data);
}

// Also accept the single-reviewer CSV from the original survey audit.
export function readAuditCsv(raw:string,fileName:string,book:Taxonomy,strategies:Strategy[]){
  const rows:string[][]=[];
  let col='',line:string[]=[],quoted=false;
  raw=raw.replace(/^\uFEFF/,'')+'\n';
  for(let i=0;i<raw.length;i++){
    const ch=raw[i];
    if(ch==='"'){
      if(quoted&&raw[i+1]==='"'){col+='"';i++}
      else quoted=!quoted;
    }else if(!quoted&&(ch===','||ch==='\n')){
      line.push(col);col='';
      if(ch==='\n'){if(line.length>1||line[0])rows.push(line);line=[]}
    }else if(ch!=='\r')col+=ch;
  }
  if(quoted||rows.length<2)throw new Error('The CSV is incomplete.');
  const headers=rows.shift()!;
  const name=fileName.replace(/_Round2_.+\.csv$/i,'').replace(/\.csv$/i,'')||'Local file';
  const lookup=(s:string,axis:'targets'|'designs')=>s?s.split(' | ').map(label=>{
    const matches=book[axis].filter(f=>!f.archived&&f.label===label);
    if(matches.length!==1)throw new Error('This CSV uses a different set of labels.');
    return matches[0].id;
  }):[];
  const annotations=rows.map(row=>{
    const val=(k:string)=>{
      const v=row[headers.indexOf(k)];
      if(v===undefined)throw new Error('Select the original single-reviewer Round 2 CSV or JSON file.');
      return v;
    };
    const status=({'已完成':'reviewed','草稿':'draft','待讨论':'discussion'} as Record<string,string>)[val('第二轮状态')];
    return {mode:'personal',userName:name,paperId:val('论文 ID'),strategyId:val('原策略 ID'),status,
      targetCodes:lookup(val('第二轮 Adaptive Target'),'targets'),designCodes:lookup(val('第二轮 Visualization Design'),'designs'),
      summary:val('第二轮策略原文'),reason:'',eligible:val('第二轮纳入')==='是',version:Number(val('版本')),
      updatedAt:val('保存时间（北京时间）').replace(' ','T')+'+08:00',pagesOnly:true,
      evidence:val('PDF 页码').split(',').filter(Boolean).map(page=>({page:Number(page),quote:''}))};
  });
  return readReference(JSON.stringify({round:'second',taxonomy:book,annotations}),strategies);
}
