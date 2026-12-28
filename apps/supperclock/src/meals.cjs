'use strict';
const {fail} = require('./model.cjs');
const {duration} = require('./planner.cjs');

function fromMenu(data, menu) {
  return {name:menu.name,dishes:menu.recipeIds.map(id=>{
    const recipe=data.recipes.find(r=>r.id===id);
    return {name:recipe.name,steps:recipe.steps.map(step=>({
      name:step.label||step.name, minutes:step.minutes, attention:step.attended?'active':'passive',
      resource:step.sourceEquipment||'none', ...(step.ovenF?{ovenTemp:step.ovenF}:{})
    }))};
  })};
}

function validateMeal(meal, kitchen) {
  const text=v=>typeof v==='string' && v.length<=120;
  const count=(n,max)=>Number.isInteger(n) && n>=0 && n<=max;
  if(!text(meal?.name)||!Array.isArray(meal.dishes)||meal.dishes.length>24||
    !count(kitchen?.cooks,6)||!kitchen.cooks||!count(kitchen.burners,8)||!count(kitchen.ovens,3)) fail('invalid_arguments','Check meal and kitchen quantities.');
  let total=0;
  for(const dish of meal.dishes) {
    if(!text(dish?.name)||!Array.isArray(dish.steps)||(total+=dish.steps.length)>128)
      fail('invalid_arguments','Use at most 128 steps per meal.');
    for(const s of dish.steps) {
      if(!text(s?.name)||!count(s.minutes,480)||!s.minutes||!['active','passive'].includes(s.attention)||
        !['none','stove','oven'].includes(s.resource)||(s.resource==='oven' && (!count(s.ovenTemp??350,550)||(s.ovenTemp??350)<150)))
        fail('invalid_arguments','Check step names, durations, attention and equipment.');
    }
  }
}

// Each dish offers its last unscheduled step. Earlier positions become eligible
// only after their successor has a start. Minutes are offsets before service.
function schedule(meal,kitchen,target) {
  validateMeal(meal,kitchen);
  const deadlines=meal.dishes.map(()=>0);
  const cursor=meal.dishes.map(d=>d.steps.length-1);
  const load=new Map(), rows=[],issues=[];
  const at=m=>new Date(Date.parse(target)+m*60000).toISOString();
  while(cursor.some(i=>i>=0)) {
    const options=cursor.flatMap((i,d)=>i<0?[]:[{d,i,step:meal.dishes[d].steps[i],due:deadlines[d]}]);
    options.sort((a,b)=>b.due-a.due||b.step.minutes-a.step.minutes||
      Number(b.step.attention==='active')-Number(a.step.attention==='active'));
    const {d,i,step,due}=options[0], dish=meal.dishes[d].name;
    const hands=step.attention==='active', stove=step.resource==='stove', oven=step.resource==='oven';
    const temp=step.ovenTemp??350;
    for(const [needed,resource] of [[hands,'cooks'],[stove,'burners'],[oven,'ovens']]) {
      if(needed&&!kitchen[resource])issues.push(dish+' · '+step.name+' needs '+resource+' but the kitchen has none. Check this time manually.');
    }
    let end=due;
    for(let m=end-1;m>=end-step.minutes && end-step.minutes>=-1440;m--) {
      const slot=load.get(m);
      if(!slot)continue;
      if((hands&&kitchen.cooks&&slot.cooks>=kitchen.cooks)||
         (stove&&kitchen.burners&&slot.burners>=kitchen.burners)||
         (oven&&kitchen.ovens&&!slot.temperatures.has(temp)&&slot.temperatures.size>=kitchen.ovens))end=m;
    }
    if(end-step.minutes < -1440) {
      issues.push(dish+' · '+step.name+' exceeds the one-day planning window. Check conflicts manually.');
      end=due;
    }
    const start=end-step.minutes;
    for(let m=start;m<end;m++){
      if(!load.has(m))load.set(m,{cooks:0,burners:0,temperatures:new Set()});
      const slot=load.get(m);
      if(hands)slot.cooks++;
      if(stove)slot.burners++;
      if(oven)slot.temperatures.add(temp);
    }
    rows.push({dish, ...step, d,i,key:d+'-'+i, startAt:at(start),endAt:at(end),hold:due-end});
    cursor[d]--;deadlines[d]=start;
  }
  rows.sort((a,b)=>Date.parse(a.startAt)-Date.parse(b.startAt)||Date.parse(a.endAt)-Date.parse(b.endAt));
  return {rows,issues,serveAt:target};
}

function initial(data,now) {
  const sample=data.menus?.[0];
  const prior=data.sessions.filter(s=>s.status==='served' && Date.parse(s.targetAt)<=Date.parse(now) &&
    s.dishes.length>1 && s.dishes.every(d=>data.recipes.some(r=>r.id===d.recipeId))).at(-1);
  const library=prior?[{id:'saved-'+prior.id,savedAt:prior.targetAt,
    meal:fromMenu(data,{name:prior.name,recipeIds:prior.dishes.map(d=>d.recipeId)})}]:[];
  return {meal:sample?fromMenu(data,sample):{name:'Dinner',dishes:[]},
    target:data.sessions.find(s=>s.status==='active')?.targetAt || new Date(Date.parse(now)+3600000).toISOString(),
    kitchen:{cooks:1,burners:4,ovens:1},library,checked:[],notify:false};
}
function mealState(data,now) {
  const state=data.workspace||initial(data,now);
  const plan=schedule(state.meal,state.kitchen,state.target);
  const estimates=[];
  for(const [d,dish] of state.meal.dishes.entries()) {
    const r=data.recipes.find(x=>x.name===dish.name && x.steps.length===dish.steps.length &&
      x.steps.every((s,i)=>(s.label||s.name)===dish.steps[i].name));
    if(!r)continue;
    for(const [i,step] of r.steps.entries()){
      const estimate=duration(data,null,r,step,Date.parse(now));
      if(estimate.source==='history')estimates.push({d,i,...estimate});
    }
  }
  return {...state,plan,estimates};
}
function editMeal(data,args,now) {
  const state=structuredClone(data.workspace||initial(data,now));
  const index=state.library.findIndex(entry=>entry.id===args.id);
  switch(args.action) {
    case 'replace':
      validateMeal(args.meal,args.kitchen);
      if(!Number.isFinite(Date.parse(args.target)))fail('invalid_arguments','Choose a valid serving time.');
      const {cooks,burners,ovens}=args.kitchen;
      state.meal={name:args.meal.name,dishes:args.meal.dishes.map(d=>({name:d.name,
        steps:d.steps.map(({name,minutes,attention,resource,ovenTemp})=>({name,minutes,attention,resource,
          ...(resource==='oven'?{ovenTemp:ovenTemp??350}:{})}))}))};
      state.kitchen={cooks,burners,ovens};state.target=args.target;state.checked=[];
      break;
    case 'sample': {
      const sample=data.menus?.find(m=>m.id===args.id);
      if(!sample)fail('not_found','Choose a published meal.');
      state.meal=fromMenu(data,sample);state.checked=[];break;
    }
    case 'save': {
      const entry={id:'saved-'+require('node:crypto').createHash('sha256').update(args.request_id).digest('hex').slice(0,20),meal:structuredClone(state.meal),savedAt:now};
      state.library=[entry,...state.library].slice(0,30);break;
    }
    case 'load':
    case 'delete':
      if(index<0)fail('not_found','Saved meal unavailable.');
      if(args.action==='load'){state.meal=structuredClone(state.library[index].meal);state.checked=[];}
      else state.library.splice(index,1);
      break;
    case 'check': {
      if(!schedule(state.meal,state.kitchen,state.target).rows.some(row=>row.key===args.id))
        fail('not_found','Unknown scheduled step.');
      const checks=new Set(state.checked);
      if(checks.has(args.id))checks.delete(args.id);else checks.add(args.id);
      state.checked=[...checks];break;
    }
    case 'notify':state.notify=!state.notify;break;
    default:fail('invalid_arguments','Unknown meal action.');
  }
  data.workspace=state;
  return mealState(data,now);
}
module.exports={editMeal,mealState,schedule,fromMenu};
