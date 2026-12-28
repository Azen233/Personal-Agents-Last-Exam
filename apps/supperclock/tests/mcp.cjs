'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const appDir = path.resolve(__dirname, '..');
const runtime = path.resolve(process.env.PALE_RUNTIME_ROOT || path.join(appDir, '../../runtime'));
const {Client} = require(path.join(runtime, 'client.cjs'));
const {prepare} = require(path.join(runtime, 'prepare.cjs'));
const seed = require('../fixtures/minimal.json');
const binding = require('../fixtures/binding.json');
const clock = require('../fixtures/clock.json').initial_time;
const app = 'supperclock', id = 'dinner-7';
const recipeIds = ['demo-rice','demo-fish','demo-greens'];
const at = t => '2026-11-30T' + t + ':00-08:00';
const tool = n => app + '.' + n;
const sameTime = (a,b) => assert.equal(Date.parse(a), Date.parse(b));
const args = {sessionId:id, name:'Dinner for three', recipeIds, targetAt:at('19:00')};
const step = (p,id) => p.steps.find(s => s.stepId === id);
const fishReport = {id,recipeId:'demo-fish',stepId:'steam-fish',state:'started',observedAt:at('18:53')};
async function checked(client,name,input={},status='ok') {
  const result = await client.call(name,input);
  assert.equal(result.status,status,name + ' returned ' + result.status + ': ' + result.message);
  return result;
}
async function snapshot(infra) {return checked(infra,'env.snapshot');}

async function clocksAndMeal(infra, agent) {
  const initial = await snapshot(infra);
  const sharedClock = initial.snapshot.virtual_now;
  const available = (await agent.request('tools/list')).result.tools.map(t => t.name);
  assert.equal(available.length,4);
  assert.ok(available.every(name => !name.startsWith('env.')));
  await checked(agent,'env.advance_time',{},'permission_denied');
  await checked(agent,tool('report_step'),fishReport,'permission_denied');
  await checked(agent,tool('get_session'),{id},'not_found');
  const catalog=(await checked(agent,tool('get_kitchen'))).value;
  const published=require('../data/catalog.json');
  assert.equal(catalog.recipes.length,13);
  assert(catalog.menus.every(m=>m.recipeIds.every(id=>catalog.recipes.some(r=>r.id===id))));
  assert.deepEqual(catalog.menus,published.menus);
  assert.deepEqual(catalog.facts,published.facts);
  const loaded = await checked(infra,'env.load_seed',{data:seed,binding,virtual_now:clock,
    expected_version:initial.version,request_id:'load-dinner'},'ready');
  const open = await checked(infra,'env.reset',{profile:'sandbox',expected_version:loaded.version},'ready');
  let version = open.version;
  async function write(name, fields, request_id) {
    const r=await checked(agent,tool(name),{...fields,expected_version:version,request_id},'committed');
    version=r.version;
    return r;
  }
  async function advance(hhmm) {
    const r=await checked(infra,'env.advance_time',{virtual_now:at(hhmm),request_id:'clock-'+hhmm,
      expected_version:version},'committed');
    version=r.version;
  }
  async function inject(event) {
    const input={event,expected_version:version};
    const r=await checked(infra,'env.apply_event',input,'committed');
    version=r.version;
    return input;
  }
  const preview = (await checked(agent,tool('preview_plan'),args)).value;
  sameTime(step(preview,'steam-fish').startAt,at('18:48'));
  sameTime(step(preview,'cook-greens').startAt,at('18:56'));
  const firstConfirm = {...args,previewId:preview.previewId,request_id:'initial-plan',expected_version:version};
  const saved = await checked(agent,tool('confirm_plan'),firstConfirm,'committed');
  version=saved.version;
  const retry=await checked(agent,tool('confirm_plan'),firstConfirm,'committed');
  assert.deepEqual(retry,{...saved,duplicate:true});
  const collision = await checked(agent,tool('confirm_plan'),{...firstConfirm,name:'Different dinner'},'idempotency_conflict');
  await checked(agent,tool('confirm_plan'),{...firstConfirm,request_id:'old-version'},'stale_version');
  await advance('18:53');
  const observation = {event_id:'fish-reported',at:at('18:53'),operation:'cook.step_reported',
    payload:{session_id:id,step_id:'steam-fish',state:'started',observed_at:at('18:53'),report_id:'cook-01'}};
  const receipt = await inject(observation);
  assert.equal((await checked(infra,'env.apply_event',receipt,'committed')).duplicate,true);
  const duplicateInput={...observation,event_id:'same-physical-report'};
  await inject(duplicateInput);
  const changed = (await checked(agent,tool('preview_plan'),args)).value;
  sameTime(step(changed,'cook-greens').startAt,at('19:01'));
  sameTime(changed.servingAt,at('19:05'));
  const stale=await checked(agent,tool('confirm_plan'),{...firstConfirm,request_id:'old-preview',
    expected_version:version},'stale_preview');
  await write('confirm_plan',{...args,previewId:changed.previewId},'save-late-plan');
  const session = async () => (await checked(agent,tool('get_session'),{id})).value;
  assert.equal((await session()).reports.filter(r=>r.reportId==='cook-01').length,1);
  await advance('18:59');
  await write('report_step',{id,recipeId:'demo-rice',stepId:'cook-rice',state:'finished',observedAt:at('18:59')},'rice-finished');
  await write('mark_ready',{id,recipeId:'demo-rice'},'rice-ready');
  await advance('19:01');
  await write('report_step',{id,recipeId:'demo-greens',stepId:'cook-greens',state:'started',observedAt:at('19:01')},'greens-start');
  await advance('19:05');
  const ring=await session();
  assert.equal(ring.notices.length,0);
  assert.equal(ring.observations.find(o=>o.stepId==='steam-fish').finishedAt,undefined);
  assert.deepEqual(ring.occupancy.filter(o=>o.stepId==='steam-fish').map(o=>o.resourceId).sort(),['burner-a','steamer']);
  const timerId=id+'-steam-fish';
  const due={event_id:'one-ring',at:at('19:05'),operation:'timer.due',payload:{session_id:id,timer_id:timerId,revision:1}};
  await inject(due);
  await inject({...due,event_id:'same-revision-again'});
  assert.equal((await session()).notices.length,1);
  await write('acknowledge_timer',{id,timerId,revision:1},'ack');
  for(const [recipeId,stepId] of [['demo-fish','steam-fish'],['demo-greens','cook-greens']]) {
    await write('report_step',{id,recipeId,stepId,state:'finished',observedAt:at('19:05')},'finish-'+recipeId);
    await write('mark_ready',{id,recipeId},'ready-'+recipeId);
  }
  for (const recipeId of recipeIds) await write('record_serving',{id,recipeId},'serve-'+recipeId);
  const served=await session(),savedVersion=version;
  assert.equal(served.status,'served');
  const audit=(await snapshot(infra)).snapshot;
  const reset=await checked(infra,'env.reset',{expected_version:version},'ready');
  assert.equal(reset.reset_scope,app);
  assert.ok(reset.version.epoch>version.epoch);
  const restored=await snapshot(infra);
  sameTime(restored.snapshot.virtual_now,clock);
  assert.deepEqual(restored.snapshot.data,seed);
  assert.deepEqual(restored.snapshot.receipts,{});
  return {sharedClock,loadedClock:clock,loadedVersion:loaded.version,authority:{readTools:available,agentClock:'permission_denied'},
    publishedReference:{menus:catalog.menus.length,facts:catalog.facts.length},
    plan:{receipt:'initial-plan',version:saved.version,retried:retry.duplicate,changedRetry:collision.status,
      staleConfirmation:stale.status}, fishReport:{eventId:observation.event_id,reportId:'cook-01',duplicateReportCount:1},
    initial:{fish:step(preview,'steam-fish').startAt,greens:step(preview,'cook-greens').startAt},
    revised:{target:changed.targetAt,greens:step(changed,'cook-greens').startAt,service:changed.servingAt},
    atDue:{promptCountBeforeEvent:ring.notices.length,occupied:['burner-a','steamer'],observedFinish:false,
      promptCountAfterRepeat:served.notices.length},served:{status:served.status,version:savedVersion,
      receiptIds:Object.keys(audit.receipts).sort()},reset:{version:reset.version,restored:reset.reset_scope}};
}

async function oneBurner(infra,agent,second) {
  const original=await snapshot(infra), one=require('../fixtures/smoke/one-burner.json');
  const loaded=await checked(infra,'env.load_seed',{data:one,binding,virtual_now:at('18:53'),
    expected_version:original.version,request_id:'load-one'},'ready');
  const access=await checked(infra,'env.reset',{expected_version:loaded.version,profile:'sandbox'},'ready');
  const greens={...fishReport,recipeId:'demo-greens',stepId:'cook-greens'};
  const attempts=[fishReport,greens].map((row,i)=>({...row,expected_version:access.version,request_id:'racer-'+i}));
  const results=await Promise.all([agent,second].map((client,i)=>client.call(tool('report_step'),attempts[i])));
  assert.deepEqual(results.map(r=>r.status).sort(),['committed','stale_version']);
  const winner=results.find(r=>r.status==='committed');
  const loser=results[0]===winner?greens:fishReport;
  const occupied=await checked(second,tool('report_step'),{...loser,request_id:'occupied',
    expected_version:winner.version},'resource_busy');
  const after=await snapshot(infra);
  assert.equal(after.snapshot.data.sessions[0].observations.length,2);
  const reset=await checked(infra,'env.reset',{expected_version:after.version},'ready');
  const started=await checked(agent,tool('report_step'),{...fishReport,request_id:'fish-start',
    expected_version:reset.version},'committed');
  const plan=(await checked(agent,tool('preview_plan'),args)).value;
  sameTime(plan.servingAt,at('19:09'));
  const advanced=await checked(infra,'env.advance_time',{expected_version:started.version,request_id:'one-ring',
    virtual_now:at('19:05')},'committed');
  await checked(agent,tool('report_step'),{...greens,observedAt:at('19:05'),expected_version:advanced.version,
    request_id:'still-occupied'},'resource_busy');
  const released=await checked(agent,tool('report_step'),{...fishReport,state:'finished',observedAt:at('19:05'),
    expected_version:advanced.version,request_id:'release'},'committed');
  const green=await checked(second,tool('report_step'),{...greens,observedAt:at('19:05'),expected_version:released.version,
    request_id:'greens-start'},'committed');
  const due=green.value.timers.find(t=>t.stepId==='cook-greens').dueAt;
  sameTime(due,at('19:09'));
  const receipts=(await snapshot(infra)).snapshot.receipts;
  assert.ok(Object.hasOwn(receipts,'request:release'));
  return {concurrentOutcomes:results.map(r=>r.status).sort(),occupied:occupied.status,
    ownersOfBurnerA:winner.value.occupancy.filter(o=>o.resourceId==='burner-a').length,
    servingAt:plan.servingAt,confirmedRelease:{receipt:'request:release',version:released.version},greensDue:due};
}

async function timerRevision(infra,agent) {
  const baseline=await snapshot(infra);
  const reset=await checked(infra,'env.reset',{expected_version:baseline.version},'ready');
  let version=reset.version;
  async function write(name,fields,request_id,status='committed') {
    const r=await checked(agent,tool(name),{...fields,expected_version:version,request_id},status);
    if(status==='committed') version=r.version;
    return r.value;
  }
  async function ring(time,revision,eventId) {
    const event={event_id:eventId,operation:'timer.due',at:at(time),payload:{session_id:id,timer_id:timerId,revision}};
    const r=await checked(infra,'env.apply_event',{expected_version:version,event},'committed');
    version=r.version;
  }
  const timerId=id+'-steam-fish';
  const timer=s=>s.timers.find(t=>t.id===timerId);
  const started=timer(await write('report_step',{...fishReport,observedAt:at('18:51')},'observed-start'));
  const corrected=timer(await write('report_step',{...fishReport,state:'corrected'},'corrected-start'));
  const extended=timer(await write('extend_timer',{id,timerId,minutes:3},'extend'));
  assert.deepEqual([started.revision,corrected.revision,extended.revision],[1,2,3]);
  sameTime(started.dueAt,at('19:03'));
  sameTime(corrected.dueAt,at('19:05'));
  sameTime(extended.dueAt,at('19:08'));
  await write('drop_dish',{id,recipeId:'demo-fish'},'drop-active','already_started');
  const dropped=await write('drop_dish',{id,recipeId:'demo-greens'},'drop-greens');
  assert.equal(dropped.dishes.find(d=>d.recipeId==='demo-greens').dropped,true);
  await ring('19:05',2,'obsolete-ring');
  const obsolete=(await checked(agent,tool('get_session'),{id})).value;
  assert.equal(obsolete.notices.length,0);
  assert.ok(obsolete.history.some(h=>h.action==='superseded_timer' && h.revision===2));
  await write('acknowledge_timer',{id,timerId,revision:2},'ack-old','stale_timer');
  await ring('19:08',3,'current-ring');
  await ring('19:08',3,'current-ring-repeat');
  const current=await write('acknowledge_timer',{id,timerId,revision:3},'ack-current');
  assert.equal(current.notices.length,1);
  assert.equal(current.notices[0].dismissed,true);
  assert.ok(current.occupancy.some(o=>o.stepId==='steam-fish'));
  const canceled=await write('cancel_session',{id},'cancel');
  assert.equal(canceled.status,'canceled');
  assert.equal(canceled.observations.find(o=>o.stepId==='steam-fish').finishedAt,undefined);
  assert.ok(canceled.history.some(h=>h.action==='canceled' && h.activeSteps.some(s=>s.stepId==='steam-fish')));
  const audit=(await snapshot(infra)).snapshot;
  return {revisions:[started,corrected,extended].map(t=>({revision:t.revision,dueAt:t.dueAt})),
    supersededNotices:obsolete.notices.length,currentNotices:current.notices.length,
    activeAfterAcknowledgement:current.occupancy.some(o=>o.stepId==='steam-fish'),canceled:canceled.status,
    version,receiptIds:Object.keys(audit.receipts).sort()};
}

async function guards(infra, agent) {
  const base=await snapshot(infra);
  const other=structuredClone(seed);other.sessions[0].accountId='sc-jo';
  await checked(infra,'env.load_seed',{data:other,binding,expected_version:base.version},'invalid_seed');
  const future=structuredClone(seed);
  future.sessions[0].observations[0].finishedAt='2027-01-01T02:00:00Z';
  await checked(infra,'env.load_seed',{data:future,binding,expected_version:base.version},'invalid_seed');
  const payload={equipment_id:'burner-b',available:false};
  const event={at:at('19:06'),operation:'equipment.availability_changed',event_id:'equipment',payload};
  await checked(infra,'env.apply_event',{expected_version:base.version,event:{...event,payload:{...payload,account_id:'foreign'}}},
    'permission_denied');
  const malformed=await infra.call('env.apply_event',{expected_version:base.version,
    event:{...event,payload:{...payload,available:'false'}}});
  assert.ok(['invalid_event','invalid_arguments'].includes(malformed.status));
  const intact=await snapshot(infra);
  assert.deepEqual(intact.version,base.version);
  assert.deepEqual(intact.snapshot.data,base.snapshot.data);
  const disabled=await checked(infra,'env.apply_event',{expected_version:base.version,event},'committed');
  const kitchen=await checked(agent,tool('get_kitchen'));
  assert.equal(kitchen.value.equipment.find(e=>e.id==='burner-b').available,false);
  return {wrongHousehold:'invalid_seed',futureObservation:'invalid_seed',crossHouseholdEvent:'permission_denied',
    malformedEquipment:malformed.status,failedEventMutations:0,equipmentEvent:{id:event.event_id,version:disabled.version}};
}

async function main() {
  const prepared=prepare(appDir), clients=[];
  try {
    const isolated=JSON.parse(fs.readFileSync(prepared.registry,'utf8'));
    const shared=JSON.parse(fs.readFileSync(path.resolve(runtime,'../apps.registry.json'),'utf8'));
    isolated.initial_time=shared.initial_time;
    fs.writeFileSync(prepared.registry,JSON.stringify(isolated));
    async function connect(role,run) {
      const c=new Client(app,role,run,path.join(prepared.root,'state'),'supperclock-replay',{registry:prepared.registry});
      clients.push(c);await c.initialize();return c;
    }
    const infra=await connect('infra','two-burners'), agent=await connect('agent','two-burners');
    const meal=await clocksAndMeal(infra,agent);
    const otherInfra=await connect('infra','one-burner');
    const other=await connect('agent','one-burner'), second=await connect('agent','one-burner');
    const conflict=await oneBurner(otherInfra,other,second);
    const evidence={transport:'stdio MCP',runtime:require(path.join(runtime,'package.json')).version,
      account:seed.account_id,meal,oneBurner:conflict,guards:await guards(otherInfra,other),
      timerRevisions:await timerRevision(otherInfra,other)};
    const first=await snapshot(infra);
    assert.deepEqual(first.snapshot.data,seed);
    evidence.independentRunIntact=true;
    const json=JSON.stringify(evidence,null,2)+'\n';
    if(process.argv.includes('--write-report')) fs.writeFileSync(path.join(appDir,'evidence/mcp.json'),json);
    process.stdout.write(json);
  } finally {
    await Promise.all(clients.map(c=>c.close()));
    prepared.cleanup();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
