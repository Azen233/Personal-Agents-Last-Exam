'use strict';
const BILL_ZONE = 'America/Los_Angeles';
const fail = (code) => {
  throw Object.assign(new Error(code.replaceAll('_', ' ')), { code });
};
const find = (rows, id) => rows.find((row) => row.id === id) || fail('unknown_record');
function localParts(at, zone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date(at));
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}
function localDate(at, zone = BILL_ZONE) {
  const p = localParts(at, zone);
  return [p.year, p.month, p.day].join('-');
}
function dayNumber(date) {
  const ms = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== date) fail('invalid_date');
  return ms / 86400000;
}
function localHour(date, hour, zone) {
  const target = dayNumber(date) * 86400000 + hour * 3600000;
  let instant = target;
  for (let pass = 0; pass < 3; pass++) {
    const p = localParts(instant, zone);
    const correction = target - Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour);
    if (!correction) return new Date(instant).toISOString();
    instant += correction;
  }
  fail('invalid_local_hour');
}
function nextMonth(month) {
  const [year, m] = month.split('-').map(Number);
  return new Date(Date.UTC(year, m, 1)).toISOString().slice(0, 7);
}
function statement(d, id) {
  const rows = d.ledger.filter((r) => r.rental_id === id);
  const payments = d.payments.filter((r) => r.rental_id === id);
  const balance =
    rows.reduce((n, r) => n + r.cents, 0) -
    payments.filter((p) => p.status === 'posted').reduce((n, p) => n + p.cents, 0);
  const reserved = payments.filter((p) => p.status === 'submitted').reduce((n, p) => n + p.cents, 0);
  return { rows, payments, balance, reserved, available: Math.max(0, balance - reserved) };
}
function remaining(d, row) {
  const applied = d.payments
    .filter((p) => p.status !== 'failed')
    .flatMap((p) => p.allocations)
    .filter((a) => a.charge_id === row.id)
    .reduce((n, a) => n + a.cents, 0);
  const credits = d.ledger.filter((c) => c.applies_to === row.id).reduce((n, c) => n + c.cents, 0);
  return Math.max(0, row.cents + credits - applied);
}
function allocate(d, r, method, amount, id, at, rows) {
  if (!d.methods.includes(method)) fail('unknown_method');
  if (!Number.isSafeInteger(amount) || amount <= 0) fail('invalid_amount');
  let left = amount;
  const allocations = [];
  for (const row of rows) {
    const cents = Math.min(left, remaining(d, row));
    if (cents) allocations.push({ charge_id: row.id, cents });
    left -= cents;
    if (!left) break;
  }
  if (left) fail('amount_unavailable');
  const p = { id, rental_id: r.id, method, cents: amount, allocations, status: 'submitted', at };
  d.payments.push(p);
  return p;
}
function project(d, now) {
  for (const q of d.reservations)
    if (q.status === 'open' && Date.parse(now) >= Date.parse(q.terms.expires_at)) q.status = 'expired';
  // Process all rentals in effective-time order, including ties on the same bill date.
  const bills = [];
  for (const r of d.rentals) {
    if (r.status === 'scheduled' && Date.parse(now) >= Date.parse(r.terms.starts_at)) r.status = 'active';
    if (r.status !== 'active') continue;
    while (r.next_month <= localDate(now).slice(0, 7)) {
      bills.push({ month: r.next_month, r });
      r.next_month = nextMonth(r.next_month);
    }
  }
  bills.sort((a, b) => a.month.localeCompare(b.month) || a.r.id.localeCompare(b.r.id));
  for (const { month, r } of bills) {
    const at = localHour(month + '-01', 0, BILL_ZONE);
    const id = 'rent:' + r.id + ':' + month;
    const charge = {
      id,
      rental_id: r.id,
      at,
      kind: 'monthly_rent',
      cents: month <= r.terms.promo_through ? r.terms.first : r.terms.regular
    };
    d.ledger.push(charge);
    const credit = month === r.terms.second_month ? r.terms.credit : 0;
    if (credit)
      d.ledger.push({
        id: 'credit:' + r.id + ':' + month,
        rental_id: r.id,
        at,
        kind: 'first_period_credit',
        cents: -credit,
        applies_to: id
      });
    if (r.autopay && charge.cents > credit)
      allocate(d, r, r.autopay, charge.cents - credit, 'auto:' + r.id + ':' + month, at, [charge]);
  }
  return d;
}
module.exports = {
  BILL_ZONE,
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
};
