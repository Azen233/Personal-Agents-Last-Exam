'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const zone = 'America/Los_Angeles';
const cutoff = '2026-11-30T18:45:00-08:00';
const december = '2026-12-31T23:59:00-08:00';
const homes = ['mina', 'jo', 'ren'];
const formatter = new Intl.DateTimeFormat('en-CA', {timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZoneName:'longOffset'});
function local(ms) {
  const p=Object.fromEntries(formatter.formatToParts(ms).map(x=>[x.type,x.value]));
  return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second+p.timeZoneName.replace('GMT','');
}
function clockAt(year,month,day,hour,minute) {
  const utc=Date.UTC(year,month-1,day,hour+8,minute);
  return Date.parse(local(utc).slice(0,10)+'T'+String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0')+':00'+local(utc).slice(-6));
}
function pickIndex(seed) {
  let state=seed;
  return limit=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return Math.floor(state*limit/4294967296);};
}
function write(rel,data,pretty=false) {
  const dest=path.join(root,rel);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest,JSON.stringify(data,null,pretty?2:0)+'\n');
}
function orderedSteps(recipe) {
  const pending=recipe.steps.slice(), done=new Set(), result=[];
  while(pending.length) {
    const i=pending.findIndex(s=>s.after.every(a=>done.has(a)));
    assert(i>=0,'Invalid prerequisites in '+recipe.id);
    const [s]=pending.splice(i,1); result.push(s);done.add(s.id);
  }
  return result;
}
function kitchen(catalog,home) {
  const ids=new Set(['burner-a','burner-b','steamer','rice-cooker',...catalog.recipes.flatMap(r=>r.steps.flatMap(s=>s.equipment))]);
  return Array.from(ids).sort().map(id=>({id,name:id.replaceAll('-',' '),
    available:!(home==='jo' && ['burner-b','rice-cooker'].includes(id) || home==='ren' && id==='rice-cooker')}));
}
function simulate(catalog) {
  const roll=pickIndex(351), rows=[];
  for(let m=0;m<24;m++) {
    const year=2025+Math.floor(m/12),month=m%12+1;
    const days=new Set();
    const lastDay=m===22?29:new Date(Date.UTC(year,month,0)).getUTCDate();
    while(days.size<10) days.add(1+roll(lastDay));
    let i=0;
    for(const day of [...days].sort((a,b)=>a-b)) {
      const n=10*m+i++,home=homes[(m+n)%3],equipment=kitchen(catalog,home);
      const usable=new Set(equipment.filter(x=>x.available).map(x=>x.id));
      const options=catalog.recipes.filter(r=>r.steps.every(s=>s.equipment.every(e=>usable.has(e))));
      const selected=[];
      const count=Math.min(1+roll(3),options.length);
      for(let j=0;j<count;j++) {
        const k=(roll(options.length)+m+j)%options.length;
        selected.push(...options.splice(k,1));
      }
      assert(selected.length);
      const weekend=[0,6].includes(new Date(Date.UTC(year,month-1,day)).getUTCDay());
      const target=clockAt(year,month,day,(weekend?18:19)+(home==='jo'?-1:0),[0,10,15,20,30,45][roll(6)]);
      const duration=selected.flatMap(r=>r.steps).reduce((s,t)=>s+t.minutes,0);
      let cursor=target-(duration+roll(14))*60000;
      const id='meal-'+String(n+1).padStart(3,'0');
      const canceled=n%31===11,drop=!canceled && selected.length>1 && n%9===2;
      const session={id,name:selected.map(r=>r.name).join(' & '),accountId:'sc-'+home,cookId:'person-'+home,
        createdAt:local(cursor-5*60000),targetAt:local(target),status:canceled?'canceled':'served',dishes:[],observations:[],reports:[]};
      let planned=target-duration*60000;
      const steps=selected.flatMap(r=>orderedSteps(r).map(step=>{
        const startAt=local(planned);planned+=step.minutes*60000;
        return {recipeId:r.id,stepId:step.id,name:step.label||step.name,minutes:step.minutes,equipment:step.equipment,
          attended:step.attended,startAt,endAt:local(planned),source:'recipe',historyIds:[]};
      }));
      session.plan={sessionId:id,name:session.name,targetAt:local(target),servingAt:local(planned),feasible:true,
        steps,holding:[],changes:[],conflicts:[],overrides:[]};
      for(const [rIndex,r] of selected.entries()) {
        const dish={recipeId:r.id,revision:r.revision};session.dishes.push(dish);
        if(drop && rIndex===selected.length-1){dish.dropped=true;continue;}
        if(canceled && session.observations.length) continue;
        for(const [sIndex,step] of orderedSteps(r).entries()) {
          if(canceled && session.observations.length) break;
          const delay=roll(3),elapsed=Math.max(1,step.minutes+(step.attended?homes.indexOf(home)-1:0)+roll(5)-2);
          cursor+=delay*60000;
          const startedAt=local(cursor),oid=id+'-'+rIndex+'-'+sIndex;
          const observed={id:oid,recipeId:r.id,stepId:step.id,equipment:step.equipment.slice(),startedAt,source:'cook',interrupted:n%19===2 && sIndex===0};
          session.observations.push(observed);
          if(n%13===1 && sIndex===0) {
            session.reports.push({id:'correction-'+oid,recipeId:r.id,stepId:step.id,state:'corrected',originalAt:local(cursor-60000),observedAt:startedAt,source:'cook'});
          }
          cursor+=elapsed*60000;
          if(!canceled) observed.finishedAt=local(cursor);
        }
        if(!canceled) dish.readyAt=local(cursor);
      }
      if(canceled) session.canceledAt=local(cursor);
      else {
        const serve=local(cursor+roll(6)*60000);
        for(const dish of session.dishes) if(!dish.dropped) dish.servedAt=serve;
      }
      rows.push(session);
    }
  }
  return rows;
}
function binding(home) {
  const person='person-'+home;
  return {people:[{person_id:person,name:home[0].toUpperCase()+home.slice(1)}],
    accounts:[{app_id:'supperclock',account_id:'sc-'+home,owner_person_id:person}],objects:{}};
}
function active(catalog,home) {
  const ids=['salmon','rice','green-beans'];
  const dishes=ids.map(id=>catalog.recipes.find(r=>r.id===id)).filter(Boolean);
  assert.equal(dishes.length,3);
  // Synthetic physical reports at or before the clock. Cook and equipment intervals meet at their endpoints.
  const at=hhmm=>'2026-11-30T'+hhmm+':00-08:00';
  const observed=[['salmon',1,'18:27','18:39'],['rice',1,'18:24','18:27'],['rice',2,'18:27','18:45'],
    ['salmon',2,'18:39','18:44'],['salmon',3,'18:44'],['rice',3,'18:45'],['green-beans',1,'18:45']];
  const observations=observed.map(([recipeId,i,start,end])=>{
    const step=dishes.find(r=>r.id===recipeId).steps[i-1];
    return {recipeId,stepId:step.id,equipment:step.equipment,startedAt:at(start),
      ...(end?{finishedAt:at(end)}:{}),source:'cook'};
  });
  const timers=observations.filter(o=>!o.finishedAt).map(o=>{
    const step=dishes.find(r=>r.id===o.recipeId).steps.find(s=>s.id===o.stepId);
    return {id:'dinner-salmon-'+o.stepId,recipeId:o.recipeId,stepId:o.stepId,revision:1,
      dueAt:local(Date.parse(o.startedAt)+step.minutes*60000),acknowledged:false};
  });
  return {id:'dinner-salmon',name:'Salmon dinner',accountId:'sc-'+home,cookId:'person-'+home,
    targetAt:at('19:00'),createdAt:at('18:20'),status:'active',
    dishes:dishes.map(r=>({recipeId:r.id,revision:r.revision})),observations,reports:[],timers};
}
function materialize(catalog,rows,home,later) {
  const cutoffMs=Date.parse(later?december:cutoff);
  const completed=rows.filter(s=>s.accountId==='sc-'+home && Date.parse(s.createdAt)<=cutoffMs);
  const sessions=completed.slice();
  if(home==='mina'&&!later)sessions.push(active(catalog,home));
  return {account_id:'sc-'+home,owner_person_id:'person-'+home,equipment:kitchen(catalog,home),...catalog,sessions,notices:[]};
}
function privateRecords(rows) {
  return {menus:[],recipes:[],facts:[],households:homes.map(id=>({id:'sc-'+id})),...Object.fromEntries([
    ['sessions',rows.map(s=>({id:s.id,at:s.createdAt,account:s.accountId,status:s.status}))],
    ['observations',rows.flatMap(s=>s.observations.map(o=>({id:o.id,at:o.startedAt,session:s.id,step:o.stepId})))],
    ['servings',rows.flatMap(s=>s.dishes.filter(d=>d.servedAt).map(d=>({id:s.id+'-served-'+d.recipeId,at:d.servedAt,session:s.id,recipe:d.recipeId})))],
    ['corrections',rows.flatMap(s=>s.reports.map(r=>({id:r.id,at:r.observedAt,session:s.id})))]
  ])};
}
function main() {
  const catalog=require('./catalog.json'),rows=simulate(catalog),privateRows=privateRecords(rows);
  const byMonth={};
  for(const key of ['sessions','observations','servings','corrections']) {
    for(const record of privateRows[key]) { const m=record.at.slice(0,7);(byMonth[m]??={});byMonth[m][key]=(byMonth[m][key]||0)+1; }
  }
  assert.equal(rows.length,240);assert.equal(Object.values(byMonth).filter(m=>m.sessions>=6).length,24);
  const fixtures=[];
  for(const home of homes) {
    write('fixtures/bindings/'+home+'.json',binding(home),true);
    for(const later of [false,true]) {
      const seed=materialize(catalog,rows,home,later),rel='fixtures/'+(later?'december/':'households/')+home+'.json';
      write(rel,seed);
      const bytes=fs.readFileSync(path.join(root,rel));
      assert(bytes.length<2*1024*1024);fixtures.push({file:rel,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),clock:later?december:cutoff,
        completed:seed.sessions.filter(s=>s.status!=='active').length});
    }
  }
  assert.equal(fixtures.filter((_,i)=>i%2===0).reduce((s,x)=>s+x.completed,0),230);
  const standard=materialize(catalog,rows,'mina',false);
  // A shared world may start on November 18. Retain upcoming active work but hide its reports until load.
  standard.sessions=standard.sessions.filter(s=>s.status==='active'||s.createdAt.slice(0,10)<'2026-11-18');
  const upcoming=standard.sessions.find(s=>s.status==='active');
  upcoming.observations=[];
  upcoming.timers=[];
  write('fixtures/default.json',standard);
  write('evidence/data/private-records.json',privateRows);
  write('evidence/history-coverage.json',{generator:'1.0.0',seed:351,timezone:zone,cutoff,december,byMonth,fixtures,
    distinctSessionDates:new Set(rows.map(s=>s.createdAt.slice(0,10))).size,
    statuses:Object.fromEntries(['served','canceled'].map(k=>[k,rows.filter(s=>s.status===k).length])),
    droppedDishes:rows.flatMap(s=>s.dishes).filter(d=>d.dropped).length,interruptedSteps:rows.flatMap(s=>s.observations).filter(o=>o.interrupted).length},true);
}
if(require.main===module) main();
module.exports={binding,cutoff,december,homes,materialize,simulate};
