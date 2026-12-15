'use strict';
const {time, find, fail, getSession, occupants} = require('./model.cjs');
const {report, active, addHistory} = require('./operations.cjs');

function applyEvent(ctx, data, {operation, payload, at, event_id}) {
  if (payload.account_id && payload.account_id !== data.account_id)
    fail('permission_denied', 'This event belongs to another household.');
  switch (operation) {
    case 'cook.step_reported': {
      if (!payload.report_id || typeof payload.report_id !== 'string')
        fail('invalid_event', 'A cook report needs a stable report ID.');
      const session = active(data, payload.session_id, at);
      const matches = session.dishes.filter(d => !d.dropped &&
        find(data.recipes, d.recipeId).steps.some(s => s.id === payload.step_id));
      const recipeId = payload.recipe_id || (matches.length === 1 && matches[0].recipeId);
      if (!recipeId) fail('ambiguous_step', 'Supply the dish ID for this step.');
      report(ctx, data, session, {state: payload.state, observedAt: payload.observed_at,
        stepId: payload.step_id, recipeId, source: payload.source || 'cook', reportId: payload.report_id});
      break;
    }
    case 'equipment.availability_changed': {
      if (typeof payload.available !== 'boolean') fail('invalid_event', 'Equipment availability must be true or false.');
      const equipment = find(data.equipment, payload.equipment_id, 'Equipment');
      equipment.available = payload.available;
      const occupant = occupants(data, time(at)).find(o => o.resourceId === equipment.id);
      for (const s of data.sessions.filter(s => s.status === 'active' && time(s.createdAt) <= time(at))) {
        if (!s.dishes.some(d => !d.dropped && find(data.recipes, d.recipeId).steps.some(step =>
          step.equipment.includes(equipment.id)))) continue;
        s.needsReview = true;
        addHistory(s, at, operation, {equipmentId: equipment.id, available: equipment.available,
          occupant: occupant?.stepId || null});
      }
      break;
    }
    case 'timer.due': {
      if (!Number.isSafeInteger(payload.revision) || payload.revision < 1) fail('invalid_event', 'Invalid timer revision.');
      const session = getSession(data, payload.session_id, at);
      const timer = find(session.timers || [], payload.timer_id, 'Timer');
      if (payload.revision > timer.revision) fail('invalid_event', 'Unknown future timer revision.');
      if (payload.revision < timer.revision || timer.retired || session.status !== 'active') {
        addHistory(session, at, 'superseded_timer', {timerId: timer.id, revision: payload.revision});
        break;
      }
      if (time(at) < time(timer.dueAt)) fail('not_due', 'The current timer has not reached its due time.');
      if (timer.acknowledged || timer.alertedRevision === timer.revision) break;
      timer.alertedRevision = timer.revision;
      (data.notices ??= []).push({id: event_id, sessionId: session.id, recipeId: timer.recipeId,
        stepId: timer.stepId, timerId: timer.id, revision: timer.revision, at, dismissed: false});
      break;
    }
    default: fail('invalid_event', 'Unknown cooking event.');
  }
  return data;
}
module.exports = {applyEvent};
