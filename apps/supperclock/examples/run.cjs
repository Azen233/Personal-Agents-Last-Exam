'use strict';
const assert = require('node:assert/strict');
const plugin = require('../plugin.cjs');
const data = structuredClone(require('../fixtures/minimal.json'));
const event = require('./scenario.json');
const ctx = {virtual_now:event.at, binding:require('../fixtures/binding.json')};
plugin.validateSeed(ctx,data);
const before=data.equipment.find(e=>e.id===event.payload.equipment_id).available;
plugin.applyEvent(ctx,data,event);
plugin.validateSeed(ctx,data);
const after=data.equipment.find(e=>e.id===event.payload.equipment_id).available;
const session=plugin.handleTool(ctx,data,'supperclock.get_session',{id:'dinner-7'}).result.value;
assert.ok(before && !after && session.needsReview);
assert.ok(session.plan.conflicts.some(c=>c.resourceId===event.payload.equipment_id));
console.log(JSON.stringify({event:event.operation,equipment:event.payload.equipment_id,before,after,
  affectedMeal:session.id,conflicts:session.plan.conflicts},null,2));
