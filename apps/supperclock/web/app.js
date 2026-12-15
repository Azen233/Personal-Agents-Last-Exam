const $ = selector => document.querySelector(selector);
const main = $('#main'), dialog = $('#dialog');
const timezone = 'America/Los_Angeles';
const fmt = (value, options) => value ? new Intl.DateTimeFormat('en-US', {timeZone:timezone,...options}).format(new Date(value)) : '—';
const clock = value => fmt(value, {hour:'numeric',minute:'2-digit'});
const day = value => fmt(value, {month:'short',day:'numeric',year:'numeric'});
const mins = (a,b) => Math.round((Date.parse(a)-Date.parse(b))/60000);
function localTime(value) {
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value));
  const p = Object.fromEntries(parts.map(x=>[x.type,x.value]));
  return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
}
function instant(local) {
  if (!local) throw Error('Enter the kitchen date and time.');
  const wall = Date.parse(local+'Z');
  let guess = wall;
  for (let n=0;n<3;n++) guess += wall-Date.parse(localTime(guess)+'Z');
  if (localTime(guess)!==local) throw Error('This local time is outside the kitchen clock. Choose another time.');
  return new Date(guess).toISOString();
}
function el(tag, attrs={}, ...children) {
  const node=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs)) {
    if(v===null||v===undefined||v===false) continue;
    if(k.startsWith('on')) node.addEventListener(k.slice(2),v);
    else if(k==='value') node.value=v;
    else node.setAttribute(k,v===true?'':v);
  }
  for(const child of children.flat(Infinity)) if(child!==null&&child!==undefined&&child!==false) node.append(child instanceof Node?child:document.createTextNode(String(child)));
  return node;
}
const div = (css,...c) => el('div',{class:css},...c);
const panel = (...c) => el('section',{class:'panel'},...c);
const h2 = text => el('h2',{},text);
const small = text => el('small',{},text);
const tag = text => el('span',{class:'tag'},text);
const hint = text => el('p',{class:'hint'},text);
const pick = (arr,id) => arr.find(x=>x.id===id);
const key = (r,s) => r+'/'+s;
const sum = values => values.reduce((a,b)=>a+b,0);
const rawTime = value => el('time',{datetime:value},clock(value));
const label = (text,control) => el('label',{class:'label'},text,control);
const btn = (text,fn,css='',attrs={}) => el('button',{type:'button',class:css,onclick:()=>guard(fn),...attrs},text);
const link = (text,path,css='',attrs={}) => el('a',{href:path,class:css,...attrs},text);
const notes = (title,...contents) => el('details',{},el('summary',{},title),...contents);
function table(head, rows) {
  return div('scroll-table',el('table',{},el('thead',{},el('tr',{},head.map(c=>el('th',{scope:'col'},c)))),
    el('tbody',{},rows.map(row=>el('tr',{},row.map(c=>el('td',{},c)))))));
}
function tell(message='',error=false) {
  const node=$('#notice'); node.className=error?'error':''; node.textContent=message;
}
async function guard(fn) {
  if(busy)return;
  busy=true;
  try { await fn(); }
  catch(error) {
    if(dialog.open) { let area=dialog.querySelector('.error');if(!area){area=el('p',{class:'alert error',role:'alert'});dialog.append(area);}area.textContent=error.message; }
    tell(error.message,true);
  } finally{busy=false;}
}
function modal(title, ...children) {
  if(dialog.open)dialog.close();
  dialog.replaceChildren(div('headrow',el('h2',{id:'dialog-title'},title),btn('Close',()=>dialog.close(),'compact')), ...children.flat(Infinity).filter(Boolean));
  dialog.showModal();
}
function confirmAction(title, message, confirmLabel, fn) {
  modal(title,el('p',{class:'note'},message),div('dialog-actions',btn('Keep editing',()=>dialog.close()),btn(confirmLabel,async()=>{await fn();dialog.close();},'primary')));
}
let csrf='',tools=new Set(),kitchen,sessions=[],session=null,version,draft,draftFor,preview=null,previewArgs=null,previewVersion=null;
let view='plan',id=null,busy=false,readEpoch=0,filter={},filterRows=null;
const pending = new Map();
const recipe = r => pick(kitchen.recipes,r);
const nameOf = r => recipe(r)?.name||r;
const stepOf = (r,s) => pick(recipe(r)?.steps||[],s)?.name||s;
const equips = ids => (ids||[]).map(i=>pick(kitchen.equipment,i)?.name||(i==='cook'?'Cook':i)).join(', ')||'No equipment';
const dishIds = () => session?.dishes.filter(d=>!d.dropped).map(d=>d.recipeId)||[];
const route = (v,i=id) => '/'+v+(i?'/'+encodeURIComponent(i):'');
const active = () => session?.status==='active';
const has = op => tools.has('supperclock.'+op);
async function request(url,method='GET',body) {
  const res=await fetch(url,{method,headers:method==='POST'?{'Content-Type':'application/json','X-Pale-CSRF':csrf}:{},...(body?{body:JSON.stringify(body)}:{})});
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'The kitchen could not complete this request.');
  return data;
}
async function call(op,args) {
  const data=await request('/api/call','POST',{name:'supperclock.'+op,arguments:args});
  if(!['ok','ready','committed'].includes(data.status)) {
    const error=Error(data.message||data.error?.message||data.status);
    error.code=data.status;
    throw error;
  }
  return data;
}
async function write(op,args,expected=version) {
  if(!has(op))throw Error('Your kitchen access allows viewing only.');
  const sig=JSON.stringify([op,args,expected]);
  if(!pending.has(sig))pending.set(sig,'web-'+crypto.randomUUID());
  const token=pending.get(sig);
  try{
    const out=await call(op,{...args,request_id:token,expected_version:expected});
    pending.delete(sig); version=out.version;
    return out.value;
  }catch(error){
    if(['stale_version','stale_preview'].includes(error.code)) {
      pending.delete(sig); preview=null; await loadPage(false);
      throw Error('The kitchen changed. Review its current state and preview again.');
    }
    throw error;
  }
}
function initializeDraft() {
  const source=session?.plan;
  draft={name:session?.name||'New dinner',recipeIds:dishIds(),targetAt:session?.targetAt||new Date(Date.parse(kitchen.now)+60*60000).toISOString(),
    overrides:structuredClone(source?.overrides||[])};
  draftFor=id;preview=null;
}
async function loadPage(reset=true) {
  const requestId=++readEpoch;
  const parts=location.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const v=parts[0]||'plan';
  if(!['plan','timeline','cook','log'].includes(v)||parts.length>2)throw Error('This dinner page does not exist.');
  const [k,ls,discovered]=await Promise.all([call('get_kitchen',{}),call('list_sessions',{}),request('/api/tools')]);
  if(requestId!==readEpoch)return;
  kitchen=k.value;sessions=ls.value.sessions;tools=new Set(discovered.tools.map(t=>t.name));
  const i=parts[1]||(v==='log'?null:(sessions.find(s=>s.id==='dinner-salmon')||sessions.find(s=>s.status==='active'))?.id)||null;
  const s=i&&i!=='new'?await call('get_session',{id:i}):null;
  if(requestId!==readEpoch)return;
  view=v; id=i;session=s?.value||null;version=s?.version||k.version;
  if(reset||draftFor!==id||!draft)initializeDraft();
  if(v==='log'&&Object.keys(filter).length)filterRows=(await call('list_sessions',filter)).value.sessions;
  render();
}
async function navigate(path,reset=true) {
  if(location.pathname!==path)history.pushState({},'',path);
  try{await loadPage(reset);window.scrollTo({top:0});tell();}catch(error){appError(error);}
}
async function update(op,args,message) {
  await write(op,{id:session.id,...args});await loadPage();tell(message);
}
function dirty(){preview=null;previewArgs=null;}
function header() {
  const canEdit=view==='plan'&&(active()||!session);
  const selected=view==='plan'?draft.targetAt:session?.targetAt||kitchen.now;
  const input=el('input',{type:'datetime-local',id:'serve-time',value:localTime(selected),disabled:!canEdit,onchange:()=>guard(async()=>{draft.targetAt=instant(input.value);dirty();render();})});
  $('#mast').replaceChildren(div('identity',el('span',{class:'clockmark','aria-hidden':'true'}),div('',el('h1',{},'SupperClock',el('span',{},'.')),el('p',{},'Your dinner, timed together.'))),
    div('ready',el('label',{for:'serve-time'},'Everything ready at'),input,div('quick',...[45,90,120].map(m=>btn(m===45?'In 45 min':m===90?'In 1½ h':'In 2 h',()=>{
      draft.targetAt=new Date(Date.parse(kitchen.now)+m*60000).toISOString();dirty();render();},'',{disabled:!canEdit})))));
  const nav=$('#views');nav.replaceChildren();
  const tabs=[['plan','Plan the meal'],['timeline','Timeline'],['cook','Cook · '+clock(selected)],['log','Cooking log']];
  for(const [v,text] of tabs){
    if(!session&&['timeline','cook'].includes(v))continue;
    nav.append(link(text,route(v,v==='log'&&!session?null:id),v==='log'?'loglink':'',{'aria-current':view===v?'page':null}));
  }
}
function render() {
  header();main.replaceChildren();main.dataset.view=view;
  ({plan:planPage,timeline:timelinePage,cook:cookPage,log:logPage})[view]();
  main.setAttribute('data-ready','');document.title='SupperClock · '+({plan:'Plan the meal',timeline:'Timeline',cook:'Cook',log:'Cooking log'})[view];
}
document.addEventListener('click',event=>{
  const a=event.target.closest('a[href^="/"]');
  if(!a||a.target==='_blank'||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  event.preventDefault();guard(()=>navigate(a.getAttribute('href')));
});
window.addEventListener('popstate',()=>guard(()=>loadPage()));
function appError(error){main.removeAttribute('data-ready');main.replaceChildren(h2('Kitchen unavailable'),el('p',{},error.message),btn('Try again',()=>boot()),link('Return to meals','/log','button'));}
async function boot(){
  try {
    const token=new URLSearchParams(location.hash.slice(1)).get('access');
    if(token)history.replaceState({},'',location.pathname+location.search);
    csrf=(await request('/session',token?'POST':'GET',token?{token}:null)).csrf;
    await loadPage();
  } catch(error){appError(error);}
}

function openCatalog() {
  const grid=div('catalog');
  for(const r of kitchen.recipes) {
    if(session?.dishes.some(d=>d.recipeId===r.id&&d.dropped))continue;
    const selected=draft.recipeIds.includes(r.id);
    const menus=(kitchen.menus||[]).filter(m=>m.recipeIds.includes(r.id)).map(m=>m.name).join(', ');
    const duplicate=kitchen.recipes.some(other=>other.name===r.name&&other.id!==r.id);
    grid.append(btn('',()=>{draft.recipeIds.push(r.id);dirty();dialog.close();render();},'',{disabled:selected||draft.recipeIds.length>=3,'aria-label':'Add '+r.name+(duplicate?' from '+(menus||r.id):'')}));
    const b=grid.lastChild;
    if(r.photo)b.append(el('img',{src:r.photo,alt:'',width:51,height:43}));
    b.append(div('',el('b',{},r.name),el('small',{},selected?' · Selected':' · '+r.steps.length+' steps'),menus?div('hint',menus):null));
  }
  const menus=(kitchen.menus||[]).map(m=>el('p',{class:'note'},el('b',{},m.name),' · '+m.recipeIds.map(nameOf).join(', ')));
  modal('Choose a dish',hint('Choose up to three dishes for one dinner.'),notes('Published menus',menus),grid);
}
function recipeDetails(r) {
  const menus=(kitchen.menus||[]).filter(m=>m.recipeIds.includes(r.id));
  const facts=(kitchen.facts||[]).filter(f=>f.recipeId===r.id);
  const published=facts.map(f=>{
    let value;
    if(f.category==='published step')value='Step '+f.stepIndex+' · '+f.minutes+' min'+(f.ovenF?' · '+f.ovenF+' °F oven':'');
    else if(f.minInternalF)value=f.food+' · '+f.minInternalF+' °F minimum internal temperature';
    else if(f.category==='nutrition')value=f.serving+' ('+f.servingGrams+' g) · '+f.energyKcal+' kcal · '+f.proteinGrams+' g protein';
    else if(f.minMinutes!==undefined)value=f.stage+' · '+f.minMinutes+(f.minMinutes!==f.maxMinutes?'–'+f.maxMinutes:'')+' min';
    else value=Object.entries(f).filter(([k])=>!['id','recipeId','category','sourceId','sourceDate'].includes(k)).map(([k,v])=>k+' '+v).join(' · ');
    return [f.category,value,f.sourceId+' · '+f.sourceDate];
  });
  modal(r.name,menus.map(m=>el('p',{class:'note'},'Menu · '+m.name)),hint('Preferred hold '+r.holdMinutes+' min.'),
    table(['Step','Time','Equipment'],r.steps.map(s=>[s.name,s.minutes+' min',equips(s.equipment)])),
    published.length?notes('Published references',table(['Record','Value','Source and date'],published)):null);
}
function recipeCards(title,ids,contents) {
  const grid=div('recipe-cards');
  ids.forEach(id=>{
    const r=recipe(id);const cover=el('button',{type:'button',class:'recipe-cover',onclick:()=>guard(()=>recipeDetails(r)),'aria-label':'Recipe details for '+r.name},
      r.photo?el('img',{src:r.photo,alt:'',width:92,height:78}):null,el('strong',{},r.name));
    grid.append(el('article',{class:'recipe-card'},cover,contents(r)));
  });
  const section=panel(h2(title),grid);section.className='recipe-reference panel';return section;
}
function savedSelect() {
  const select=el('select',{'aria-label':'Open a saved meal',onchange:()=>guard(()=>navigate(route('plan',select.value)))},el('option',{value:''},'Open a saved meal…'),
    sessions.map(s=>el('option',{value:s.id},s.name+' · '+day(s.targetAt))));
  return select;
}
function durationOf(r,s) {
  return draft.overrides.find(o=>o.recipeId===r&&o.stepId===s.id)?.minutes??session?.plan?.steps?.find(o=>o.recipeId===r&&o.stepId===s.id)?.minutes??s.minutes;
}
function editor(rid,index){
  const r=recipe(rid),stored=session?.dishes.some(d=>d.recipeId===rid&&!d.dropped);
  const editable=!session||active();
  const started=session?.observations.some(o=>o.recipeId===rid);
  const head=div('dish-head',el('span',{class:'dot','aria-hidden':'true'}),el('h3',{},r.name));
  head.append(btn('Remove',()=>stored?confirmAction('Drop '+r.name+'?', 'This removes the dish from the saved meal.', 'Drop dish',()=>update('drop_dish',{recipeId:rid},r.name+' dropped.')):
    (draft.recipeIds=draft.recipeIds.filter(i=>i!==rid),dirty(),render()),'compact quiet-btn',{disabled:!editable||started||(stored&&!has('drop_dish')),title:started?'A started dish stays in this meal.':null,'aria-label':'Remove '+r.name}));
  const box=panel(head,div('step-grid tablehead','Step','Min','Attention','Equipment'));
  box.className='dish-editor panel tone'+index;
  for(const step of r.steps) {
    const fixed=session?.observations.some(o=>o.recipeId===rid&&o.stepId===step.id);
    const num=el('input',{type:'number',min:1,max:1440,step:1,value:durationOf(rid,step),disabled:fixed||!editable,'aria-label':r.name+' · '+step.name+' minutes',
      onchange:()=>{if(!num.reportValidity())return;const other=draft.overrides.filter(o=>!(o.recipeId===rid&&o.stepId===step.id));
        draft.overrides=[...other,{recipeId:rid,stepId:step.id,minutes:Number(num.value)}];dirty();render();}});
    box.append(div('step-grid step-line',div('cell',step.name),num,div('cell',step.attended?'Hands-on':'Hands-off'),div('cell',equips(step.equipment))));
  }
  const history=(session?.plan?.steps||[]).filter(s=>s.recipeId===rid&&s.historyIds?.length);
  if(history.length)box.append(notes('Timing history',history.map(s=>el('p',{class:'note'},s.name+' · '+s.minutes+' min · ',s.historyIds.map((i,n)=>[n?', ':'',link(i,route('log',i))])))));
  return box;
}
async function makePreview() {
  if(!draft.recipeIds.length)throw Error('Choose at least one dish to preview dinner.');
  const args={...structuredClone(draft),...(session?{sessionId:session.id}:{})};
  const result=await call('preview_plan',args);preview=result.value;previewVersion=result.version;previewArgs=args;render();
  $('#preview-panel')?.scrollIntoView({block:'center'});
}
function previewPanel(){
  const p=preview;
  const box=panel(div('headrow',h2('Schedule preview'),tag(p.feasible?'Ready to save':'Needs attention')));
  box.id='preview-panel';
  if(p.feasible){
    box.append(el('p',{},'Requested '+clock(p.targetAt)+' · Projected serving '+clock(p.servingAt)+'.'));
    if(p.changes.length)box.append(table(['Changed step','Before','After'],p.changes.map(s=>[stepOf(s.recipeId,s.stepId),clock(s.before),clock(s.after)])));
    box.append(table(['Dish / step','Start','Duration','Estimate'],p.steps.slice().sort(byStart).map(s=>[nameOf(s.recipeId)+' · '+s.name,clock(s.startAt),s.minutes+' min',estimate(s)])));
    box.append(holdingNotes(p));
  }else box.append(p.conflicts.map(c=>el('p',{class:'alert'},[c.reason,c.resourceId&&equips([c.resourceId]),c.stepId&&stepOf(c.recipeId,c.stepId)].filter(Boolean).join(' · '))));
  box.append(div('actions',btn('Discard preview',()=>{dirty();render();tell('Preview discarded.');}),btn('Confirm plan',async()=>{
    const saved=await write('confirm_plan',{...previewArgs,previewId:p.previewId},previewVersion);
    await navigate(route('timeline',saved.id));tell('Plan confirmed.');
  },'primary',{disabled:!has('confirm_plan')||!p.feasible})));
  return box;
}
function estimate(s) {
  const ids=s.historyIds||[];
  return ids.length?div('',s.source+' · ',ids.map((i,n)=>[n?', ':'',link(i,route('log',i))])):(s.source||'Recipe');
}
function planPage(){
  const editable=!session||active();
  const n=el('input',{class:'meal-name','aria-label':'Meal name',maxlength:100,value:draft.name,disabled:!editable,oninput:()=>{draft.name=n.value.trim()||'Dinner';dirty();$('#preview-panel')?.remove();}});
  const setup=panel(div('toolbar',n,div('buttons',savedSelect(),link('New meal',route('plan','new'),'button'),btn('Preview schedule →',makePreview,'primary',{disabled:!editable||!draft.recipeIds.length}))),
    div('kitchen',el('span',{class:'eyebrow'},'Your kitchen'),tag('1 cook'),kitchen.equipment.map(e=>tag(e.name+(e.available?'':' · unavailable')))));
  setup.className='meal-setup panel';
  main.append(setup);
  if(!editable)main.append(hint('This meal is '+session.status+'. Open its cooking log to see the recorded result.'));
  draft.recipeIds.forEach((r,i)=>main.append(editor(r,i)));
  if(editable)main.append(div('buttons',btn('Choose a dish',openCatalog,'quiet-btn'),draft.recipeIds.length===3?hint('All three dish places are filled.'):null));
  if(preview)main.append(previewPanel());
  if(draft.recipeIds.length)main.append(recipeCards('Recipe references',draft.recipeIds,r=>small(r.steps.length+' steps · '+r.holdMinutes+' min preferred hold')));
  main.append(panel(div('headrow',h2('Saved meals'),link('View all meals',route('log',null))),sessions.slice(0,3).map(historyRow)));
}
function historyRow(s){
  const a=link('',route('log',s.id),'history-row');
  a.append(div('',el('strong',{},s.name),small(day(s.targetAt)+' · '+clock(s.targetAt))),tag(s.status));return a;
}
const byStart=(a,b)=>Date.parse(a.startAt)-Date.parse(b.startAt)||a.stepId.localeCompare(b.stepId);
const metric = (name,value)=>div('metric',el('small',{},name),el('b',{},value));
function colorIndex(r) {return 'tone'+Math.max(0,dishIds().indexOf(r))%3;}
function gantt(p) {
  const sorted=p.steps.slice().sort(byStart);
  if(!sorted.length)return hint('No scheduled steps.');
  const from=Date.parse(sorted[0].startAt),to=Math.max(...sorted.map(s=>Date.parse(s.endAt))),span=Math.max(60000,to-from);
  const chart=div('chart-inner',div('axis',el('span'),div('axis-labels',[0,.25,.5,.75,1].map(f=>el('span',{},clock(from+span*f))))));
  for(const r of dishIds()) {
    const strip=div('strip');
    for(const s of sorted.filter(x=>x.recipeId===r)){
      const bar=el('span',{class:'bar'+(s.attended?' attended':''),title:s.name+' · '+clock(s.startAt)+'–'+clock(s.endAt)},s.name);
      bar.style.left=((Date.parse(s.startAt)-from)*100/span)+'%';
      bar.style.width=((Date.parse(s.endAt)-Date.parse(s.startAt))*100/span)+'%';strip.append(bar);
    }
    chart.append(div('lane '+colorIndex(r),div('lane-name',nameOf(r)),strip));
  }
  return panel(div('legend',el('span',{},'Hands-on'),el('span',{},'Hands-off')),div('chart',chart));
}
function occupied() {
  const rows=session.occupancy.map(o=>[equips([o.resourceId]),nameOf(o.recipeId)+' · '+stepOf(o.recipeId,o.stepId),clock(o.estimatedRelease)]);
  return panel(h2('Equipment in use'),rows.length?table(['Resource','Held by','Estimated release'],rows):hint('All equipment and the cook are free.'));
}
function requireSession(){
  if(session)return true;
  main.append(panel(h2('Choose a saved meal'),link('Open the meal list',route('log',null),'button')));return false;
}
function timelinePage(){
  if(!requireSession())return;
  const p=session.plan;
  if(!p?.feasible){main.append(panel(h2('Dinner timeline'),hint('This meal has no available schedule.'),
    (p?.conflicts||[]).map(c=>el('p',{class:'alert'},[c.reason,c.resourceId,c.stepId].filter(Boolean).join(' · '))),
    link('Open the plan',route('plan'),'button')));main.append(occupied());return;}
  const steps=p.steps.slice().sort(byStart);
  main.append(panel(div('headrow',div('metrics',metric('Start cooking',clock(steps[0]?.startAt)),metric('Total time',steps.length?mins(p.servingAt,steps[0].startAt)+' min':'—'),metric('Hands-on',sum(steps.filter(s=>s.attended).map(s=>s.minutes))+' min'),metric('Serve at',clock(p.servingAt))),link('Open cook board →',route('cook'),'button primary')),
    session.needsReview?el('p',{class:'hint'},'Progress changed since this plan was saved. ',link('Review timing',route('plan'))):null));
  main.append(gantt(p));
  const rows=steps.map(s=>[rawTime(s.startAt),div('inline '+colorIndex(s.recipeId),el('span',{class:'dot'}),nameOf(s.recipeId)),s.name,s.minutes+' min',s.attended?'Hands-on':'Hands-off',equips(s.equipment)]);
  main.append(panel(h2('The ticket'),table(['Start','Dish','Step','Time','Attention','Equipment'],rows),
    div('table-note',clock(p.servingAt)+' · Serve together. Requested '+clock(p.targetAt)+'.')),occupied());
  main.append(recipeCards('Holding at service',dishIds(),r=>{
    const h=p.holding.find(item=>item.recipeId===r.id);
    return small(h?h.minutes+' min wait · '+(h.excessMinutes?h.excessMinutes+' min past preference':'Within holding preference'):'No serving estimate');
  }));
}
function reportForm(action,state) {
  const title={started:'Start step',finished:'Finish step',corrected:'Correct start'}[state];
  const obs=session.observations.find(o=>o.recipeId===action.recipeId&&o.stepId===action.stepId);
  const date=el('input',{type:'datetime-local',required:true,max:localTime(session.now),value:localTime(state==='corrected'?obs.startedAt:session.now),'aria-label':'Observed at'});
  const form=el('form',{},el('p',{},nameOf(action.recipeId)+' · '+stepOf(action.recipeId,action.stepId)),label('Observed at',date),
    el('small',{},'Kitchen clock '+day(session.now)+' · '+clock(session.now)),div('dialog-actions',el('button',{type:'submit',class:'primary'},'Save observation')));
  form.addEventListener('submit',ev=>{ev.preventDefault();guard(async()=>{
    await update('report_step',{recipeId:action.recipeId,stepId:action.stepId,state,observedAt:instant(date.value),source:'cook'},'Observation saved.');
    dialog.close();
  });});
  modal(title,form);
}
function timerForm(t) {
  const amount=el('input',{type:'number',min:1,max:1440,value:5,required:true});
  const form=el('form',{},el('p',{},nameOf(t.recipeId)+' · '+stepOf(t.recipeId,t.stepId)+' · due '+clock(t.dueAt)),label('Additional minutes',amount),
    div('dialog-actions',el('button',{type:'submit',class:'primary'},'Save extension')));
  form.addEventListener('submit',ev=>{ev.preventDefault();guard(async()=>{
    await update('extend_timer',{timerId:t.id,minutes:Number(amount.value)},'Timer extended.');dialog.close();
  });});modal('Extend timer',form);
}
function task(item,when,meta,actions=[],live=false){
  return div('task '+colorIndex(item.recipeId)+(live?' live':''),el('span',{class:'when'},when),
    div('task-body',el('span',{class:'dish-label'},nameOf(item.recipeId)),el('b',{},stepOf(item.recipeId,item.stepId)),small(meta)),div('buttons',actions));
}
function blockedText(b) {
  return [b.reason,b.resourceId&&equips([b.resourceId]),b.stepId&&(b.recipeId?stepOf(b.recipeId,b.stepId):b.stepId)].filter(Boolean).join(' · ');
}
function readiness() {
  const section=recipeCards('Ready to serve',session.dishes.map(d=>d.recipeId),r=>{
    const d=session.dishes.find(x=>x.recipeId===r.id),started=session.observations.some(o=>o.recipeId===r.id),finished=r.steps.every(s=>session.observations.some(o=>o.recipeId===r.id&&o.stepId===s.id&&o.finishedAt));
    const actions=[];
    if(active()&&!d.dropped){
      if(!d.readyAt&&has('mark_ready'))actions.push(btn('Mark ready',()=>update('mark_ready',{recipeId:r.id},r.name+' is ready.'),'compact',{disabled:!finished,title:finished?null:'Finish every step first.'}));
      if(d.readyAt&&!d.servedAt&&has('record_serving'))actions.push(btn('Record serving',()=>update('record_serving',{recipeId:r.id},r.name+' served.'),'compact primary'));
      if(!started&&has('drop_dish')&&!d.readyAt)actions.push(btn('Drop dish',()=>confirmAction('Drop '+r.name+'?','This removes the dish from the saved meal.','Drop dish',()=>update('drop_dish',{recipeId:r.id},r.name+' dropped.')),'compact'));
    }
    return div('',small(d.dropped?'Dropped':d.servedAt?'Served '+clock(d.servedAt):d.readyAt?'Ready '+clock(d.readyAt):'Cooking'),div('buttons',actions));
  });
  section.append(div('actions',link('View cooking log',route('log'),'button'),
    active()&&has('cancel_session')?btn('Cancel meal',()=>confirmAction('Cancel this meal?','This closes its active timers and preserves the cooking record.','Cancel meal',()=>update('cancel_session',{},'Meal canceled.')),'danger'):null));
  return section;
}
function cookPage(){
  if(!requireSession())return;
  const p=session.plan,remaining=Math.max(0,Math.ceil((Date.parse(session.targetAt)-Date.parse(session.now))/1000));
  const start=p?.steps?.length?Math.min(...p.steps.map(s=>Date.parse(s.startAt))):Date.parse(session.now);
  const progress=Math.max(0,Math.min(100,100*(Date.parse(session.now)-start)/Math.max(60000,Date.parse(session.targetAt)-start)));
  const hero=panel(el('span',{class:'eyebrow'},'Serve at '+clock(session.targetAt)),el('strong',{},active()?Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0'):session.status==='served'?'Dinner served':'Meal canceled'),
    el('progress',{value:Math.round(progress),max:100,'aria-label':'Time to serving'}),div('buttons',btn('Refresh kitchen',()=>loadPage(),'compact'),link('See timeline',route('timeline'),'button compact')));
  hero.className='hero panel';main.append(hero);
  const current=active()?session.observations.filter(o=>!o.finishedAt):[];
  const now=panel(h2('Now'));now.className='now-board panel';
  if(!current.length)now.append(hint(active()?'No steps have been reported underway.':'This meal has closed.'));
  for(const o of current) {
    const t=session.timers.find(x=>x.recipeId===o.recipeId&&x.stepId===o.stepId&&!x.retired);
    const controls=[];
    if(has('report_step'))controls.push(btn('Finish step',()=>reportForm(o,'finished'),'compact primary'),btn('Correct start',()=>reportForm(o,'corrected'),'compact'));
    if(t&&has('extend_timer'))controls.push(btn('Extend timer',()=>timerForm(t),'compact'));
    if(t?.due&&!t.acknowledged&&has('acknowledge_timer'))controls.push(btn('Acknowledge',()=>update('acknowledge_timer',{timerId:t.id,revision:t.revision},'Timer acknowledged.'),'compact'));
    const meta='Started '+clock(o.startedAt)+(t?' · '+(t.due?'Due ':'Until ')+clock(t.dueAt)+' · Timer v'+t.revision:'')+(t?.acknowledged?' · Acknowledged':'');
    const row=task(o,clock(o.startedAt),meta,controls,true);
    row.dataset.step=o.stepId;row.dataset.recipe=o.recipeId;if(t)row.dataset.timer=t.id;now.append(row);
  }
  main.append(now);
  const next=panel(h2('Up next'));next.className='next-board panel';
  if(!session.nextActions.length)next.append(hint('No remaining starts.'));
  for(const a of session.nextActions){
    const blockers=(a.blockedBy||[]).map(blockedText);
    const row=task(a,clock(a.startAt),blockers.length?blockers.join(' / '):'Available to start',
      has('report_step')?[btn('Start step',()=>reportForm(a,'started'),'compact',{disabled:!!blockers.length,title:blockers.join(' / ')||null})]:[]);
    row.dataset.step=a.stepId;row.dataset.recipe=a.recipeId;next.append(row);
  }
  main.append(next);
  const finished=session.observations.filter(o=>o.finishedAt);
  if(finished.length)main.append(panel(notes('Done ('+finished.length+')',finished.map(o=>task(o,clock(o.finishedAt),'Started '+clock(o.startedAt)+' · Finished '+clock(o.finishedAt))))));
  const notices=session.notices.filter(n=>!n.dismissed);
  if(notices.length)main.append(panel(h2('Timer reminders'),notices.map(n=>el('p',{class:'note'},(n.timerId||'Timer')+' · revision '+n.revision))));
  main.append(occupied(),readiness());
}
function filters(){
  const select=el('select',{'aria-label':'Filter by dish'},el('option',{value:''},'Any dish'),kitchen.recipes.map(r=>el('option',{value:r.id},r.name)));
  select.value=filter.recipeId||'';
  const from=el('input',{type:'date',value:filter.from?localTime(filter.from).slice(0,10):''});
  const to=el('input',{type:'date',value:filter.to?localTime(filter.to).slice(0,10):''});
  const form=el('form',{class:'inline'},label('From',from),label('Through',to),label('Dish',select),el('button',{type:'submit'},'Filter meals'),
    btn('Clear filters',()=>{filter={};filterRows=null;render();},'quiet-btn'));
  form.addEventListener('submit',e=>{e.preventDefault();guard(async()=>{
    if(from.value&&to.value&&from.value>to.value)throw Error('Start date must precede the end date.');
    filter={...(select.value?{recipeId:select.value}:{}),...(from.value?{from:instant(from.value+'T00:00')}:{}),
      ...(to.value?{to:new Date(Date.parse(instant(to.value+'T23:59'))+59999).toISOString()}:{})};
    filterRows=(await call('list_sessions',filter)).value.sessions;render();
  });});return form;
}
function logPage(){
  if(!session){
    main.append(panel(div('headrow',h2('Saved meals'),link('New meal',route('plan','new'),'button')),filters()));
    const rows=filterRows||sessions;main.append(panel(h2('Cooking history'),rows.length?rows.map(historyRow):hint('No meals match these dates and dish.')));return;
  }
  main.append(panel(div('headrow',h2(session.name),tag(session.status)),el('p',{},day(session.targetAt)+' · Requested '+clock(session.targetAt)+' · Projected '+clock(session.plan?.servingAt)),div('actions',link('All saved meals',route('log',null),'button compact'),link('Open cook board',route('cook'),'button compact'))));
  const rows=[];
  for(const d of session.dishes){
    const r=recipe(d.recipeId);for(const step of r.steps){
      const p=session.plan?.steps?.find(x=>x.recipeId===r.id&&x.stepId===step.id);
      const o=session.observations.find(x=>x.recipeId===r.id&&x.stepId===step.id);
      rows.push([r.name,step.name,clock(p?.startAt),clock(o?.startedAt),clock(o?.finishedAt)]);
    }
  }
  main.append(panel(h2('Planned and actual'),table(['Dish','Step','Planned start','Actual start','Finished'],rows)),
    panel(h2('Serving record'),table(['Dish','Ready','Served','Dropped'],session.dishes.map(d=>[nameOf(d.recipeId),clock(d.readyAt),clock(d.servedAt),d.dropped?'Yes':'—']))));
  const reports=session.reports;
  main.append(panel(h2('Observation history'),reports.length?table(['Received','Dish / step','Observation','Observed at','Source'],reports.map(r=>[clock(r.receivedAt),nameOf(r.recipeId)+' · '+stepOf(r.recipeId,r.stepId),r.state,clock(r.observedAt),r.source])):hint('No individual reports were recorded for this meal.')));
  const history=session.history;
  main.append(panel(h2('Session events'),history.length?history.map(h=>div('task',el('span',{class:'when'},clock(h.at)),div('task-body',el('b',{},h.action.replaceAll('_',' ')),small([h.recipeId&&nameOf(h.recipeId),h.stepId&&stepOf(h.recipeId,h.stepId),h.previous&&('Previous '+clock(h.previous)),h.observedAt&&('Observed '+clock(h.observedAt)),h.timerId,h.revision&&('Revision '+h.revision),h.dueAt&&('Due '+clock(h.dueAt)),h.servingAt&&('Serving '+clock(h.servingAt)),h.activeSteps?.map(s=>stepOf(s.recipeId,s.stepId)).join(', ')].filter(Boolean).join(' · '))))):hint('No additional session events.')));
}
boot();
function holdingNotes(p) {
  return (p.holding||[]).map(h=>el('p',{class:h.excessMinutes?'alert':'hint'},nameOf(h.recipeId)+' · '+h.minutes+' min hold'+(h.excessMinutes?' · '+h.excessMinutes+' min past preference':'')));
}
