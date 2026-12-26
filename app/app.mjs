import {createRetriever, applyThreshold} from '../engine/retrieval.mjs'
import {judge, summarize} from '../engine/evaluate.mjs'
import data from '../engine/report.json'
const keys=['baseline','constrained']
const byKey=fn=>Object.fromEntries(keys.map(k=>[k,fn(k)]))
const def=k=>data.methods[k].threshold
const at=k=>document.getElementById(k)
const all=selector=>Array.from(document.querySelectorAll(selector))
const make=(parent,tag='div',cls='',text='')=>{
 const n=document.createElement(tag)
 n.className=cls
 if(text!=='') n.textContent=text
 if(parent) parent.append(n)
 return n
}
const act=(p,name,click,desc='')=>{const n=make(p,'button','',name);n.onclick=click;if(desc)n.setAttribute('aria-label',desc);return n}
const getDoc=new Map(data.articles.map(a=>[a.id,a]))
const search=createRetriever(data.articles)
const ranked=data.queries.map(q=>({...q, rankings:byKey(k=>search(q.question,k))}))
let split='holdout',selected='H06',thresholds=byKey(def),mode='all',own='',inputDraft='',table=[],view=[]
const status=q=>q.baseline.correct?(q.constrained.correct?['两边都对','']:['改错','neg']):(q.constrained.correct?['改对','pos']:['两边有误','neg'])
const passes=q=>({all:true,better:!q.baseline.correct&&q.constrained.correct,worse:q.baseline.correct&&!q.constrained.correct,wrong:!q.constrained.correct,missing:!q.expected.length})[mode]
const customized=()=>keys.some(k=>thresholds[k]!==def(k))
const evaluate=(q)=>({id:q.id,question:q.question,split:q.split,reason:q.reason,expected:q.expected,...byKey(k=>judge(q.expected,applyThreshold(q.rankings[k],thresholds[k])))})
function changeHash(id){
 if(location.hash!=='#'+id)try{history.replaceState(null,'','#'+id)}catch{}
}
function fromHash(){
 const q=ranked.find(q=>q.id===location.hash.substring(1))
 if(q){split=q.split;selected=q.id;mode='all';own='';inputDraft=''}
}
function scores(){
 const data=byKey(k=>summarize(table.map(q=>q[k])))
 const a=data.baseline,b=data.constrained
 const fields=[['首条命中','top1','answerable'],['前三命中','top3','answerable'],['无依据仍返回 ↓','falsePositives','unanswerable'],['总体判对','correct','total']]
 const target=at('metrics')
 target.replaceChildren()
 for(const [label,f,den] of fields){
  const n=make(target,'div','metric'+(f==='falsePositives'&&b[f]>a[f]?' bad':''))
  make(n,'h3','',label)
  const row=make(n,'div','pair')
  const left=make(row,'span','',a[f]);make(left,'small','','/'+a[den]);make(row,'i','','→')
  const right=make(row,'strong','',b[f]);make(right,'small','','/'+b[den])
  for(const v of [a,b]){
   const rail=make(n,'div','rail')
   rail.setAttribute('aria-hidden','true')
   make(rail,'b').style.width=(100*v[f]/v[den])+'%'
  }
 }
 const delta=v=>v===0?'持平':(v>0?'多 ':'少 ')+Math.abs(v)+' 题'
 at('note').textContent=(customized()?'试调中 · ':split==='dev'?'选阈值用 · ':'留出题 · ')+'加筛选后首条命中'+delta(b.top1-a.top1)+'，无依据仍返回的情况'+delta(b.falsePositives-a.falsePositives)+'。'
 at('baseVal').textContent=thresholds.baseline.toFixed(2)
 at('filterVal').textContent=thresholds.constrained.toFixed(2)
 at('baseR').value=thresholds.baseline
 at('filterR').value=thresholds.constrained
}
function list(align=true){
 const box=at('items')
 const x=box.scrollLeft,y=box.scrollTop
 box.replaceChildren()
 view=table.filter(passes)
 at('type').value=mode
 at('count').textContent=view.length+' / '+table.length
 if(!view.some(q=>q.id===selected))selected=view[0]?.id||''
 if(!view.length)make(box,'p','item','没有匹配的问题。')
 let current
 for(const q of view){
  const btn=act(box,'',()=>{selected=q.id;own='';inputDraft='';list(false);detail();moveMobile()})
  btn.className='item';btn.setAttribute('aria-current',String(q.id===selected&&!own))
  const head=make(btn,'div','qhead')
  make(head,'code','',q.id)
  const [text,cls]=status(q)
  make(head,'span','tag '+cls,text)
  make(btn,'span','',q.question)
  if(q.id===selected)current=btn
 }
 box.scrollLeft=x;box.scrollTop=y
 if(current&&align){
  const frame=box.getBoundingClientRect(),row=current.getBoundingClientRect()
  if(row.left<frame.left||row.right>frame.right)box.scrollLeft+=row.left-frame.left
  if(row.top<frame.top||row.bottom>frame.bottom)box.scrollTop+=row.top-frame.top
 }
 if(selected)changeHash(selected)
}
function source(p,a,score){
 const block=make(p,'section','record')
 make(block,'span','id',a.id+' · '+a.model+' '+a.version+'  §'+a.section)
 make(block,'h5','',a.title+' · '+(a.current?'现行版':'旧版'))
 make(block,'p','',a.text)
 if(typeof score==='number')make(block,'small','','相似度 '+score.toFixed(3))
}
function outcome(parent,q,k){
 const n=make(parent,'section','outcome')
 const row=make(n,'div','row')
 make(row,'h4','',data.methods[k].label)
 const r=q[k],found=r.hits[0]
 const msg=own?(found?'候选条款':'未返回'):(r.correct?(r.abstained?'正确留空':'首条命中'):(r.falsePositive?'无依据':r.abstained?'漏检':'首条错误'))
 make(row,'b',own?'':r.correct?'green':'red',msg)
 make(n,'div','mini','阈值 '+thresholds[k].toFixed(2)+' · '+r.candidateCount+' 条候选')
 make(n,'div','mini',r.decision)
 if(found)source(n,getDoc.get(found.id),found.score)
 else make(n,'div','record','没有符合条件的条款。')
 if(r.hits.length>1){
  const more=make(n,'details','subhit')
  make(more,'summary','','后续 '+(r.hits.length-1)+' 条结果')
  r.hits.slice(1).forEach(h=>source(more,getDoc.get(h.id),h.score))
 }
}
function moveMobile(){
 if(matchMedia('(max-width: 740px)').matches)at('detail').scrollIntoView({block:'start',behavior:'instant'})
}
function detail(){
 const d=at('detail')
 d.replaceChildren()
 const idx=view.findIndex(q=>q.id===selected)
 const q=own?{id:'试问',question:own,...byKey(k=>applyThreshold(search(own,k),thresholds[k]))}:view[idx]
 if(q){
  const head=make(d,'div','topline')
  make(head,'code','',q.id)
  make(head,'span','',own?'不计入得分':q.expected.length?'应引 '+q.expected.join(' 或 '):'手册无答案')
  const moves=make(head,'div','move')
  if(own){act(moves,'返回',()=>{own='';inputDraft='';list();detail()}).style.width='64px'}
  else for(const i of [-1,1]){const b=act(moves,i===1?'→':'←',()=>{selected=view[idx+i].id;inputDraft='';list();detail()},i===1?'下一题':'上一题');b.disabled=!view[idx+i]}
  make(d,'h3','question',q.question)
  make(d,'p','reason',own?'只展示检索到的资料，系统没有为这条问题设定标准答案。':q.reason)
  const compare=make(d,'div','compare')
  for(const k of keys)outcome(compare,q,k)
  if(!own&&q.expected.length&&!keys.some(k=>q[k].top1)){
   const e=make(d,'details','subhit')
   make(e,'summary','','查看标准出处')
   q.expected.map(id=>source(e,getDoc.get(id)))
  }
 }else{
  make(d,'h3','question','这一组没有匹配的问题')
  act(d,'查看全部问题',()=>{mode='all';refresh()})
 }
 const field=make(d,'div','try')
 const input=make(field,'input')
 input.placeholder='例如 HL-60 收纳袋漏发了'
 input.maxLength=120
 input.setAttribute('aria-label','输入自拟的售后问题')
 input.autocomplete='off';input.value=inputDraft
 input.oninput=()=>{inputDraft=input.value}
 const check=()=>{let v=input.value.trim();if(!v){input.focus();return}own=v;inputDraft=v;list(false);detail();moveMobile()}
 input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();check()}}
 act(field,'试问',check)
 make(d,'p','mini','可试问 HL-20、HL-30、HL-60 系列。仅在本机检索，自拟问题不导出。')
}
function refresh(){
 table=ranked.filter(q=>q.split===split).map(evaluate)
 all('[data-split]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.split===split)))
 scores();list();detail()
}
at('tune').setAttribute('aria-expanded','false')
at('tune').onclick=()=>{const v=at('tuner');v.hidden=!v.hidden;at('tune').setAttribute('aria-expanded',String(!v.hidden));at('tune').textContent=v.hidden?'调整阈值 ↗':'收起阈值 ↑'}
at('method').onclick=()=>at('how').showModal()
at('close').onclick=at('understood').onclick=()=>at('how').close()
at('tuneNote').textContent='在 0 至 1 之间按 0.05 的步长搜索，先看开发集判对数，再选误召回较少、阈值较低的方案。本次字符检索选用 '+def('baseline').toFixed(2)+'，加筛选后选用 '+def('constrained').toFixed(2)+'。'
at('baseR').oninput=e=>{thresholds.baseline=Number(e.target.value);refresh()}
at('filterR').oninput=e=>{thresholds.constrained=Number(e.target.value);refresh()}
at('match').onclick=()=>{thresholds.constrained=thresholds.baseline;refresh()}
at('reset').onclick=()=>{thresholds=byKey(def);refresh()}
at('type').onchange=e=>{mode=e.target.value;own='';inputDraft='';refresh()}
all('[data-split]').forEach(b=>b.onclick=()=>{split=b.dataset.split;mode='all';own='';inputDraft='';selected=split==='holdout'?'H06':'';refresh()})
all('[data-example]').forEach(b=>{b.title='使用默认阈值打开例子';b.onclick=()=>{split='holdout';selected=b.dataset.example;own='';inputDraft='';mode='all';thresholds=byKey(def);refresh();at('detail').scrollIntoView({block:'nearest',behavior:'instant'})}})
function articles(){
 const n=at('articles');n.replaceChildren()
 for(const a of data.articles.filter(a=>a.model===at('product').value))source(n,a)
}
at('manualToggle').onclick=()=>{const n=at('manual');n.hidden=!n.hidden;at('manualToggle').setAttribute('aria-expanded',String(!n.hidden));at('manualToggle').querySelector('span').textContent=n.hidden?'＋':'－';if(!n.hidden)articles()}
at('product').onchange=articles
at('download').onclick=()=>{
 const actual={...data,methods:byKey(k=>({...data.methods[k],threshold:thresholds[k]})),exploratory:customized(),queries:ranked.map(evaluate),metrics:{}}
 for(const part of ['dev','holdout','all']){
  const rows=actual.queries.filter(q=>part==='all'||q.split===part)
  actual.metrics[part]=byKey(k=>summarize(rows.map(q=>q[k])))
 }
 const a=make(document.body,'a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(actual,null,2)+'\n'],{type:'application/json'}))
 a.download='manual-audit-'+(customized()?'trial':'default')+'.json';a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
window.addEventListener('hashchange',()=>{fromHash();refresh()})
const focusCase=ranked.some(q=>q.id===location.hash.substring(1))
fromHash();refresh()
if(focusCase)requestAnimationFrame(()=>at('detail').scrollIntoView({block:'start'}))
