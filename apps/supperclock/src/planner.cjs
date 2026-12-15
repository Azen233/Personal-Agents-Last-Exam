'use strict';
const {createHash} = require('node:crypto');
const {MINUTE, time, iso, key, stepName, holding, requirements, find, fail, occupants} = require('./model.cjs');

function duration(data, sessionId, recipe, step, now, override) {
  if (override) return {minutes: override.minutes, source: 'override', historyIds: []};
  const sameEquipment = step.equipment.slice().sort().join('/');
  const matches = [];
  for (const s of data.sessions) {
    if (s.id === sessionId || s.accountId !== data.account_id || s.cookId !== data.owner_person_id ||
        !s.dishes.some(d => d.recipeId === recipe.id && d.revision === recipe.revision)) continue;
    const o = s.observations?.find(o => o.recipeId === recipe.id && o.stepId === step.id);
    if (!o?.finishedAt || o.interrupted || time(o.finishedAt) > now ||
        (o.equipment || []).slice().sort().join('/') !== sameEquipment) continue;
    const minutes = (time(o.finishedAt) - time(o.startedAt)) / MINUTE;
    if (minutes > 0) matches.push({id: s.id, at: time(o.finishedAt), minutes});
  }
  matches.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
  if (matches.length < 3) return {minutes: step.minutes, source: 'recipe', historyIds: []};
  const recent = matches.slice(0, 3);
  return {minutes: Math.max(1, Math.round(recent.map(x => x.minutes).sort((a, b) => a - b)[1])),
    source: 'history', historyIds: recent.map(x => x.id)};
}

// Place every unfixed step as late as its successors and the service deadline allow.
// When two intervals overlap on the same resource, every feasible schedule must order
// them one way or the other. Branch on just that pair and propagate the new constraint.
function arrange(jobs, edges, end, rank, firstOnly) {
  let best, bestRank;
  const visited = new Set();
  function search(extra) {
    const signature = extra.map(([a,b]) => a + ':' + b).sort().join(',');
    if (visited.has(signature)) return;
    visited.add(signature);
    const after = jobs.map(() => []);
    for (const [before, later] of [...edges, ...extra]) after[before].push(later);
    const starts = [], active = new Set();
    function latest(i) {
      if (starts[i] !== undefined) return starts[i];
      if (active.has(i)) return -Infinity;
      active.add(i);
      const j = jobs[i];
      const limit = Math.min(end, ...after[i].map(latest)) - j.length;
      active.delete(i);
      const start = j.fixed ?? limit;
      return starts[i] = start < j.earliest || start > limit ? -Infinity : start;
    }
    if (!jobs.every((_, i) => Number.isFinite(latest(i)))) return;
    const score = rank(starts);
    if (bestRank && compare(score, bestRank) >= 0) return;
    for (let a = 0; a < jobs.length; a++) {
      for (let b = a + 1; b < jobs.length; b++) {
        if (!jobs[a].resources.some(r => jobs[b].resources.includes(r)) ||
            starts[a] + jobs[a].length <= starts[b] || starts[b] + jobs[b].length <= starts[a]) continue;
        search([...extra, [a, b]]);
        if (!best || !firstOnly) search([...extra, [b, a]]);
        return;
      }
    }
    best = starts; bestRank = score;
  }
  search([]);
  return best;
}
function compare(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

function preview(ctx, data, args) {
  const now = time(ctx.virtual_now);
  const session = args.sessionId ? data.sessions.find(s => s.id === args.sessionId) : null;
  if (session && time(session.createdAt) > now) fail('not_found', 'Session has not started.');
  if (session && session.status !== 'active') fail('closed', 'The meal is closed.');
  const recipeIds = args.recipeIds;
  if (!Array.isArray(recipeIds) || !recipeIds.length || recipeIds.length > 3 ||
      new Set(recipeIds).size !== recipeIds.length || !Number.isFinite(time(args.targetAt)))
    fail('invalid_plan', 'Choose one to three distinct dishes and a serving time.');
  if (session?.dishes.some(d => !d.dropped && !recipeIds.includes(d.recipeId)))
    fail('invalid_plan', 'Drop a dish explicitly before removing it from the plan.');
  if (session?.dishes.some(d => d.dropped && recipeIds.includes(d.recipeId)))
    fail('invalid_plan', 'A dropped dish cannot be added again to the same meal.');
  const recipeList = recipeIds.map(id => find(data.recipes, id, 'Recipe'));
  const sessionId = session?.id || args.sessionId || freshId(data);
  const name = args.name || session?.name || 'Dinner';
  const overrides = args.overrides ?? session?.plan?.overrides ?? [];
  const chosen = new Map();
  for (const o of overrides) {
    const k = key(o.recipeId, o.stepId);
    if (chosen.has(k) || !recipeList.find(r => r.id === o.recipeId)?.steps.some(s => s.id === o.stepId) ||
        !Number.isSafeInteger(o.minutes) || o.minutes < 1 || o.minutes > 1440)
      fail('invalid_override', 'Choose a positive duration for each distinct step.');
    chosen.set(k, o);
  }
  const base = {sessionId, name, targetAt: args.targetAt, overrides: structuredClone(overrides)};
  const jobs = [], edges = [], conflicts = [];
  const external = occupants(data, now).filter(o => o.sessionId !== sessionId);
  for (const recipe of recipeList) {
    for (const step of recipe.steps) {
      const resources = requirements(step);
      const observed = session?.observations?.find(o => o.recipeId === recipe.id && o.stepId === step.id);
      const timer = session?.timers?.find(t => t.recipeId === recipe.id && t.stepId === step.id);
      const k = key(recipe.id, step.id);
      const estimate = duration(data, sessionId, recipe, step, now, chosen.get(k));
      const fixed = observed ? time(observed.startedAt) : undefined;
      let length = estimate.minutes * MINUTE;
      if (observed) length = (observed.finishedAt ? time(observed.finishedAt) :
        Math.max(now, timer ? time(timer.dueAt) : fixed + length)) - fixed;
      let earliest = observed ? fixed : now;
      if (!observed) {
        for (const id of step.equipment) {
          if (!data.equipment.some(e => e.id === id && e.available))
            conflicts.push({recipeId: recipe.id, stepId: step.id, resourceId: id, reason: 'Equipment unavailable'});
        }
        for (const o of external) if (resources.includes(o.resourceId))
          earliest = Math.max(earliest, time(o.estimatedRelease));
      }
      jobs.push({recipeId: recipe.id, stepId: step.id, key: k, name: stepName(step), equipment: step.equipment,
        attended: step.attended, resources, fixed, earliest, length, after: step.after, estimate});
    }
  }
  const indexes = new Map(jobs.map((j, i) => [j.key, i]));
  jobs.forEach((j, i) => j.after.forEach(id => edges.push([indexes.get(key(j.recipeId, id)), i])));
  const blocked = () => ({...base, feasible: false, servingAt: null, steps: [], holding: [], changes: [],
    conflicts, previewId: null});
  if (conflicts.length) return blocked();
  const target = Math.max(now, time(args.targetAt));
  const dishes = recipeList.map(r => ({id: r.id, limit: holding(r), ready: session?.dishes.find(d => d.recipeId === r.id)?.readyAt,
    indices: jobs.flatMap((j, i) => j.recipeId === r.id ? [i] : [])}))
    .sort((a, b) => a.limit - b.limit || a.id.localeCompare(b.id));
  const stable = jobs.map((j, i) => [j.key,i]).sort(([a],[b]) => a.localeCompare(b)).map(([,i]) => i);
  function finish(dish, starts) {
    return dish.ready ? time(dish.ready) : Math.max(...dish.indices.map(i => starts[i] + jobs[i].length));
  }
  let end = target;
  const rank = starts => {
    const finishes = dishes.map(d => finish(d, starts));
    const excess = finishes.reduce((sum, f, i) => sum + Math.max(0, end - f - dishes[i].limit * MINUTE), 0);
    return [excess, ...finishes.map(f => -f), ...stable.map(i => -starts[i])];
  };
  if (!arrange(jobs, edges, end, rank, true)) {
    const bound = Math.max(end, ...jobs.map(j => j.earliest)) + jobs.reduce((sum,j) => sum + j.length, 0);
    let lo = 0, hi = bound - end;
    if (!arrange(jobs, edges, bound, () => [], true)) {
      conflicts.push({reason: 'Recorded starts, resources or prerequisites conflict.'});
      return blocked();
    }
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (arrange(jobs, edges, end + mid, () => [], true)) hi = mid;
      else lo = mid + 1;
    }
    end += lo;
  }
  const starts = arrange(jobs, edges, end, rank, false);
  const steps = jobs.map((j, i) => ({recipeId: j.recipeId, stepId: j.stepId, name: j.name,
    minutes: j.length / MINUTE, attended: j.attended, equipment: j.equipment, startAt: iso(starts[i]),
    endAt: iso(starts[i] + j.length), source: j.fixed === undefined ? j.estimate.source : 'reported',
    historyIds: j.fixed === undefined ? j.estimate.historyIds : []}));
  const holdingTimes = dishes.map(d => {
    const minutes = Math.max(0, end - finish(d, starts)) / MINUTE;
    return {recipeId: d.id, minutes, excessMinutes: Math.max(0, minutes - d.limit)};
  });
  const changes = steps.flatMap(step => {
    const old = session?.plan?.steps?.find(s => s.recipeId === step.recipeId && s.stepId === step.stepId);
    return old && time(old.startAt) !== time(step.startAt) ?
      [{recipeId: step.recipeId, stepId: step.stepId, before: old.startAt, after: step.startAt}] : [];
  });
  const result = {...base, feasible: true, servingAt: iso(end), steps, holding: holdingTimes, changes, conflicts};
  const signature = [data.account_id, ctx.virtual_now, data.equipment, session?.reports || [], recipeIds,
    recipeList.map(r => r.revision), result];
  return {...result, previewId: createHash('sha256').update(JSON.stringify(signature)).digest('hex')};
}
function freshId(data) {
  let index = data.sessions.length + 1;
  while (data.sessions.some(s => s.id === 'dinner-' + index)) index++;
  return 'dinner-' + index;
}
module.exports = {preview, duration};
