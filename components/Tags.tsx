'use client';
import {useMemo} from 'react';
import type{Facet,Taxonomy}from '@/lib/types';
import {groupItems, normalizeTaxonomy} from '@/lib/taxonomy';
import {DESIGN_COLORS,TARGET_COLORS}from '@/lib/types';
import {ChevronDown,Check}from'lucide-react';
export function Tag({facet,axis,onRemove}:{facet:Facet;axis:'design'|'target';onRemove?:()=>void}){
 const color=facet.color||(axis==='design'?DESIGN_COLORS:TARGET_COLORS)[facet.group]||'#667789';
 return <span className={'tag '+axis+(facet.archived?' removed-tag':'')}style={{'--tag-color':color}as React.CSSProperties}title={facet.group+' · '+facet.definition}><span className="tag-dot"/>{facet.label}{facet.archived&&<small>removed</small>}{onRemove&&<button aria-label={'Remove '+facet.label}onClick={onRemove}>×</button>}</span>
}
export function TagList({ids,facets,axis,empty='No tags yet'}:{ids:string[];facets:Facet[];axis:'design'|'target';empty?:string}){return <div className="tag-list">{ids?.length?ids.map(id=>{const f=facets.find(f=>f.id===id);return <Tag key={id}facet={f||{id,group:'Removed dimension',label:id,definition:'This dimension is no longer available.',references:'',archived:true}}axis={axis}/>}):<span className="muted small">{empty}</span>}</div>}
type TagPickerProps = {
 taxonomy: Taxonomy;
 selected: string[];
 onChange: (ids: string[]) => void;
 axis: 'design' | 'target';
 compact?: boolean;
};

export function TagPicker({taxonomy, selected, onChange, axis, compact = false}: TagPickerProps) {
 const tree = useMemo(() => normalizeTaxonomy(taxonomy), [taxonomy]);
 const dimension = axis === 'design' ? 'designs' : 'targets';
 const facets = tree[dimension];
 const active = facets.filter(f => !f.archived);
 const removed = selected.filter(id => !active.some(f => f.id === id));

 function option(f: Facet) {
  const checked = selected.includes(f.id);
  return <button key={f.id} type="button" className={'facet-option ' + (checked ? 'selected' : '')}
    aria-pressed={checked} title={f.definition}
    onClick={() => onChange(checked ? selected.filter(id => id !== f.id) : [...selected, f.id])}>
    <span className="check-box">{checked && <Check size={11}/>}</span>{f.label}
  </button>;
 }

 return <div className={'tag-picker ' + (compact ? 'compact' : '')}>
  {removed.length > 0 && <div className="removed-selected-dimensions">
    <span className="small-label">REMOVED LABELS · UPDATE REQUIRED</span>
    <div className="tag-list">{removed.map(id =>
      <Tag key={id} facet={facets.find(f => f.id === id) || {id, group:'Removed dimension', label:id, definition:'This dimension is no longer available.', references:'', archived:true}}
        axis={axis} onRemove={() => onChange(selected.filter(v => v !== id))}/>
    )}</div>
  </div>}
  {tree.groups![dimension].filter(group => !group.archived).map(group => {
    const labels = active.filter(f => f.groupId === group.id);
    if (!labels.length) return null;
    const count = labels.filter(f => selected.includes(f.id)).length;
    return <details key={group.id} open={!compact} className="facet-group" style={{'--tag-color':group.color} as React.CSSProperties}>
      <summary><span className="group-marker"/>{group.name}<span className="facet-count">{count || ''}</span><ChevronDown size={13}/></summary>
      <div className="facet-options">
        {groupItems(tree, dimension, group).map(item => {
          if (item.kind === 'facet') return option(labels.find(f => f.id === item.id)!);
          const children = labels.filter(f => f.sectionId === item.id);
          if (!children.length) return null;
          return <section key={item.id} className="facet-subgroup" role="group" aria-label={item.name}>
            <div className="subgroup-label">{item.name}</div>
            {children.map(option)}
          </section>;
        })}
      </div>
    </details>;
  })}
 </div>;
}
export function TaxonomyGuide({taxonomy}:{taxonomy:Taxonomy}){return <div className="guide"><div className="eyebrow">CODING REFERENCE</div><h2>What changes, and what drives it?</h2><p className="muted">An adaptation occurs when the system uses a condition to choose or compute a change in the visualization, layout, interaction or displayed data. Direct execution of a click, drag, pan or fixed animation is outside the scope.</p>
<p><strong>Adaptive strategy</strong> · One documented rule connects a condition, the affected element and its response. Combine ranges and coordinated outputs of one mapping. Separate responses controlled by independent conditions.</p>
<p><strong>Example</strong> · A concrete instance of a rule in a paper. Repeated scenarios or demonstrations of the same implementation count once.</p>
<p><strong>Adaptive target</strong> · The condition the rule uses. Record the two endpoints for distance and orientation. A goal such as avoiding overlap requires evidence of a test.</p>
<p><strong>Visualization design</strong> · The output the system adjusts. Adaptive camera movement belongs to Navigation. For input, look for a decision beyond the requested action. Flag uncertain scope for discussion.</p>{[['Visualization Design',taxonomy.designs],['Adaptive Target',taxonomy.targets]].map(([name,facets])=><section key={String(name)}><h3>{String(name)}</h3>{(facets as Facet[]).filter(f=>!f.archived).map(f=><div className="definition"key={f.id}><strong>{f.group}{f.secondary&&f.secondary!==f.label?' › '+f.secondary:''} › {f.label}</strong><p>{f.definition}</p><span className="small muted">{f.references}</span></div>)}</section>)}<h3>Literature support</h3>{Object.entries(taxonomy.references||{}).map(([k,[n,url]])=><p className="small"key={k}><strong>{k}</strong> {n}{url.startsWith('http')&&<> <a href={url}target="_blank"rel="noreferrer">Source ↗</a></>}</p>)}</div>}
