'use strict';
const crypto = require('node:crypto');
const app = require('../plugin.cjs');
const { iso, day } = require('../shipping.cjs');
const initial = require('./minimal.json'),
  identity = require('./binding.json'),
  policies = require('./policies.json');
const names = [
  'ordinary',
  'incomplete-address',
  'awaiting-handover',
  'missed-pickup',
  'refund-race',
  'read-only'
];
function build(kind = 'ordinary', sender = 1, cutoff = '2027-01-01T00:00:00Z') {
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
  function createDraft(destination, ship_date, weight_g) {
    const parcel = {
      origin: { catalog_address_id: 'addr-home' },
      destination: { catalog_address_id: destination },
      ship_date,
      weight_g,
      length_cm: 20,
      width_cm: 15,
      height_cm: 10,
      package_type: 'box',
      normalization_accepted: true
    };
    return call('draft_save', { parcel });
  }
  function purchase(draft, service) {
    const q = call('quote', { id: draft.id });
    return call('purchase', { id: q.id, service });
  }
  if (kind === 'history') {
    for (let month = 0; month < 24; month++) {
      const date = month === 0 ? 1 : month === 23 ? 31 : 2 + ((sender * 7 + month * 3) % 25);
      const at = Date.UTC(2025, month, date, 6 + sender);
      if (at >= Date.parse(cutoff)) continue;
      ctx.virtual_now = iso(at);
      const draft = createDraft(
        data.catalog[1 + ((month + sender) % 6)].id,
        iso(at + day).slice(0, 10),
        300 + (((month + sender) * 125) % 3300)
      );
      const label = purchase(draft, ['ground', 'priority', 'express'][(month + sender) % 3]);
      const variant = (month + sender) % 6;
      function after(hours, action) {
        const timestamp = at + hours * 3600000;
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
            month +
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
            event('carrier_scan', { label_id: label.id, status: 'accepted', facility_id: 'depot-01' })
          );
        after(30, () =>
          event('refund_result', {
            refund_request_id: refund.id,
            outcome: variant ? 'denied' : 'approved',
            reason: variant ? 'Carrier accepted parcel' : 'Unused postage confirmed'
          })
        );
      } else if (variant < 4) {
        const pickup = call('pickup_book', { label_ids: [label.id], instructions: 'Front desk' });
        after(26, () =>
          event('pickup_result', {
            pickup_id: pickup.id,
            outcome: variant === 2 ? 'completed' : 'missed',
            reason: variant === 2 ? 'Collected at front desk' : 'Parcel absent'
          })
        );
        if (variant === 2) {
          for (const [hours, status] of [
            [27, 'accepted'],
            [48, 'in_transit'],
            [72, 'delivered']
          ]) {
            after(hours, () =>
              event('carrier_scan', { label_id: label.id, status, facility_id: 'depot-01' })
            );
          }
        }
      } else if (variant === 4)
        after(24, () =>
          event('carrier_scan', { label_id: label.id, status: 'accepted', facility_id: 'depot-01' })
        );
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
