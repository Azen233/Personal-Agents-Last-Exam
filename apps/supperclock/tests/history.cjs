'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const {root,load,read,connect,registry,runtime}=require('../examples/load.cjs');
const {cutoff,december,homes}=require('../data/build-history.cjs');
const when=t=>Date.parse(t);
function inspectIntervals(seed,clock) {
  const recipes=new Map(seed.recipes.map(x=>[x.id,x]));
  for(const session of seed.sessions) {
    assert.equal(session.accountId,seed.account_id);
    assert.equal(session.cookId,seed.owner_person_id);
    const busy=new Map();
    const keys=new Map(session.observations.map(o=>[o.recipeId+'/'+o.stepId,o]));
    for(const o of session.observations) {
      const step=recipes.get(o.recipeId).steps.find(x=>x.id===o.stepId);
      const start=when(o.startedAt),end=when(o.finishedAt||session.canceledAt||clock);
      assert(start<=end && end<=when(clock),session.id+' contains a future or reversed physical observation');
      for(const predecessor of step.after) assert(when(keys.get(o.recipeId+'/'+predecessor)?.finishedAt)<=start,'dependency order');
      for(const resource of [...step.equipment,...(step.attended?['cook']:[])]) {
        const intervals=busy.get(resource)||[]; intervals.push([start,end]);busy.set(resource,intervals);
      }
    }
    for(const intervals of busy.values()) {
      intervals.sort((a,b)=>a[0]-b[0]);
      intervals.forEach(([start],i)=>{if(i)assert(start>=intervals[i-1][1],'occupied resource overlaps');});
    }
    for(const dish of session.dishes) {
      if(dish.readyAt) {
        for(const step of recipes.get(dish.recipeId).steps) assert(when(keys.get(dish.recipeId+'/'+step.id)?.finishedAt)<=when(dish.readyAt));
      }
      if(dish.servedAt) assert(when(dish.servedAt)>=when(dish.readyAt) && when(dish.servedAt)<=when(clock));
      if(dish.dropped) assert(!session.observations.some(o=>o.recipeId===dish.recipeId));
    }
    if(session.status==='canceled') assert(session.dishes.every(d=>!d.servedAt));
  }
}
const ok=(r,expected)=>{assert.equal(r.status,expected,JSON.stringify(r).slice(0,600));return r;};
async function verifyPartition(stateDir,home,later) {
  const run=home+'-'+(later?'dec':'nov'),infra=connect('infra',run,stateDir),agent=connect('agent',run,stateDir);
  try {
    await Promise.all([infra.initialize(),agent.initialize()]);
    const {result,args}=await load(infra,home,later),seed=args.data,clock=later?december:cutoff;
    inspectIntervals(seed,clock);
    const after=ok(await infra.call('env.snapshot'),'ok');
    assert.equal(when(after.snapshot.virtual_now),when(clock));
    const completed=seed.sessions.filter(s=>s.status!=='active');
    const samples=[completed[0],completed[Math.floor(completed.length/2)],completed.at(-1)];
    async function readHistory() {
      const result=ok(await agent.call('supperclock.list_sessions',{}),'ok');
      assert.deepEqual(result.value.sessions.map(s=>s.id).sort(),seed.sessions.map(s=>s.id).sort());
      const output=[];
      for(const s of samples) {
        const item=ok(await agent.call('supperclock.get_session',{id:s.id}),'ok').value;
        assert.deepEqual(item.observations,s.observations);
        assert.deepEqual(item.dishes,s.dishes);assert.deepEqual(item.plan,s.plan);
        output.push({session:s.id,date:s.createdAt,planned:s.plan.servingAt,served:s.dishes.find(d=>d.servedAt)?.servedAt||null});
      }
      return output;
    }
    const examples=await readHistory();
    const foreign=read('fixtures/december/'+homes[(homes.indexOf(home)+1)%3]+'.json').sessions[0].id;
    ok(await agent.call('supperclock.get_session',{id:foreign}),'not_found');
    const decemberList=ok(await agent.call('supperclock.list_sessions',{from:'2026-12-01T00:00:00-08:00'}),'ok').value.sessions;
    assert.equal(decemberList.length,completed.filter(s=>s.createdAt.slice(0,7)==='2026-12').length);
    const reset=ok(await infra.call('env.reset',{expected_version:after.version}),'ready');
    assert(reset.version.epoch>after.version.epoch);
    const restored=ok(await infra.call('env.snapshot'),'ok');
    assert.deepEqual(restored.snapshot.data,seed);
    assert.equal(when(restored.snapshot.virtual_now),when(clock));
    assert.deepEqual(await readHistory(),examples);
    return {home,later,clock,request:args.request_id,version:result.version,reset:reset.version,
      completed:completed.length,decemberVisible:decemberList.length,examples,afterReset:'same IDs, observations, plans and serving times',
      wireBytes:Buffer.byteLength(JSON.stringify({jsonrpc:'2.0',id:12345,method:'tools/call',params:{name:'env.load_seed',arguments:args}})+'\n')};
  } finally {await Promise.allSettled([infra.close(),agent.close()]);}
}
async function main() {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sc-history-'));
  try {
    const partitions=[];
    for(const later of [false,true]) for(const home of homes) partitions.push(await verifyPartition(dir,home,later));
    for(const [index,count] of [[0,230],[3,240]])assert.equal(partitions.slice(index,index+3).reduce((n,p)=>n+p.completed,0),count);
    const files=read('evidence/history-coverage.json').fixtures;
    for(const f of files) assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,f.file))).digest('hex'),f.sha256);
    const out={transport:'PALE stdio MCP',runtime:require(path.join(runtime,'package.json')).version,partitions};
    if(process.argv.includes('--write'))fs.writeFileSync(path.join(root,'evidence/history-replay.json'),JSON.stringify(out,null,2)+'\n');
    console.log('Verified six loads, 230 November-visible and 240 year-end meals, isolation, observed ordering, all resets and sample queries.');
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
