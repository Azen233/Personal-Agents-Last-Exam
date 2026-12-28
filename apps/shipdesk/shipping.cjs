'use strict';

const { createHash } = require('node:crypto');
const { purchaseRoute } = require('./label-target.cjs');

const day = 86400000;
const { services, postage, businessDate } = require('./postal.cjs');
const fail = (code, message = code.replaceAll('_', ' ')) => {
  throw Object.assign(new Error(message), { code });
};
const iso = (value) => new Date(value).toISOString();
function find(rows, id) {
  return rows.find((row) => row.id === id) || fail('target_not_found');
}
function next(data, kind) {
  return kind + '-' + data.sequence++;
}

function rates(data, parcel, now) {
  const route = purchaseRoute(data.catalog, data, parcel);
  const from = find(data.catalog, route.origin_address_id);
  const to = find(data.catalog, route.destination_address_id);
  for (const address of [from, to]) {
    if (address.requires_unit && !address.unit)
      fail('missing_apartment', address.name + ' needs an apartment number.');
  }
  if (!parcel.normalization_accepted) fail('address_confirmation_required');
  const midnight = Date.parse(route.ship_date + 'T00:00:00Z');
  if (
    !Number.isFinite(midnight) ||
    iso(midnight).slice(0, 10) !== route.ship_date ||
    midnight + 18 * 3600000 <= Date.parse(now)
  )
    fail('invalid_ship_date');
  const dimensions = [parcel.length_cm, parcel.width_cm, parcel.height_cm];
  if (!dimensions.every((v) => Number.isInteger(v) && v > 0 && v <= 100)) fail('invalid_dimensions');
  if (!Number.isInteger(parcel.weight_g) || parcel.weight_g < 1 || parcel.weight_g > 30000)
    fail('invalid_weight');
  if (!['envelope', 'box', 'tube'].includes(parcel.package_type)) fail('invalid_package_type');
  return services.map((service) => ({
    ...route,
    service: service.id,
    origin: { ...from },
    destination: { ...to },
    parcel: { ...parcel },
    tariff_revision: data.tariff_revision,
    cents: postage(parcel, from, to, service.id).cents,
    handover_at: iso(midnight + 18 * 3600000),
    print_until: iso(midnight + 18 * 3600000),
    estimated_from: businessDate(midnight, service.min),
    estimated_to: businessDate(midnight, service.days),
    pickup_eligible: true
  }));
}
function formatAddress(a) {
  return [a.name, a.street, a.unit, a.city, a.postal].filter(Boolean).join(', ');
}
const shipDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric'
});
function makePdf(label) {
  const escape = (s) => s.replace(/[^\x20-\x7e]/g, ' ').replace(/[()\\]/g, (c) => '\\' + c);
  const lines = [
    'ShipDesk domestic parcel',
    '',
    'FROM: ' + formatAddress(label.origin),
    'TO: ' + formatAddress(label.destination),
    '',
    label.service.toUpperCase() + '   Ship date ' + shipDate.format(new Date(label.ship_date)),
    'Tracking: ' + label.tracking_id,
    'Postage: USD ' + (label.cents / 100).toFixed(2)
  ];
  const stream =
    'BT /F1 16 Tf 38 365 Td (NOT VALID FOR POSTAGE) Tj 0 -30 Td /F1 10 Tf 20 TL ' +
    lines.map((s) => '(' + escape(s) + ') Tj T*').join('\n') +
    ' ET\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 520 410] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream'
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((value, i) => {
    offsets.push(pdf.length);
    pdf += i + 1 + ' 0 obj\n' + value + '\nendobj\n';
  });
  const start = pdf.length;
  pdf +=
    'xref\n0 6\n0000000000 65535 f \n' +
    offsets
      .slice(1)
      .map((n) => String(n).padStart(10, '0') + ' 00000 n \n')
      .join('') +
    'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' +
    start +
    '\n%%EOF\n';
  const bytes = Buffer.from(pdf, 'ascii');
  return {
    filename: label.tracking_id + '.pdf',
    mime_type: 'application/pdf',
    base64: bytes.toString('base64'),
    sha256: createHash('sha256').update(bytes).digest('hex')
  };
}
function purchase(ctx, data, quote, service) {
  if (quote.label_id) {
    const label = find(data.labels, quote.label_id);
    if (label.service !== service) fail('quote_already_used');
    return label;
  }
  if (data.quotes.some((q) => q.draft_id === quote.draft_id && q.label_id)) fail('quote_already_used');
  if (quote.status !== 'open' || Date.parse(ctx.virtual_now) >= Date.parse(quote.expires_at))
    fail('quote_unavailable');
  const terms = quote.options.find((o) => o.service === service) || fail('invalid_service');
  if (Date.parse(ctx.virtual_now) >= Date.parse(terms.handover_at)) fail('invalid_ship_date');
  if (data.payment !== 'valid') fail('payment_declined');
  const sequence = data.sequence;
  const label = {
    ...terms,
    id: next(data, 'label'),
    account_id: data.account_id,
    purchase_sequence: sequence,
    purchased_at: ctx.virtual_now,
    refund_before: iso(Date.parse(ctx.virtual_now) + 30 * day),
    tracking_id:
      'SD-' +
      createHash('sha256')
        .update(data.account_id + '/' + sequence)
        .digest('hex')
        .slice(0, 12)
        .toUpperCase(),
    status: 'awaiting_handover',
    scans: [],
    provenance: 'synthetic'
  };
  const pdf = makePdf(label),
    size = Buffer.from(pdf.base64, 'base64').length;
  const stored = data.labels.filter((l) => l.asset_id);
  if (size > 16384 || stored.length >= 64 || stored.reduce((n, l) => n + l.pdf_bytes, 0) + size > 1048576)
    fail('asset_capacity_exceeded');
  [label.asset_id] = ctx.assets.add({ object_type: 'label', object_id: label.id, files: [pdf] });
  Object.assign(label, { pdf_hash: pdf.sha256, pdf_bytes: size, filename: pdf.filename });
  data.labels.push(label);
  data.ledger.push({
    id: next(data, 'charge'),
    label_id: label.id,
    cents: label.cents,
    at: ctx.virtual_now,
    provenance: 'synthetic'
  });
  quote.status = 'purchased';
  quote.label_id = label.id;
  return label;
}
module.exports = { shipDate, rates, makePdf, purchase, next, find, fail, day, iso, services, formatAddress };
