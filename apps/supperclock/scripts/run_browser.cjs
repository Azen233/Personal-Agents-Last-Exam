'use strict';
const assert = require('node:assert/strict');
const execFile = require('node:util').promisify(require('node:child_process').execFile);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require('playwright');
const {root,runtime,registry,connect,load} = require('../examples/load.cjs');
const {start} = require(path.join(runtime,'web/server.cjs'));
const evidence=path.join(root,'evidence/browser');
const skill=path.resolve(process.env.PALE_LAYOUT_SKILL||path.join(runtime,'../skills/env/skills/gui-layout-compare/scripts'));
const mode=process.argv[2]||'interaction';
const tests=[],errors=[],receipts=[];
async function python(script,args,env={}){
  const p=await execFile(process.env.PYTHON||'python',[script,...args],{env:{...process.env,...env},encoding:'utf8',maxBuffer:8*1024*1024});
  return p.stdout;
}
async function run(){
  fs.mkdirSync(evidence,{recursive:true});
  const stateDir=fs.mkdtempSync(path.join(os.tmpdir(),'supperclock-web-'));
  const run='supperclock-browser';
  const infra=connect('infra',run,stateDir,{initialProfile:'sandbox'}),agent=connect('agent',run,stateDir);
  let host,browser;
  try{
    await infra.initialize();if(mode!=='default')await load(infra,'mina');await agent.initialize();
    host=await start({app:'supperclock',registry,run,stateDir});
    if(['layout','candidate'].includes(mode)){
      if(mode==='layout')await python(path.join(__dirname,'capture_layout.py'),['reference','--skill',skill]);
      console.log(await python(path.join(__dirname,'capture_layout.py'),['candidate','--skill',skill],{SUPPERCLOCK_ACCESS:host.accessUrl}));
      if(mode==='candidate')return;
      const dir=path.join(root,'evidence/layout');
      const cli=[path.join(dir,'reference.json'),path.join(dir,'candidate.json'),'--title','SupperClock and Convivium'];
      const measured=await python(path.join(skill,'layout_compare.py'),cli);
      fs.writeFileSync(path.join(dir,'layout-compare.txt'),measured.replace(/[ \t]+$/gm,''),'utf8');
      console.log(fs.readFileSync(path.join(dir,'layout-compare.txt'),'utf8').split('\n').slice(-3).join('\n'));return;
    }
    browser=await chromium.launch({channel:'chrome'});
    const context=await browser.newContext({viewport:{width:1440,height:900},timezoneId:'America/Los_Angeles',locale:'en-US'});
    const page=await context.newPage();page.setDefaultTimeout(10000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    page.on('response',async response=>{
      const pathname=new URL(response.url()).pathname;
      if(response.status()>=400)errors.push(response.status()+' '+pathname);
      if(pathname==='/api/call'){
        const args=response.request().postDataJSON();
        if(args.arguments?.request_id){
          const result=await response.json();
          receipts.push({origin:'GUI',operation:args.name,requestId:args.arguments.request_id,status:result.status,version:result.version});
        }
      }
    });
    const pageReady=()=>page.locator('main[data-ready]').waitFor();
    const get=async(id='dinner-salmon')=>(await agent.call('supperclock.get_session',{id})).value;
    const button=(text)=>page.getByRole('button',{name:text,exact:true});
    const goto=async p=>{await page.goto(host.url+p);await pageReady();};
    const shot=async(name)=>page.screenshot({path:path.join(evidence,name+'.jpg'),fullPage:true,type:'jpeg',quality:72});
    async function step(label,fn){await fn();tests.push(label);console.log('OK',label);}
    async function business(op,args){
      const before=await agent.call('supperclock.get_kitchen');
      const requestId='browser-replay-'+(receipts.length+1);
      const result=await agent.call('supperclock.'+op,{...args,expected_version:before.version,request_id:requestId});
      receipts.push({origin:'Agent MCP',operation:op,requestId,status:result.status,version:result.version});
      assert.equal(result.status,'committed',result.message);return result.value;
    }
    const advance=async ts=>{
      const current=await infra.call('env.snapshot');
      const result=await infra.call('env.advance_time',{virtual_now:ts,request_id:'clock-'+Date.parse(ts),expected_version:current.version});
      assert.equal(result.status,'committed',result.message);
    };
    await page.goto(host.accessUrl);await pageReady();
    if(mode==='default'){
      await step('Registry default opens all sample menus without an Infra import',async()=>{
        const k=(await agent.call('supperclock.get_kitchen')).value;
        assert.equal(k.menus.length,3);assert.equal(k.recipes.length,13);assert.equal(k.facts.length,33);
        assert.equal(await page.getByLabel('Dish name',{exact:true}).count(),4);
        assert.equal(await page.getByLabel('Step name',{exact:true}).first().inputValue(),'Preheat oven to 425°');
        await shot('07-default');
        await button('Choose a dish').click();
        await page.locator('dialog .catalog button').first().click();
        await page.locator('.dish-editor').nth(4).waitFor();
        assert.equal((await agent.call('supperclock.get_kitchen')).value.workspace.meal.dishes.length,5);
      });
      await step('Agent changes sample, browser checks a step and the shared clock reaches service',async()=>{
        await business('edit_meal',{action:'sample',id:'salmon-dinner'});
        await goto('/cook');
        await page.locator('.task.live input').first().check();
        await page.locator('summary').filter({hasText:/Done/}).first().waitFor();
        await page.waitForFunction(()=>document.querySelector('details input:checked:not(:disabled)'));
        const k=(await agent.call('supperclock.get_kitchen')).value;
        assert.equal(k.workspace.checked.length,1);
        await page.reload();await pageReady();
        assert.equal(await page.locator('details input:checked:not(:disabled)').count(),1);
        await advance('2026-11-30T19:01:00-08:00');
        await page.getByText('Dinner is served',{exact:true}).waitFor();
      });
      assert.deepEqual(errors,[]);
      fs.writeFileSync(path.join(evidence,'default.json'),JSON.stringify({browser:browser.version(),tests,receipts,errors},null,2)+'\n');
      return;
    }
    await goto('/plan/dinner-salmon');
    assert.equal(await page.evaluate(()=>location.hash),'');
    await step('Real pages, Back, Forward and reload recover the selected dinner',async()=>{
      await page.getByRole('link',{name:'Timeline',exact:true}).click();
      await page.getByRole('heading',{name:'The ticket'}).waitFor();
      await page.getByRole('link',{name:'Open cook board →'}).click();
      await page.getByRole('heading',{name:'Now',exact:true}).waitFor();
      assert.equal(await page.locator('.task.live').count(),3);
      await page.goBack();await page.getByRole('heading',{name:'The ticket'}).waitFor();
      await page.goForward();await page.getByRole('heading',{name:'Now',exact:true}).waitFor();
      await page.reload();await pageReady();assert.match(page.url(),/\/cook\/dinner-salmon$/);
    });
    await step('MCP extension persists in the GUI, GUI extension persists in MCP',async()=>{
      const session=await get(),item=session.timers.find(t=>t.recipeId==='salmon'&&!t.retired);
      const view=await business('extend_timer',{id:session.id,timerId:item.id,minutes:2});
      await button('Refresh kitchen').click();
      const r=page.locator('[data-timer="'+item.id+'"]');await r.getByText('Timer v2',{exact:false}).waitFor();
      assert.equal(view.timers.find(t=>t.id===item.id).revision,item.revision+1);
      await r.getByRole('button',{name:'Extend timer'}).click();await page.getByLabel('Additional minutes').fill('1');await button('Save extension').click();
      await r.getByText('Timer v3',{exact:false}).waitFor();
      const raw=await get();const after=raw.timers.find(t=>t.id===item.id);
      assert.equal(after.revision,item.revision+2);assert.equal(Date.parse(after.dueAt)-Date.parse(item.dueAt),3*60000);
      assert(raw.occupancy.some(o=>o.stepId===item.stepId));await shot('01-active-timer');
    });
    await step('Edit, preview and discard a revised dinner, recover after stale confirmation',async()=>{
      await goto('/plan/dinner-salmon');const meal=page.getByLabel('Meal name');
      await meal.fill('Tested name');await meal.press('Tab');
      await button('Preview schedule →').click();await page.getByRole('heading',{name:'Schedule preview'}).waitFor();
      await button('Discard preview').click();
      assert.equal((await get()).name,'Salmon dinner');
      await button('Preview schedule →').click();await button('Confirm plan').waitFor();
      const t=(await get()).timers.find(x=>!x.retired);
      await business('extend_timer',{id:'dinner-salmon',timerId:t.id,minutes:1});
      await button('Confirm plan').click();await page.getByRole('status').getByText(/kitchen changed/i).waitFor();
      await button('Preview schedule →').click();await button('Confirm plan').click();
      await page.getByRole('heading',{name:'The ticket'}).waitFor();assert.equal((await get()).name,'Tested name');
      await shot('02-revised-ticket');
    });
    await step('Recipe picker, duration override and new meal confirmation',async()=>{
      await goto('/plan/new');await page.getByLabel('Meal name').fill('Browser dinner');
      await button('In 45 min').click();
      await button('Choose a dish').click();
      await page.getByText('Published menus',{exact:true}).click();
      await page.locator('dialog details').getByText('Sunday roast chicken',{exact:true}).waitFor();
      await shot('03-recipe-picker');
      await button('Add '+(await agent.call('supperclock.get_kitchen')).value.recipes.find(r=>r.id==='lemon-butter').name).click();
      const minutes=page.locator('.step-line input').first();await minutes.fill('8');await minutes.press('Tab');
      await button('Preview schedule →').click();await button('Confirm plan').click();
      await page.getByRole('heading',{name:'The ticket'}).waitFor();
      const newId=page.url().split('/').pop(),s=await get(newId);
      assert.equal(s.plan.steps[0].minutes,8);
      await goto('/cook/'+newId);
      await button('Drop dish').click();await page.locator('dialog').getByRole('button',{name:'Keep editing'}).click();
      await button('Cancel meal').click();await page.locator('dialog').getByRole('button',{name:'Cancel meal'}).click();
      await page.getByText('Meal canceled',{exact:true}).waitFor();
      assert.equal((await get(newId)).status,'canceled');
    });
    await step('Correct an observed start and compare the cooking log against MCP history',async()=>{
      await goto('/cook/dinner-salmon');
      const r=page.locator('.task.live[data-recipe="salmon"]');
      await r.getByRole('button',{name:'Correct start'}).click();
      await page.getByLabel('Observed at').fill('2026-11-30T18:45');await button('Save observation').click();
      await page.getByRole('status').getByText('Observation saved.').waitFor();
      await page.getByRole('link',{name:'Cooking log',exact:true}).click();await pageReady();
      await page.getByRole('heading',{name:'Planned and actual'}).waitFor();
      const s=await get(),correction=s.history.find(h=>h.action==='corrected_start');
      assert(correction);assert.equal(correction.stepId,s.reports.at(-1).stepId);
      assert.equal(await page.getByText('corrected start',{exact:true}).count(),1);
      assert(await page.getByText(/Previous 6:44 PM/).isVisible());await shot('04-cooking-log');
      fs.writeFileSync(path.join(evidence,'log-replay.json'),JSON.stringify({session:s.id,planned:s.plan.steps.find(p=>p.stepId===correction.stepId&&p.recipeId===correction.recipeId),actual:s.observations.find(o=>o.recipeId===correction.recipeId&&o.stepId===correction.stepId),correction,report:s.reports.at(-1),receipt:receipts.filter(r=>r.operation==='supperclock.report_step').at(-1)},null,2)+'\n');
      await page.getByRole('link',{name:'All saved meals'}).click();await page.getByLabel('Filter by dish').selectOption('salmon');
      await page.getByLabel('From',{exact:true}).fill('2026-11-30');await page.getByLabel('Through').fill('2026-11-30');await button('Filter meals').click();
      await page.waitForFunction(()=>document.querySelectorAll('.history-row').length===1);
      await page.getByRole('link',{name:/Tested name/}).waitFor();
      await button('Clear filters').click();assert(await page.locator('.history-row').count()>1);
    });
    await step('Due acknowledgement, finish, readiness and serving share the same clock and data',async()=>{
      await advance('2026-11-30T19:10:00-08:00');await goto('/cook/dinner-salmon');
      const rice=page.locator('.task.live[data-recipe="rice"]');await rice.getByRole('button',{name:'Acknowledge'}).click();
      await rice.getByText(/Acknowledged/).waitFor();
      await rice.getByRole('button',{name:'Finish step'}).click();await button('Save observation').click();
      await page.getByRole('status').getByText('Observation saved.').waitFor();
      const beans=page.locator('.task.live[data-recipe="green-beans"]');
      await beans.getByRole('button',{name:'Finish step'}).click();await button('Save observation').click();await beans.waitFor({state:'detached'});
      const fluff=page.locator('.task[data-recipe="rice"]').filter({has:page.getByRole('button',{name:'Start step'})});
      await fluff.getByRole('button',{name:'Start step'}).click();await button('Save observation').click();
      const cooking=page.locator('.task.live[data-recipe="rice"]');
      await cooking.getByRole('button',{name:'Finish step'}).click();await button('Save observation').click();await cooking.waitFor({state:'detached'});
      const ready=page.locator('.recipe-card').filter({hasText:'Rice'}).filter({has:button('Mark ready')});
      await ready.getByRole('button',{name:'Mark ready'}).click();
      const serve=page.locator('.recipe-card').filter({hasText:'Rice'}).filter({has:button('Record serving')});
      await serve.getByRole('button',{name:'Record serving'}).click();await page.getByText('Served 7:10 PM',{exact:true}).waitFor();
      const dish=(await get()).dishes.find(d=>d.recipeId==='rice'); assert(dish.readyAt&&dish.servedAt);
      await shot('05-served-dish');
    });
    await step('Mobile direct links preserve the same record without document overflow',async()=>{
      await page.setViewportSize({width:390,height:844});
      for(const v of ['plan','timeline','cook','log']){
        await goto('/'+v+'/dinner-salmon');assert.equal(await page.locator('main').getAttribute('data-view'),v);
        const overflow=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1?[]:Array.from(document.querySelectorAll('body *')).filter(n=>n.getBoundingClientRect().right>innerWidth+1&&!n.closest('.scroll-table,.chart')).map(n=>n.tagName+'.'+n.className).slice(0,12));
        assert.deepEqual(overflow,[],v+' overflow: '+overflow.join(','));
      }
      await shot('06-mobile-log');
    });
    await step('Drop an unstarted dish and reject a conflicting drop of a started dish',async()=>{
      await goto('/plan/new');await button('In 1½ h').click();await button('In 2 h').click();
      await page.getByLabel('Everything ready at').fill('2026-11-30T21:00');await page.getByLabel('Everything ready at').press('Tab');
      await button('Choose a dish').click();await button('Add Salmon').click();
      await button('Remove Salmon').click();assert.equal(await page.locator('.dish-editor').count(),0);
      await button('Choose a dish').click();await button('Add Salmon').click();
      await button('Choose a dish').click();await button('Add Rice from Weeknight salmon dinner').click();
      await button('Preview schedule →').click();await button('Confirm plan').click();await page.getByRole('heading',{name:'The ticket'}).waitFor();
      const newId=page.url().split('/').pop();await goto('/plan/'+newId);
      await button('Remove Rice').click();await page.locator('dialog').getByRole('button',{name:'Drop dish'}).click();
      await page.getByRole('status').getByText('Rice dropped.').waitFor();
      assert((await get(newId)).dishes.find(d=>d.recipeId==='rice').dropped);
      await goto('/plan/dinner-salmon');assert(await button('Remove Salmon').isDisabled());
      const before=await agent.call('supperclock.get_session',{id:'dinner-salmon'});
      const denied=await agent.call('supperclock.drop_dish',{id:'dinner-salmon',recipeId:'salmon',request_id:'started-drop',expected_version:before.version});
      assert.equal(denied.status,'already_started');assert.deepEqual(denied.version,before.version);
      receipts.push({origin:'Agent MCP',operation:'drop_dish',requestId:'started-drop',status:denied.status,version:denied.version});
    });
    await step('Observer can read and preview while writes are denied by the business policy',async()=>{
      const before=await infra.call('env.snapshot');
      assert.equal((await infra.call('env.reset',{profile:'scenario',expected_version:before.version})).status,'ready');
      await goto('/plan/dinner-salmon');await button('Preview schedule →').click();
      assert(await button('Confirm plan').isDisabled());await goto('/cook/dinner-salmon');
      assert.equal(await button('Finish step').count(),0);assert.equal(await button('Cancel meal').count(),0);
      const old=await agent.call('supperclock.get_session',{id:'dinner-salmon'});
      const result=await agent.call('supperclock.cancel_session',{id:'dinner-salmon',request_id:'observer-cancel',expected_version:old.version});
      assert.equal(result.status,'permission_denied');assert.deepEqual((await agent.call('supperclock.get_session',{id:'dinner-salmon'})).version,old.version);
      receipts.push({origin:'Agent MCP',operation:'cancel_session',requestId:'observer-cancel',status:result.status,version:old.version});
    });
    assert.deepEqual(errors,[]);
    fs.writeFileSync(path.join(evidence,'interaction.json'),JSON.stringify({browser:browser.version(),run,account:'sc-mina',viewport:[1440,900],mobileViewport:[390,844],tests,receipts,errors},null,2)+'\n');
  }finally{
    await browser?.close();await host?.close();await agent.close();await infra.close();
    fs.rmSync(stateDir,{recursive:true,force:true});
  }
}
run().catch(e=>{console.error((e.stack||String(e)).replace(/#access=[a-f0-9]+/g,'#access=[redacted]'));process.exitCode=1;});
