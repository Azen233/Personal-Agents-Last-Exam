'use strict';
// These small authored cases exercise the scheduling contract independently of the public catalogue.
const fs = require('node:fs');
const path = require('node:path');
const at = minute => '2026-11-30T' + minute + ':00-08:00';
const seed = {account_id: 'sc-mina', owner_person_id: 'person-mina',
  equipment: [['burner-a', 'Front burner'], ['burner-b', 'Back burner'], ['steamer', 'Steamer basket'], ['rice-cooker', 'Rice cooker']]
    .map(([id, name]) => ({id, name, available: true})), recipes: [], sessions: [], notices: []};
for (const [id, name, step, minutes, attended, equipment, holdMinutes] of [
  ['demo-rice', 'Steamed rice', 'cook-rice', 19, false, ['rice-cooker'], 10],
  ['demo-fish', 'Steamed fish', 'steam-fish', 12, false, ['burner-a', 'steamer'], 2],
  ['demo-greens', 'Prepared greens', 'cook-greens', 4, true, ['burner-b'], 0]]) {
  seed.recipes.push({id, name, revision:'1', holdMinutes, steps:[{id:step, name, minutes, attended, equipment, after:[]}]});
}
const session = {id:'dinner-7', name:'Dinner for three', accountId:'sc-mina', cookId:'person-mina',
  createdAt:at('18:35'), targetAt:at('19:00'), status:'active', dishes:seed.recipes.map(r=>({recipeId:r.id,revision:r.revision})),
  observations:[{recipeId:'demo-rice',stepId:'cook-rice',startedAt:at('18:40'),equipment:['rice-cooker'],source:'cook'}],
  timers:[{id:'dinner-7-cook-rice',recipeId:'demo-rice',stepId:'cook-rice',dueAt:at('18:59'),revision:1,acknowledged:false}],
  reports:[], history:[]};
seed.sessions.push(session);
function variant(name) {
  const result = structuredClone(seed);
  const greens = result.recipes[2].steps[0];
  if(name==='one-burner') { greens.equipment=['burner-a']; result.equipment[1].available=false; }
  if(name==='attended-overlap') result.recipes[1].steps[0].attended=true;
  if(name==='occupied-burner') { greens.equipment=['rice-cooker']; }
  if(name==='cancel-before-start') {
    result.sessions[0].observations=[]; result.sessions[0].timers=[];
  }
  if(name==='missing-steamer') result.equipment.find(x=>x.id==='steamer').available=false;
  return result;
}
if(require.main===module) {
  const fixtures=path.join(__dirname,'../fixtures');
  fs.mkdirSync(path.join(fixtures,'smoke'),{recursive:true});
  for(const name of ['two-burner','one-burner','attended-overlap','occupied-burner','cancel-before-start','missing-steamer']) {
    const file=name==='two-burner'?'minimal.json':'smoke/'+name+'.json';
    fs.writeFileSync(path.join(fixtures,file),JSON.stringify(variant(name),null,2)+'\n');
  }
}
module.exports={variant};
