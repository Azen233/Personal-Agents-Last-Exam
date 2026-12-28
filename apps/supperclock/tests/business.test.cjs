'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const plugin = require('../plugin.cjs');
const binding = require('../fixtures/binding.json');
const seed = require('../fixtures/minimal.json');
const id = 'dinner-7';
const stamp = hhmm => '2026-11-30T' + hhmm + ':00-08:00';
const sameTime = (a, b) => assert.equal(Date.parse(a), Date.parse(b));
const recipeIds = ['demo-rice', 'demo-fish', 'demo-greens'];
const planArgs = {sessionId: id, recipeIds, targetAt: stamp('19:00')};
const stepIds = {'demo-rice': 'cook-rice', 'demo-fish': 'steam-fish', 'demo-greens': 'cook-greens'};
function kitchen(fixture = seed) {
  let data = structuredClone(fixture), n = 0;
  const ctx = {binding, virtual_now: stamp('18:45')};
  plugin.validateSeed(ctx, data);
  function call(name, args = {}) {
    const out = plugin.handleTool(ctx, structuredClone(data), 'supperclock.' + name, args);
    plugin.validateSeed(ctx, out.data);
    data = out.data;
    return structuredClone(out.result.value);
  }
  function event(operation, payload) {
    data = plugin.applyEvent(ctx, structuredClone(data), {at: ctx.virtual_now, event_id: 'event-' + ++n, operation, payload});
    plugin.validateSeed(ctx, data);
  }
  const clock = t => {ctx.virtual_now = stamp(t);};
  const info = () => call('get_session', {id});
  const report = (recipeId, state, t) => call('report_step', {id, recipeId, stepId: stepIds[recipeId],
    state, observedAt: stamp(t)});
  const confirm = (args = planArgs) => {
    const p = call('preview_plan', args);
    return call('confirm_plan', {...args, previewId: p.previewId});
  };
  return {ctx, call, event, clock, info, report, confirm, data: () => structuredClone(data)};
}
const line = (plan, stepId) => plan.steps.find(s => s.stepId === stepId);

test('the two-burner plan keeps the target and delays the greens after an actual late start', () => {
  const k = kitchen();
  const before = k.data();
  const initial = k.call('preview_plan', planArgs);
  assert.deepEqual(k.data(), before);
  sameTime(line(initial, 'steam-fish').startAt, stamp('18:48'));
  sameTime(line(initial, 'cook-greens').startAt, stamp('18:56'));
  k.confirm();
  k.clock('18:53'); k.report('demo-fish', 'started', '18:53');
  const plan = k.call('preview_plan', planArgs);
  sameTime(plan.targetAt, stamp('19:00'));
  sameTime(plan.servingAt, stamp('19:05'));
  sameTime(line(plan, 'cook-greens').startAt, stamp('19:01'));
  assert.ok(plan.changes.some(change => change.stepId === 'cook-greens'));
  k.confirm();
  k.clock('18:59'); k.report('demo-rice', 'finished', '18:59'); k.call('mark_ready', {id, recipeId:'demo-rice'});
  assert.deepEqual(k.call('preview_plan', planArgs).holding.find(d => d.recipeId === 'demo-rice'),
    {recipeId:'demo-rice', minutes:6, excessMinutes:0});
  k.clock('19:01'); k.report('demo-greens', 'started', '19:01');
  k.clock('19:05');
  const atRing = k.info();
  assert.deepEqual(atRing.notices, []);
  assert.equal(atRing.timers.find(t => t.stepId === 'steam-fish').due, true);
  assert.deepEqual(atRing.occupancy.filter(o => o.stepId === 'steam-fish').map(o=>o.resourceId).sort(),
    ['burner-a','steamer']);
  assert.throws(() => k.call('mark_ready', {id, recipeId:'demo-fish'}), {code:'not_ready'});
  for (const r of ['demo-fish','demo-greens']) {
    k.report(r, 'finished', '19:05'); k.call('mark_ready', {id, recipeId:r});
  }
  for (const r of recipeIds) k.call('record_serving', {id,recipeId:r});
  assert.equal(k.info().status, 'served');
});

test('one burner remains occupied past the due time until reported release, then serves at 19:09', () => {
  const k = kitchen(require('../fixtures/smoke/one-burner.json'));
  k.clock('18:53'); k.report('demo-fish','started','18:53');
  const result = k.call('preview_plan', planArgs);
  sameTime(result.servingAt, stamp('19:09'));
  sameTime(line(result,'cook-greens').startAt, stamp('19:05'));
  k.clock('19:05');
  assert.throws(() => k.report('demo-greens','started','19:05'), {code:'resource_busy'});
  k.report('demo-fish','finished','19:05');
  k.report('demo-greens','started','19:05');
  sameTime(k.info().timers.find(t => t.stepId === 'cook-greens').dueAt, stamp('19:09'));
});

test('the cook and nested equipment are reserved together and unavailable equipment is explained', () => {
  const k = kitchen(require('../fixtures/smoke/attended-overlap.json'));
  const plan = k.call('preview_plan',planArgs);
  const fish = line(plan,'steam-fish'), greens = line(plan,'cook-greens');
  assert.ok(Date.parse(fish.endAt) <= Date.parse(greens.startAt) || Date.parse(greens.endAt) <= Date.parse(fish.startAt));
  k.report('demo-fish','started','18:45');
  assert.throws(() => k.report('demo-greens','started','18:45'), {code:'resource_busy'});
  assert.deepEqual(k.info().occupancy.filter(o => o.stepId === 'steam-fish').map(o => o.resourceId).sort(),
    ['burner-a','cook','steamer']);
  const missing = kitchen(require('../fixtures/smoke/missing-steamer.json'));
  const unavailable = missing.call('preview_plan',planArgs);
  assert.equal(unavailable.feasible,false);
  assert.ok(unavailable.conflicts.some(c => c.resourceId==='steamer'));
  assert.throws(() => missing.report('demo-fish','started','18:45'), {code:'unavailable'});
});

test('timers retain real starts, preserve corrections and generate at most one prompt per revision', () => {
  const k = kitchen();
  k.clock('18:53');
  const observed = {session_id:id,step_id:'steam-fish',state:'started',observed_at:stamp('18:51'),report_id:'r1'};
  k.event('cook.step_reported',observed);
  k.event('cook.step_reported',observed);
  assert.equal(k.info().reports.length,1);
  k.report('demo-fish','corrected','18:53');
  const timerId = id+'-steam-fish';
  const t = () => k.info().timers.find(x=>x.id===timerId);
  sameTime(t().dueAt,stamp('19:05'));
  const originalRevision=t().revision;
  assert.ok(k.info().history.some(h=>h.previous===stamp('18:51')));
  k.call('extend_timer',{id,timerId,minutes:3});
  const current=t().revision;
  sameTime(t().dueAt,stamp('19:08'));
  const event = revision => k.event('timer.due',{session_id:id,timer_id:timerId,revision});
  k.clock('19:05'); event(originalRevision);
  assert.equal(k.info().notices.length,0);
  assert.throws(()=>event(current),{code:'not_due'});
  k.clock('19:08'); event(current); event(current);
  assert.equal(k.info().notices.length,1);
  assert.throws(()=>k.call('acknowledge_timer',{id,timerId,revision:originalRevision}),{code:'stale_timer'});
  k.call('acknowledge_timer',{id,timerId,revision:current}); event(current);
  assert.equal(k.info().notices[0].dismissed,true);
  assert.ok(k.info().occupancy.some(o=>o.stepId==='steam-fish'));
});

test('a stale preview and an inconsistent observation cannot alter the saved meal', () => {
  const k = kitchen();
  const p = k.call('preview_plan',planArgs);
  k.event('equipment.availability_changed',{equipment_id:'burner-b',available:false});
  assert.equal(k.info().needsReview,true);
  assert.throws(()=>k.call('confirm_plan',{...planArgs,previewId:p.previewId}),{code:'infeasible'});
  k.event('equipment.availability_changed',{equipment_id:'burner-b',available:true});
  k.clock('18:46');
  assert.throws(()=>k.call('confirm_plan',{...planArgs,previewId:p.previewId}),{code:'stale_preview'});
  assert.throws(()=>k.report('demo-fish','started','18:47'),{code:'invalid_observation'});
  assert.throws(()=>k.report('demo-fish','finished','18:45'),{code:'invalid_observation'});
  assert.throws(()=>k.event('equipment.availability_changed',{account_id:'other',equipment_id:'burner-a',available:false}),
    {code:'permission_denied'});
  assert.equal(k.data().sessions[0].plan,undefined);
});

test('dropping an unstarted dish and cancelling preserve the last reported work', () => {
  const k=kitchen();
  assert.throws(()=>k.call('drop_dish',{id,recipeId:'demo-rice'}),{code:'already_started'});
  k.call('drop_dish',{id,recipeId:'demo-greens'});
  assert.throws(()=>k.report('demo-greens','started','18:45'),{code:'not_found'});
  const canceled=k.call('cancel_session',{id});
  assert.equal(canceled.status,'canceled');
  assert.deepEqual(canceled.history.at(-1).activeSteps,[{recipeId:'demo-rice',stepId:'cook-rice'}]);
  assert.ok(canceled.timers.every(t=>t.retired));
  assert.equal(canceled.observations[0].finishedAt,undefined);
  assert.throws(()=>k.report('demo-fish','started','18:45'),{code:'closed'});
});

test('median uses three matching uninterrupted prior durations, with a recipe fallback and cook override', () => {
  const f=structuredClone(seed);
  const recipe=f.recipes.find(r=>r.id==='demo-greens');
  recipe.steps.unshift({id:'trim',name:'Trim beans',minutes:5,attended:true,equipment:[],after:[]});
  recipe.steps[1].after=['trim'];
  const base=Date.parse(stamp('17:00'));
  [6,8,7,20,50].forEach((minutes,i) => {
    const end=base-(5-i)*86400000;
    f.sessions.push({id:'past-'+i,accountId:f.account_id,cookId:f.owner_person_id,name:'Earlier cooking',
      targetAt:new Date(end).toISOString(),createdAt:new Date(end-6000000).toISOString(),status:'canceled',
      canceledAt:new Date(end).toISOString(),dishes:[{recipeId:recipe.id,revision:i===3?'older':recipe.revision}],
      observations:[{recipeId:recipe.id,stepId:'trim',equipment:[],startedAt:new Date(end-minutes*60000).toISOString(),
        finishedAt:new Date(end).toISOString(),interrupted:i===4}]});
  });
  const k=kitchen(f);
  const plan=k.call('preview_plan',planArgs);
  const trim=line(plan,'trim');
  assert.equal(trim.minutes,7);
  sameTime(trim.startAt,stamp('18:49'));
  assert.deepEqual(trim.historyIds,['past-2','past-1','past-0']);
  const manual=k.call('preview_plan',{...planArgs,overrides:[{recipeId:recipe.id,stepId:'trim',minutes:9}]});
  assert.equal(line(manual,'trim').source,'override');
  assert.equal(line(manual,'trim').minutes,9);
  f.sessions.find(s=>s.id==='past-0').observations[0].equipment=['knife'];
  assert.equal(line(kitchen(f).call('preview_plan',planArgs),'trim').minutes,5);
  assert.throws(()=>k.report('demo-greens','started','18:45'),{code:'prerequisite'});
  assert.equal(k.call('list_sessions',{recipeId:recipe.id,limit:2}).sessions.length,2);
});

test('invalid household ownership, dependency cycles and impossible time order reject a seed', () => {
  for(const edit of [
    d=>{d.sessions[0].accountId='foreign';},
    d=>{d.owner_person_id='foreign';},
    d=>{d.recipes[0].steps[0].after=[d.recipes[0].steps[0].id];},
    d=>{d.sessions[0].observations[0].finishedAt=stamp('18:30');}
  ]){
    const bad=structuredClone(seed); edit(bad);
    assert.throws(()=>kitchen(bad),{code:'invalid_seed'});
  }
});

const {schedule,mealState,editMeal}=require('../src/meals.cjs');
const baseline=require('../fixtures/default.json');
const serve=stamp('19:00');
const capacities={cooks:1,burners:1,ovens:1};
const single=(name,resource,ovenTemp,attention='passive')=>({
  name,steps:[{name,minutes:5,attention,resource,ovenTemp}]
});
test('Full default catalogue, ordered names, published minutes and exact backward service',()=>{
  const value=mealState(baseline,stamp('18:45'));
  assert.equal(baseline.menus.length,3);
  assert.equal(baseline.recipes.length,13);
  assert.equal(baseline.facts.length,33);
  assert.deepEqual(value.meal.dishes[0].steps.map(s=>[s.name,s.minutes]),
    [['Preheat oven to 425°',12],['Season fillets',5],['Roast',13],['Rest',3]]);
  assert.equal(value.library.length,1);
  const meal={...value.meal,dishes:value.meal.dishes.slice(0,3)};
  const result=schedule(meal,value.kitchen,serve);
  assert.equal(result.serveAt,serve);
  sameTime(result.rows[0].startAt,stamp('18:24'));
  assert.equal(result.rows.filter(r=>r.startAt<=new Date(stamp('18:45')).toISOString() &&
    r.endAt>new Date(stamp('18:45')).toISOString()).length,3);
  for(const r of result.rows){
    const next=result.rows.find(n=>n.d===r.d && n.i===r.i+1);
    assert.equal(Date.parse(r.endAt)+r.hold*60000,Date.parse(next?.startAt||serve));
  }
});
test('Common oven temperatures share, different temperatures contend, zero equipment warns',()=>{
  const plan=(dishes,k=capacities)=>schedule({name:'Bake',dishes},k,serve);
  const tray=single('Bake','oven',400);
  assert.equal(plan([tray,tray]).rows[0].hold,0);
  const hot=single('Brown','oven',425);
  assert.equal(plan([tray,hot]).rows[0].hold,5);
  assert.equal(plan([tray,hot],{...capacities,ovens:2}).rows[0].hold,0);
  const pan=single('Fry','stove');
  assert.equal(plan([pan,pan]).rows[0].hold,5);
  assert.equal(plan([pan,tray],{...capacities,ovens:0,burners:0}).issues.length,2);
  const mix=single('Mix','none',undefined,'active');
  assert.equal(plan([mix,mix]).rows[0].hold,5);
  assert.equal(plan([mix,mix],{...capacities,cooks:2}).rows[0].hold,0);
  assert.deepEqual(plan([]).rows,[]);
});
test('Meal edits, saved copies, checklist and alerts survive reads without changing reported events',()=>{
  const data=structuredClone(baseline);
  const before=structuredClone(data.sessions);
  const edit=(action,fields={})=>editMeal(data,{action,...fields},stamp('18:45'));
  for(const m of data.menus)assert.equal(edit('sample',{id:m.id}).meal.dishes.length,m.recipeIds.length);
  const saved=edit('save',{request_id:'one'}).library[0];
  const meal={name:'Brunch',dishes:[single('Toast','oven',325)]};
  const replace={meal,kitchen:capacities,target:serve};
  const key=edit('replace',replace).plan.rows[0].key;
  assert.deepEqual(edit('check',{id:key}).checked,[key]);
  assert.equal(edit('notify').notify,true);
  assert.deepEqual(mealState(data,stamp('18:47')).checked,[key]);
  assert.deepEqual(edit('check',{id:key}).checked,[]);
  assert.throws(()=>edit('replace',{...replace,kitchen:{...capacities,cooks:0}}));
  assert.throws(()=>edit('check',{id:'bogus'}));
  assert.equal(data.workspace.meal.name,'Brunch');
  assert.equal(edit('load',saved).meal.name,'Taco night');
  edit('delete',{id:saved.id});
  assert.throws(()=>edit('load',saved));
  assert.deepEqual(data.sessions,before);
});
