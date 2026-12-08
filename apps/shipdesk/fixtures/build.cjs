'use strict';
const crypto = require('node:crypto');
const app = require('../plugin.cjs');
const { iso, day } = require('../shipping.cjs');
const initial = require('./minimal.json'),
  identity = require('./binding.json'),
  policies = require('./policies.json');
const holidays = require('./postal-holidays.json').dates;
const names = [
  'ordinary',
  'incomplete-address',
  'awaiting-handover',
  'missed-pickup',
  'refund-race',
  'read-only'
];
function build(kind = 'ordinary', sender = 1, cutoff = '2026-12-31T23:59:59Z') {
  if (
    ![...names, 'history'].includes(kind) ||
    !Number.isInteger(sender) ||
    sender < 1 ||
    sender > 6 ||
    !Number.isFinite(Date.parse(cutoff))
  )
    throw Error('Invalid fixture, sender or UTC cutoff');
  const data = structuredClone(initial),
    binding = structuredClone(identity),
    policy = structuredClone(policies);
  const account = 'sender-0' + sender,
    person = 'person-0' + sender;
  data.account_id = account;
  data.owner_person_id = person;
  binding.people[0] = {
    person_id: person,
    name: ['Rowan Lake', 'Wren Bell', 'Blair Field', 'Ash Hollow', 'June Maple', 'Alex Finch'][sender - 1]
  };
  Object.assign(binding.accounts[0], { account_id: account, owner_person_id: person });
  data.catalog[0].name = binding.people[0].name;
  const files = new Map(),
    virtual_now = kind === 'history' ? iso(cutoff) : '2026-11-27T12:00:00Z';
  const ctx = {
    virtual_now,
    assets: {
      add({ object_id, files: [pdf] }) {
        const id =
          'seed-' +
          crypto
            .createHash('sha256')
            .update(account + object_id + pdf.sha256)
            .digest('hex')
            .slice(0, 36);
        files.set(id, pdf);
        return [id];
      }
    }
  };
  function call(n, args) {
    return app.handleTool(ctx, data, 'shipdesk.' + n, args).result.details;
  }
  function createDraft(destination, ship_date, weight_g, details = {}) {
    const parcel = {
      origin: { catalog_address_id: 'addr-home' },
      destination: { catalog_address_id: destination },
      ship_date,
      weight_g,
      length_cm: 20,
      width_cm: 15,
      height_cm: 10,
      package_type: 'box',
      normalization_accepted: true,
      ...details
    };
    return call('draft_save', { parcel });
  }
  function purchase(draft, service) {
    const q = call('quote', { id: draft.id });
    return call('purchase', { id: q.id, service });
  }
  if (kind === 'history') {
    // Independent month and parcel streams keep every cutoff a prefix of the same history.
    function choose(key, choices) {
      const hash = crypto
        .createHash('sha256')
        .update(account + '/' + key)
        .digest();
      return choices[hash.readUInt32BE() % choices.length];
    }
    // Explicit boundary mailings and a pre-Thanksgiving parcel exercise the calendar.
    const plannedDays = { '5/0/0': 1, '1/22/1': 25, '1/23/1': 30 };
    for (let month = 0; month < 24; month++) {
      const count = choose(month, [0, 0, 1, 1, 1, 2, 2]);
      for (let slot = 0; slot < count; slot++) {
        const key = month + '/' + slot;
        const pick = (column, values) => choose(key + '/' + column, values);
        const date = plannedDays[sender + '/' + key] ?? (1 + slot * 14 + pick('day', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]));
        const at = Date.UTC(
          2025,
          month,
          date,
          pick('hour', [7, 8, 9, 11, 12, 14, 15, 17, 19, 20]),
          pick('minute', Array.from({ length: 60 }, (_, m) => m)),
          pick('second', Array.from({ length: 60 }, (_, s) => s))
        );
        if (at >= Date.parse(cutoff)) continue;
        ctx.virtual_now = iso(at);
        const origin = pick('origin', [
          'addr-home',
          'addr-home',
          'addr-home',
          'addr-studio',
          'addr-office'
        ]);
        const recipient = pick(
          'recipient',
          data.catalog.filter((a) => a.id !== origin && a.id !== 'addr-incomplete')
        );
        const [package_type, length_cm, width_cm, height_cm, weight_g] = pick('contents', [
          ['envelope', 24, 17, 1, 85],
          ['envelope', 32, 24, 2, 215],
          ['tube', 64, 8, 8, 470],
          ['box', 23, 15, 11, 840],
          ['box', 32, 26, 18, 1750],
          ['box', 14, 12, 8, 325],
          ['box', 45, 29, 24, 4100]
        ]);
        // Historical senders postpone handover on published postal holidays.
        const deferred = holidays.includes(iso(at + day).slice(0, 10));
        const draft = createDraft(
          recipient.id,
          iso(at + (deferred ? 2 : 1) * day).slice(0, 10),
          weight_g + pick('packing', [0, 7, 24, 38]),
          {
            origin: { catalog_address_id: origin },
            package_type,
            length_cm,
            width_cm,
            height_cm
          }
        );
        const label = purchase(
          draft,
          pick('service', ['ground', 'ground', 'ground', 'priority', 'priority', 'express'])
        );
        const variant = pick('outcome', [0, 1, 2, 2, 2, 3, 4, 5]);
        const facility = pick('facility', [
          'Fernhaven depot',
          'Westmere sorting office',
          'Rainport station'
        ]);
        function after(hours, action) {
          const delay = pick('delay-' + hours, Array.from({ length: 60 }, (_, minute) => minute));
          const timestamp = at + hours * 3600000 + delay * 60000 + (deferred && hours >= 24 ? day : 0);
          if (timestamp < Date.parse(cutoff)) {
            ctx.virtual_now = iso(timestamp);
            action();
          }
        }
        function event(name, payload) {
          app.applyEvent(ctx, data, {
            operation: 'shipdesk.' + name,
            event_id:
              'history-' +
              sender +
              '-' +
              key.replace('/', '-') +
              '-' +
              name +
              '-' +
              ctx.virtual_now.slice(8, 13).replace('T', '-'),
            payload
          });
        }
        if (variant < 2) {
          let refund;
          after(1, () => {
            refund = call('refund_request', { id: label.id });
          });
          if (variant === 1)
            after(24, () =>
              event('carrier_scan', { label_id: label.id, status: 'accepted', facility_id: facility })
            );
          after(30, () =>
            event('refund_result', {
              refund_request_id: refund.id,
              outcome: variant ? 'denied' : 'approved',
              reason: variant
                ? pick('denial', ['Acceptance scan on file', 'Postage used at drop-off'])
                : pick('approval', ['Duplicate postage voided', 'Mailing cancelled before handover'])
            })
          );
        } else if (variant < 4) {
          const pickup = call('pickup_book', {
            label_ids: [label.id],
            instructions: pick('instructions', [
              'Ring at reception',
              'Blue bin by side door',
              'Mailroom shelf B',
              'Ask for the studio manager'
            ])
          });
          after(26, () =>
            event('pickup_result', {
              pickup_id: pickup.id,
              outcome: variant === 2 ? 'completed' : 'missed',
              reason:
                variant === 2
                  ? pick('visit', ['Collected at reception', 'Handed over by sender'])
                  : pick('miss', ['Side gate locked', 'Parcel was not set out'])
            })
          );
          if (variant === 2) {
            for (const [hours, status] of [
              [27, 'accepted'],
              [48, 'in_transit'],
              [72, 'delivered']
            ]) {
              after(hours, () =>
                event('carrier_scan', { label_id: label.id, status, facility_id: facility })
              );
            }
          }
        } else if (variant === 4)
          after(24, () =>
            event('carrier_scan', { label_id: label.id, status: 'accepted', facility_id: facility })
          );
      }
    }
  } else if (kind === 'incomplete-address') createDraft('addr-incomplete', '2026-11-28', 500);
  else if (['awaiting-handover', 'missed-pickup', 'refund-race'].includes(kind)) {
    const label = purchase(createDraft('addr-family', '2026-11-28', 500), 'ground');
    if (kind === 'missed-pickup') {
      const pickup = call('pickup_book', { label_ids: [label.id] });
      ctx.virtual_now = '2026-11-28T09:00:00Z';
      app.applyEvent(ctx, data, {
        event_id: 'seed-missed',
        operation: 'shipdesk.pickup_result',
        payload: { pickup_id: pickup.id, outcome: 'missed', reason: 'No parcel at the door' }
      });
    }
    if (kind === 'refund-race') call('refund_request', { id: label.id });
  } else if (kind === 'read-only') policy.sandbox = structuredClone(policy.scenario);
  const clock = kind === 'missed-pickup' ? ctx.virtual_now : virtual_now;
  const bundle = {
    dataset: structuredClone(require('../contribution/dataset.json')),
    catalog: structuredClone(require('../contribution/assets.catalog.json')),
    blobs: {}
  };
  bundle.dataset.dataset_id = 'shipdesk-' + kind + '-' + sender;
  if (kind === 'history') {
    bundle.dataset.description = 'Synthetic domestic postage history for ' + account;
    bundle.dataset.sources[0].generation.parameters = { sender, cutoff };
  }
  for (const label of data.labels) {
    if (Date.parse(label.print_until) < Date.parse(clock)) {
      delete label.asset_id;
      continue;
    }
    const id = label.asset_id,
      pdf = files.get(id);
    bundle.blobs[id] = pdf.base64;
    bundle.catalog.assets.push({
      schema_version: 'pale.asset-descriptor.v1',
      asset_id: id,
      scope: { level: 'package', app_id: 'shipdesk' },
      roles: ['content.attachment'],
      subjects: [{ app_id: 'shipdesk', account_id: account, object_type: 'label', object_id: label.id }],
      mime_type: pdf.mime_type,
      availability: { status: 'ready' },
      storage: {
        adapter: 'storage.inline',
        path: 'assets/' + pdf.filename,
        packaging: 'bundled',
        inline_base64: pdf.base64
      },
      integrity: { bytes: label.pdf_bytes, sha256: pdf.sha256 },
      provenance: { dataset_id: bundle.dataset.dataset_id, source_ids: ['authored'] },
      publication: 'restricted',
      access: { audience: ['agent'], rule: 'parent_object' },
      media: {},
      extensions: []
    });
  }
  const assets = bundle.catalog.assets;
  if (
    assets.length > 32 ||
    assets.some((a) => a.integrity.bytes > 16384) ||
    assets.reduce((n, a) => n + a.integrity.bytes, 0) > 524288
  )
    throw Error('Seed PDF budget exceeded');
  bundle.dataset.expected_counts = { records: app.records(data).length, assets: assets.length };
  return { virtual_now: clock, data, binding, policies: policy, bundle };
}
module.exports = { build, names };
if (require.main === module)
  console.log(JSON.stringify(build(process.argv[2], Number(process.argv[3] || 1), process.argv[4])));
