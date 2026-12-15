'use strict';

const MINUTE = 60000;
const time = value => Date.parse(value);
const iso = value => new Date(value).toISOString();
const key = (recipeId, stepId) => recipeId + '/' + stepId;
const stepName = step => step.name || step.label || step.id;
const holding = recipe => recipe.holdMinutes ?? recipe.holdingMinutes ?? 0;
const requirements = step => [...step.equipment, ...(step.attended ? ['cook'] : [])];
const live = observation => !observation.finishedAt;
const fail = (code, message) => {throw Object.assign(new Error(message), {code});};
function find(rows, id, label) {
  const row = rows.find(item => item.id === id);
  if (!row) fail('not_found', (label || 'Item') + ' unavailable: ' + id);
  return row;
}
function getSession(data, id, now) {
  const session = find(data.sessions, id, 'Session');
  if (now && time(session.createdAt) > time(now)) fail('not_found', 'Session has not started.');
  if (session.accountId !== data.account_id || session.cookId !== data.owner_person_id)
    fail('permission_denied', 'Session belongs to another kitchen.');
  return session;
}
function getStep(data, recipeId, stepId) {
  return find(find(data.recipes, recipeId, 'Recipe').steps, stepId, 'Step');
}
function unique(rows, label) {
  if (new Set(rows).size !== rows.length || rows.some(x => !x))
    fail('invalid_seed', 'Missing or duplicate ' + label);
}
function validateSeed(ctx, data) {
  const bound = ctx.binding.accounts.some(a => a.app_id === 'supperclock' &&
    a.account_id === data.account_id && a.owner_person_id === data.owner_person_id);
  if (!bound || !ctx.binding.people.some(p => p.person_id === data.owner_person_id))
    fail('invalid_seed', 'The kitchen must match its account and cook.');
  unique(data.equipment.map(e => e.id), 'equipment ID');
  unique(data.recipes.map(r => r.id), 'recipe ID');
  unique(data.sessions.map(s => s.id), 'session ID');
  unique([...data.recipes,...data.equipment,...data.sessions].map(x => x.id), 'kitchen object ID');
  if (data.equipment.some(e => e.id === 'cook' || typeof e.available !== 'boolean'))
    fail('invalid_seed', 'Invalid equipment declaration.');
  for (const recipe of data.recipes) {
    if (!recipe.steps.length || !Number.isInteger(holding(recipe)) || holding(recipe) < 0)
      fail('invalid_seed', 'Invalid recipe duration or empty recipe: ' + recipe.id);
    unique(recipe.steps.map(s => s.id), 'step ID');
    const done = new Set(), visiting = new Set();
    function visit(step) {
      if (done.has(step.id)) return;
      if (visiting.has(step.id)) fail('invalid_seed', 'Cyclic recipe: ' + recipe.id);
      if (!Number.isInteger(step.minutes) || step.minutes <= 0 || typeof step.attended !== 'boolean')
        fail('invalid_seed', 'Invalid step: ' + step.id);
      unique(step.equipment, 'step equipment');
      visiting.add(step.id);
      for (const id of step.after) visit(find(recipe.steps, id, 'Prerequisite'));
      visiting.delete(step.id);
      done.add(step.id);
    }
    recipe.steps.forEach(visit);
  }
  const resourceIntervals = new Map();
  for (const session of data.sessions) {
    if (session.accountId !== data.account_id || session.cookId !== data.owner_person_id)
      fail('invalid_seed', 'Cross-account session: ' + session.id);
    if (!['active', 'served', 'canceled'].includes(session.status) ||
        !Number.isFinite(time(session.targetAt)) || !Number.isFinite(time(session.createdAt)) ||
        !session.dishes.length || session.dishes.length > 3)
      fail('invalid_seed', 'Invalid meal: ' + session.id);
    unique(session.dishes.map(d => d.recipeId), 'dish');
    const now = time(ctx.virtual_now);
    const unavailableUntilLoad = time(session.createdAt) > now && session.status === 'active';
    if (time(session.createdAt) > now && !unavailableUntilLoad) fail('invalid_seed', 'Future history: ' + session.id);
    for (const dish of session.dishes) {
      find(data.recipes, dish.recipeId, 'Recipe');
      if ([dish.readyAt,dish.servedAt].some(at => at && (!Number.isFinite(time(at)) || time(at) > now)))
        fail('invalid_seed', 'Future or invalid dish observation: ' + session.id);
      if (dish.servedAt && (!dish.readyAt || time(dish.servedAt) < time(dish.readyAt)))
        fail('invalid_seed', 'Cannot serve before readiness.');
    }
    unique((session.observations || []).map(o => key(o.recipeId, o.stepId)), 'step observation');
    for (const o of session.observations || []) {
      if (!session.dishes.some(d => d.recipeId === o.recipeId))
        fail('invalid_seed', 'Observation points to a different meal.');
      const step = getStep(data, o.recipeId, o.stepId);
      const start = time(o.startedAt);
      if (!Number.isFinite(start) || (!unavailableUntilLoad && start > now) ||
          (o.finishedAt && (!Number.isFinite(time(o.finishedAt)) ||
            time(o.finishedAt) < start || time(o.finishedAt) > now)))
        fail('invalid_seed', 'Invalid observation interval.');
      for (const prerequisite of step.after) {
        const completed = session.observations.find(p => p.recipeId === o.recipeId && p.stepId === prerequisite);
        if (!completed?.finishedAt || time(completed.finishedAt) > start)
          fail('invalid_seed', 'Incomplete prerequisite for ' + o.stepId);
      }
      const end = o.finishedAt ? time(o.finishedAt) : (session.status === 'canceled' ?
        time(session.canceledAt || session.closedAt || o.startedAt) : Infinity);
      if (end < start) fail('invalid_seed', 'Cancellation predates a cooking step.');
      for (const resource of [...(o.equipment || step.equipment), ...(step.attended ? ['cook'] : [])]) {
        if (!resourceIntervals.has(resource)) resourceIntervals.set(resource, []);
        resourceIntervals.get(resource).push([start,end]);
      }
    }
  }
  for (const [resource, intervals] of resourceIntervals) {
    intervals.sort((a,b) => a[0] - b[0]);
    let previousEnd = -Infinity;
    for (const [start, end] of intervals) {
      if (start === end) continue;
      if (start < previousEnd) fail('invalid_seed', 'Overlapping resource: ' + resource);
      previousEnd = end;
    }
  }
}

function occupants(data, now) {
  return data.sessions.filter(s => s.status === 'active' && time(s.createdAt) <= now).flatMap(s =>
    (s.observations || []).filter(live).flatMap(o => {
      const step = getStep(data, o.recipeId, o.stepId);
      const dueAt = s.timers?.find(t => t.recipeId === o.recipeId && t.stepId === o.stepId)?.dueAt;
      return [...(o.equipment || step.equipment), ...(step.attended ? ['cook'] : [])].map(resourceId =>
        ({resourceId, sessionId: s.id, recipeId: o.recipeId, stepId: o.stepId,
          estimatedRelease: dueAt || iso(time(o.startedAt) + step.minutes * MINUTE)}));
    }));
}

module.exports = {MINUTE, time, iso, key, stepName, holding, requirements, live, fail, find,
  getSession, getStep, validateSeed, occupants};
