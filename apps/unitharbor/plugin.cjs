'use strict';
const {
  fail,
  find,
  localDate,
  localParts,
  localHour,
  dayNumber,
  nextMonth,
  statement,
  allocate,
  project
} = require('./billing.cjs');
const tables = ['reservations', 'rentals', 'ledger', 'payments', 'reports', 'changes', 'events'];
const records = (d) => [
  ...d.facilities,
  ...d.facilities.flatMap((f) => f.types),
  ...tables.flatMap((k) => d[k])
];
const next = (d, prefix) => prefix + '-' + d.sequence++;
function validateSeed(ctx, d) {
  if (
    !ctx.binding.accounts.some(
      (a) =>
        a.app_id === 'unitharbor' &&
        a.account_id === d.account_id &&
        a.owner_person_id === d.owner_person_id
    )
  )
    fail('unbound_account');
  for (const key of [...tables, 'facilities'])
    if (new Set(d[key].map((r) => r.id)).size !== d[key].length) fail('duplicate_record');
  const assigned = new Set();
  for (const f of d.facilities)
    for (const t of f.types) {
      if (
        new Set(t.available).size !== t.available.length ||
        t.available.some((id) => !t.units.includes(id))
      )
        fail('invalid_inventory');
    }
  for (const r of d.rentals) {
    const type = find(find(d.facilities, r.terms.facility_id).types, r.terms.unit_type_id);
    if (!type.units.includes(r.unit)) fail('unknown_unit');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(r.next_month)) fail('invalid_bill_month');
    if (['scheduled', 'active'].includes(r.status)) {
      if (type.available.includes(r.unit) || assigned.has(r.unit)) fail('invalid_unit_assignment');
      assigned.add(r.unit);
    }
  }
  for (const row of [...d.payments, ...d.ledger, ...d.reports]) find(d.rentals, row.rental_id);
}
function estimate(d, a, now) {
  const f = find(d.facilities, a.facility_id),
    t = find(f.types, a.unit_type_id);
  if (!t.available.length) fail('unit_type_sold_out');
  if (dayNumber(a.date) < dayNumber(localDate(now, f.zone))) fail('move_in_in_past');
  const first = t.online;
  const lock = t.free_lock ? 0 : 1500;
  const lastPromo = new Date(
    Date.UTC(Number(a.date.slice(0, 4)), Number(a.date.slice(5, 7)) + t.months - 2, 1)
  )
    .toISOString()
    .slice(0, 7);
  const [y, m, day] = a.date.split('-').map(Number);
  const credit = Math.floor((first * (day - 1)) / new Date(Date.UTC(y, m, 0)).getUTCDate());
  const tomorrow = new Date((dayNumber(a.date) + 1) * 86400000).toISOString().slice(0, 10);
  return {
    facility_id: f.id,
    unit_type_id: t.id,
    date: a.date,
    starts_at: localHour(a.date, f.opens, f.zone),
    expires_at: localHour(tomorrow, 0, f.zone),
    first,
    regular: t.regular,
    setup: t.setup,
    lock,
    total: first + t.setup + lock,
    promo_through: lastPromo,
    price_basis: a.date.slice(0, 7) === '2026-12' ? 'mixed' : 'filled',
    offer: t.discount + '% off for ' + t.months + ' months' + (t.free_lock ? ' · Free lock' : ''),
    credit,
    second_month: nextMonth(a.date.slice(0, 7)),
    next_bill: first - credit,
    inventory_revision: t.revision
  };
}
function gateDenial(r, f, now) {
  if (r.status !== 'active') return 'rental_not_active';
  const hour = Number(localParts(now, f.zone).hour);
  if (hour < f.opens || hour >= f.closes) return 'outside_access_hours';
  const restriction = f.restriction;
  if (
    restriction &&
    Date.parse(now) >= Date.parse(restriction.starts_at) &&
    Date.parse(now) < Date.parse(restriction.ends_at)
  )
    return 'access_restricted';
  return null;
}
function command(d, op, a, now) {
  const q = a.reservation_id ? find(d.reservations, a.reservation_id) : null;
  const r = a.rental_id ? find(d.rentals, a.rental_id) : null;
  const f = r && find(d.facilities, r.terms.facility_id);
  if (q && q.status !== 'open') fail('reservation_' + q.status);
  if (r && op !== 'payment' && !['active', 'scheduled'].includes(r.status)) fail('rental_closed');
  switch (op) {
    case 'reserve': {
      const terms = estimate(d, a, now);
      if (q) {
        q.terms = terms;
        return q;
      }
      const row = { id: next(d, 'reservation'), terms, status: 'open', at: now };
      d.reservations.push(row);
      return row;
    }
    case 'cancel_reservation':
      q.status = 'cancelled';
      return q;
    case 'checkout': {
      if (d.rentals.filter((x) => ['active', 'scheduled'].includes(x.status)).length >= 2)
        fail('rental_limit');
      if (!d.contact.name || !d.contact.email || !d.coverage) fail('contact_or_coverage_required');
      if (a.method !== 'card-valid' || !d.methods.includes(a.method)) fail('payment_declined');
      const terms = structuredClone(q.terms),
        t = find(find(d.facilities, terms.facility_id).types, terms.unit_type_id);
      if (!t.available.length) fail('unit_type_sold_out');
      const unit = t.available.shift(),
        id = next(d, 'rental');
      const active = Date.parse(now) >= Date.parse(terms.starts_at);
      const row = {
        id,
        terms,
        unit,
        status: active ? 'active' : 'scheduled',
        at: now,
        next_month: terms.second_month,
        people: [],
        notice: null,
        autopay: null,
        agreement: {
          tenant: d.contact.name,
          unit,
          terms: structuredClone(terms),
          coverage_on_file: d.coverage,
          method: a.method,
          text: 'Storage rental. Cancellation before the scheduled opening credits all move-in charges. Active rentals require notice and operator closure.'
        }
      };
      d.rentals.push(row);
      q.status = 'consumed';
      q.rental_id = id;
      const entry = { id: 'movein:' + id, rental_id: id, at: now, kind: 'move_in', cents: terms.total };
      d.ledger.push(entry);
      allocate(d, row, a.method, terms.total, 'paid:' + id, now, [entry]).status = 'posted';
      return row;
    }
    case 'cancel_rental':
      if (r.status !== 'scheduled') fail('already_started');
      r.status = 'cancelled';
      r.closed_at = now;
      r.autopay = null;
      find(f.types, r.terms.unit_type_id).available.push(r.unit);
      d.ledger.push({
        id: 'cancel:' + r.id,
        rental_id: r.id,
        at: now,
        kind: 'cancellation_credit',
        cents: -r.terms.total,
        applies_to: 'movein:' + r.id
      });
      return r;
    case 'contact':
      if (!a.name.trim() || !/^\S+@\S+\.\S+$/.test(a.email)) fail('invalid_contact');
      d.contact = { name: a.name.trim(), email: a.email };
      return change(d, op, d.contact, now);
    case 'people':
      if (!a.name.trim() || r.people.includes(a.name) === !a.remove) fail('invalid_person_change');
      r.people = a.remove ? r.people.filter((n) => n !== a.name) : [...r.people, a.name];
      return change(d, op, { rental_id: r.id, people: [...r.people] }, now);
    case 'gate': {
      const reason = gateDenial(r, f, now);
      if (reason) fail(reason);
      return change(d, op, { rental_id: r.id, result: 'Gate command acknowledged' }, now);
    }
    case 'autopay':
      if (!d.methods.includes(a.method)) fail('unknown_method');
      r.autopay = a.enabled ? a.method : null;
      return change(d, op, { rental_id: r.id, method: r.autopay }, now);
    case 'payment':
      return allocate(
        d,
        r,
        a.method,
        a.cents,
        next(d, 'payment'),
        now,
        statement(d, r.id).rows.filter((e) => e.cents > 0)
      );
    case 'notice':
      if (r.status !== 'active' || r.notice?.status === 'reported') fail('notice_unavailable');
      if (dayNumber(a.date) - dayNumber(localDate(now, f.zone)) < 7) fail('seven_days_required');
      r.notice = { date: a.date, status: 'planned' };
      return change(d, op, { rental_id: r.id, date: a.date }, now);
    case 'cancel_notice':
      if (r.notice?.status !== 'planned') fail('no_editable_notice');
      r.notice = null;
      return change(d, op, { rental_id: r.id }, now);
    case 'report': {
      if (r.notice?.status !== 'planned' || localDate(now, f.zone) < r.notice.date) fail('report_not_due');
      if (!(a.empty && a.clean && a.unlocked)) fail('checklist_incomplete');
      const report = {
        id: next(d, 'report'),
        rental_id: r.id,
        at: now,
        empty: true,
        clean: true,
        unlocked: true,
        status: 'submitted'
      };
      d.reports.push(report);
      r.notice.status = 'reported';
      r.notice.report_id = report.id;
      return report;
    }
    default:
      fail('unknown_operation');
  }
}
function change(d, kind, details, at) {
  const row = { id: next(d, 'change'), kind, at, ...details };
  d.changes.push(row);
  return row;
}
function handleTool(ctx, data, name, args) {
  const now = ctx.virtual_now,
    d = project(structuredClone(data), now),
    op = name.split('.')[1];
  let details,
    write = false;
  if (op === 'account')
    details = {
      ...d,
      now,
      access: Object.fromEntries(
        d.rentals.map((r) => [
          r.id,
          gateDenial(r, find(d.facilities, r.terms.facility_id), now) || 'available'
        ])
      ),
      statements: Object.fromEntries(d.rentals.map((r) => [r.id, statement(d, r.id)]))
    };
  else if (op === 'search') {
    const query = (args.query || '').trim().toLowerCase();
    details = {
      facilities: d.facilities.filter((f) =>
        [f.city, f.postal, f.name, f.street].some((s) => s.toLowerCase().includes(query))
      )
    };
  } else if (op === 'estimate') details = estimate(d, args, now);
  else {
    write = !op.startsWith('preview_');
    details = command(d, op.replace(/^preview_/, ''), args, now);
  }
  return { data: write ? d : data, result: { details } };
}
function applyEvent(ctx, data, e) {
  const now = ctx.virtual_now,
    d = project(structuredClone(data), now),
    p = e.payload;
  switch (e.operation) {
    case 'unitharbor.inventory_update': {
      const f = find(d.facilities, p.facility_id),
        t = find(f.types, p.unit_type_id);
      if (t.revision !== p.expected_revision || p.new_revision !== t.revision + 1)
        fail('revision_conflict');
      const ids = p.available_unit_ids;
      if (
        new Set(ids).size !== ids.length ||
        ids.some(
          (id) =>
            !t.units.includes(id) ||
            d.rentals.some((r) => r.unit === id && ['active', 'scheduled'].includes(r.status))
        )
      )
        fail('invalid_inventory');
      t.available = [...ids];
      t.revision++;
      break;
    }
    case 'unitharbor.access_update': {
      const f = find(d.facilities, p.facility_id);
      if (f.access_revision !== p.expected_revision || p.new_revision !== f.access_revision + 1)
        fail('revision_conflict');
      if (!(Date.parse(p.restriction.starts_at) < Date.parse(p.restriction.ends_at)))
        fail('invalid_interval');
      f.access_revision++;
      f.restriction = { ...p.restriction };
      break;
    }
    case 'unitharbor.payment_result': {
      const pay = find(d.payments, p.payment_attempt_id);
      const prior = d.payments.find((x) => x.provider_reference === p.provider_reference);
      if (prior === pay && pay.status === p.outcome && pay.reason === (p.reason || '')) return d;
      if (prior || pay.status !== 'submitted') fail('payment_result_conflict');
      if (p.outcome === 'failed' && !p.reason?.trim()) fail('reason_required');
      Object.assign(pay, {
        status: p.outcome,
        provider_reference: p.provider_reference,
        reason: p.reason || '',
        decided_at: now
      });
      break;
    }
    case 'unitharbor.moveout_result': {
      const r = find(d.rentals, p.rental_id),
        report = find(d.reports, p.completion_report_id);
      if (
        !r.notice ||
        r.notice.report_id !== report.id ||
        report.rental_id !== r.id ||
        report.status !== 'submitted'
      )
        fail('no_pending_report');
      if (p.outcome === 'not_complete' && !p.reason?.trim()) fail('reason_required');
      Object.assign(report, { status: p.outcome, decided_at: now, reason: p.reason || '' });
      if (p.outcome === 'completed') {
        r.status = 'closed';
        r.closed_at = now;
        r.autopay = null;
        r.notice.status = 'completed';
        find(find(d.facilities, r.terms.facility_id).types, r.terms.unit_type_id).available.push(r.unit);
      } else {
        r.notice.status = 'planned';
        r.notice.reason = p.reason;
      }
      break;
    }
    default:
      fail('unknown_event');
  }
  d.events.push({ id: e.event_id, operation: e.operation, payload: { ...p }, at: e.at, recorded_at: now });
  return d;
}
module.exports = {
  handleTool,
  applyEvent,
  validateSeed,
  records,
  objects: (d) => records(d).map((r) => r.id),
  references: () => [],
  assetReferences: () => []
};
