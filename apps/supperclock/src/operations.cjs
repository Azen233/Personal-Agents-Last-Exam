'use strict';
const {time, iso, MINUTE, fail, find, getSession, getStep, requirements, occupants, stepName, holding} = require('./model.cjs');
const {preview} = require('./planner.cjs');
const {mealState, editMeal} = require('./meals.cjs');

function active(data, id, now) {
  const session = getSession(data, id, now);
  if (session.status !== 'active') fail('closed', 'The cooking session is closed.');
  return session;
}
function dishIn(session, recipeId) {
  const dish = session.dishes.find(d => d.recipeId === recipeId && !d.dropped);
  if (!dish) fail('not_found', 'Dish unavailable in this meal: ' + recipeId);
  return dish;
}
function addHistory(session, at, action, fields = {}) {
  (session.history ??= []).push({at, action, ...fields});
}
function blockers(data, session, recipeId, step, now) {
  const blocked = [];
  for (const id of step.after) {
    if (!session.observations?.some(o => o.recipeId === recipeId && o.stepId === id && o.finishedAt))
      blocked.push({stepId: id, reason: 'Prerequisite unfinished'});
  }
  for (const id of step.equipment) {
    if (!data.equipment.some(e => e.id === id && e.available))
      blocked.push({resourceId: id, reason: 'Equipment unavailable'});
  }
  for (const o of occupants(data, now)) {
    if (requirements(step).includes(o.resourceId)) blocked.push({...o, reason: 'Occupied'});
  }
  return blocked;
}
function view(ctx, data, session) {
  const now = time(ctx.virtual_now);
  const plan = session.plan || (session.status === 'active' && session.dishes.some(d => !d.dropped) ?
    preview(ctx, data, {sessionId: session.id, recipeIds: session.dishes.filter(d => !d.dropped).map(d => d.recipeId),
      targetAt: session.targetAt, name: session.name}) : null);
  const timers = (session.timers || []).map(timer => ({
    ...timer, due: !timer.retired && time(timer.dueAt) <= now,
    remainingMinutes: Math.max(0, (time(timer.dueAt) - now) / MINUTE)
  }));
  const observations = session.observations || [];
  const nextActions = session.status === 'active' ? session.dishes.filter(d => !d.dropped && !d.readyAt).flatMap(d =>
    find(data.recipes, d.recipeId).steps.filter(step =>
      !observations.some(o => o.recipeId === d.recipeId && o.stepId === step.id)).map(step => {
      const planned = plan?.steps?.find(p => p.recipeId === d.recipeId && p.stepId === step.id);
      return {recipeId: d.recipeId, stepId: step.id, name: stepName(step), startAt: planned?.startAt || null,
        blockedBy: blockers(data, session, d.recipeId, step, now)};
    })).sort((a, b) => (time(a.startAt) || Infinity) - (time(b.startAt) || Infinity) ||
      a.stepId.localeCompare(b.stepId)) : [];
  return {...session, now: ctx.virtual_now, plan, timers, observations, nextActions,
    occupancy: occupants(data, now), reports: session.reports || [], history: session.history || [],
    notices: (data.notices || []).filter(n => n.sessionId === session.id)};
}

function checkInterval(data, session, recipeId, step, start, end, now) {
  const ids = requirements(step);
  for (const s of data.sessions) {
    if (time(s.createdAt) > now) continue;
    for (const o of s.observations || []) {
      if (s === session && o.recipeId === recipeId && o.stepId === step.id) continue;
      const otherEnd = o.finishedAt ? time(o.finishedAt) :
        (s.status === 'canceled' ? time(s.canceledAt || s.closedAt || o.startedAt) : Infinity);
      if (otherEnd <= start || time(o.startedAt) >= end) continue;
      const other = getStep(data, o.recipeId, o.stepId);
      const conflict = requirements(other).find(r => ids.includes(r));
      if (conflict) fail('resource_busy', conflict + ' is occupied by ' + o.stepId);
    }
  }
  for (const id of step.after) {
    const before = session.observations.find(o => o.recipeId === recipeId && o.stepId === id);
    if (!before?.finishedAt || time(before.finishedAt) > start)
      fail('prerequisite', step.id + ' requires completion of ' + id);
  }
}

function report(ctx, data, session, args) {
  const {recipeId, stepId, state, observedAt} = args;
  const item = dishIn(session, recipeId);
  if (item.readyAt) fail('closed', 'This dish is already ready.');
  const step = getStep(data, recipeId, stepId);
  const at = time(observedAt), now = time(ctx.virtual_now);
  if (!Number.isFinite(at) || at > now) fail('invalid_observation', 'Invalid or future time for ' + stepId);
  const observations = session.observations ??= [];
  const reports = session.reports ??= [];
  const timers = session.timers ??= [];
  const existing = observations.find(o => o.recipeId === recipeId && o.stepId === stepId);
  const timer = timers.find(t => t.recipeId === recipeId && t.stepId === stepId);
  const source = args.source || 'cook';
  if (args.reportId) {
    const original = reports.find(r => r.reportId === args.reportId);
    if (original) {
      if (original.recipeId === recipeId && original.stepId === stepId && original.state === state &&
          time(original.observedAt) === at && original.source === source) return;
      fail('idempotency_conflict', 'Observation ID already identifies another report.');
    }
  }
  if (state === 'started') {
    if (existing) fail('already_started', stepId + ' already started.');
    const unavailable = step.equipment.find(id => !data.equipment.some(e => e.id === id && e.available));
    if (unavailable) fail('unavailable', 'Equipment unavailable: ' + unavailable);
    checkInterval(data, session, recipeId, step, at, Infinity, now);
    const minutes = session.plan?.steps.find(p => p.recipeId === recipeId && p.stepId === stepId)?.minutes ?? step.minutes;
    const baseId = session.id + '-' + stepId;
    const id = timers.some(t => t.id === baseId) ? session.id + '-' + recipeId + '-' + stepId : baseId;
    observations.push({recipeId, stepId, startedAt: observedAt, equipment: [...step.equipment], source});
    timers.push({id, recipeId, stepId, dueAt: iso(at + minutes * MINUTE), revision: 1, acknowledged: false});
  } else if (state === 'finished') {
    if (!existing || existing.finishedAt || at < time(existing.startedAt))
      fail('invalid_observation', 'Finish time inconsistent with ' + stepId + ' start.');
    existing.finishedAt = observedAt;
    if (timer) timer.retired = true;
    retireNotices(data, session.id, timer?.id);
  } else if (state === 'corrected') {
    if (!existing || (existing.finishedAt && at > time(existing.finishedAt)))
      fail('invalid_observation', 'Corrected start conflicts with ' + stepId + ' history.');
    checkInterval(data, session, recipeId, step, at, existing.finishedAt ? time(existing.finishedAt) : Infinity, now);
    const previous = existing.startedAt;
    existing.startedAt = observedAt;
    if (timer) {
      timer.dueAt = iso(time(timer.dueAt) + at - time(previous));
      timer.revision++; timer.acknowledged = false;
      retireNotices(data, session.id, timer.id);
    }
    addHistory(session, ctx.virtual_now, 'corrected_start', {recipeId, stepId, previous, observedAt});
  } else fail('invalid_observation', 'Unknown observation state.');
  const entry = {recipeId, stepId, state, source, observedAt, receivedAt: ctx.virtual_now};
  if (args.reportId) entry.reportId = args.reportId;
  reports.push(entry);
  addHistory(session, ctx.virtual_now, state, {recipeId, stepId, observedAt});
  session.needsReview = true;
}

function retireNotices(data, sessionId, timerId) {
  for (const notice of data.notices || []) {
    if (notice.sessionId === sessionId && notice.timerId === timerId) notice.dismissed = true;
  }
}
function handleTool(ctx, data, name, args) {
  const result = value => ({data, result: {value}});
  switch (name) {
    case 'supperclock.edit_meal': return result(editMeal(data,args,ctx.virtual_now));
    case 'supperclock.get_kitchen':
      return result({accountId: data.account_id, cookId: data.owner_person_id, now: ctx.virtual_now,
        menus:data.menus || [], facts:data.facts || [], workspace:mealState(data,ctx.virtual_now), equipment: data.equipment, recipes: data.recipes.map(r => ({...r, holdMinutes: holding(r),
          steps: r.steps.map(s => ({...s, name: stepName(s)}))}))});
    case 'supperclock.list_sessions': {
      const sessions = data.sessions.filter(s => s.accountId === data.account_id && s.cookId === data.owner_person_id &&
        time(s.createdAt) <= time(ctx.virtual_now) &&
        (!args.from || time(s.createdAt) >= time(args.from)) && (!args.to || time(s.createdAt) <= time(args.to)) &&
        (!args.recipeId || s.dishes.some(d => d.recipeId === args.recipeId)))
        .sort((a, b) => time(b.createdAt) - time(a.createdAt) || a.id.localeCompare(b.id))
        .slice(0, args.limit || data.sessions.length)
        .map(({id, name, targetAt, createdAt, status, dishes}) => ({id, name, targetAt, createdAt, status, dishes}));
      return result({sessions});
    }
    case 'supperclock.get_session': return result(view(ctx, data, getSession(data, args.id, ctx.virtual_now)));
    case 'supperclock.preview_plan': return result(preview(ctx, data, args));
    case 'supperclock.confirm_plan': {
      const plan = preview(ctx, data, args);
      if (!plan.feasible) fail('infeasible', plan.conflicts.map(c => c.resourceId || c.reason).join(', '));
      if (args.previewId !== plan.previewId) fail('stale_preview', 'Kitchen or preview inputs changed. Preview again.');
      let session = data.sessions.find(s => s.id === plan.sessionId);
      if (!session) {
        session = {id: plan.sessionId, accountId: data.account_id, cookId: data.owner_person_id,
          createdAt: ctx.virtual_now, status: 'active', dishes: [], observations: [], reports: [], timers: [], history: []};
        data.sessions.push(session);
      }
      session.targetAt = plan.targetAt; session.name = plan.name; session.plan = plan; session.needsReview = false;
      for (const id of args.recipeIds) {
        if (!session.dishes.some(d => d.recipeId === id))
          session.dishes.push({recipeId: id, revision: find(data.recipes, id).revision});
      }
      addHistory(session, ctx.virtual_now, 'plan_confirmed', {previewId: plan.previewId, servingAt: plan.servingAt});
      return result(view(ctx, data, session));
    }
  }
  const session = active(data, args.id, ctx.virtual_now);
  switch (name) {
    case 'supperclock.report_step':
      report(ctx, data, session, args);
      break;
    case 'supperclock.extend_timer':
    case 'supperclock.acknowledge_timer': {
      const timer = find(session.timers || [], args.timerId, 'Timer');
      if (timer.retired) fail('closed', 'Timer is closed.');
      if (name === 'supperclock.extend_timer') {
        timer.dueAt = iso(time(timer.dueAt) + args.minutes * MINUTE);
        timer.revision++; timer.acknowledged = false; session.needsReview = true;
        addHistory(session, ctx.virtual_now, 'timer_extended', {timerId: timer.id, revision: timer.revision, dueAt: timer.dueAt});
      } else {
        if (timer.revision !== args.revision) fail('stale_timer', 'Timer revision changed.');
        if (time(ctx.virtual_now) < time(timer.dueAt)) fail('not_due', 'The timer is still running.');
        timer.acknowledged = true;
        addHistory(session, ctx.virtual_now, 'timer_acknowledged', {timerId: timer.id, revision: timer.revision});
      }
      retireNotices(data, session.id, timer.id);
      break;
    }
    case 'supperclock.drop_dish': {
      const dish = dishIn(session, args.recipeId);
      if (session.observations?.some(o => o.recipeId === dish.recipeId) || dish.readyAt)
        fail('already_started', 'A started dish cannot be dropped.');
      dish.dropped = true; session.needsReview = true;
      addHistory(session, ctx.virtual_now, 'dropped', {recipeId: dish.recipeId});
      break;
    }
    case 'supperclock.cancel_session':
      session.status = 'canceled'; session.canceledAt = ctx.virtual_now;
      for (const timer of session.timers || []) {timer.retired = true; retireNotices(data, session.id, timer.id);}
      addHistory(session, ctx.virtual_now, 'canceled', {activeSteps: (session.observations || [])
        .filter(o => !o.finishedAt).map(o => ({recipeId:o.recipeId, stepId:o.stepId}))});
      break;
    case 'supperclock.mark_ready': {
      const dish = dishIn(session, args.recipeId);
      if (dish.readyAt || !find(data.recipes, dish.recipeId).steps.every(step =>
        session.observations?.some(o => o.recipeId === dish.recipeId && o.stepId === step.id && o.finishedAt)))
        fail('not_ready', 'Finish each step before marking the dish ready.');
      dish.readyAt = ctx.virtual_now;
      addHistory(session, ctx.virtual_now, 'ready', {recipeId: dish.recipeId});
      break;
    }
    case 'supperclock.record_serving': {
      const dish = dishIn(session, args.recipeId);
      if (!dish.readyAt || dish.servedAt) fail('invalid_state', 'A ready, unserved dish is required.');
      dish.servedAt = ctx.virtual_now;
      if (session.dishes.every(d => d.dropped || d.servedAt)) session.status = 'served';
      addHistory(session, ctx.virtual_now, 'served', {recipeId: dish.recipeId});
      break;
    }
    default: fail('unknown_tool', 'Unknown cooking operation.');
  }
  return result(view(ctx, data, session));
}
module.exports = {handleTool, report, active, retireNotices, addHistory};
