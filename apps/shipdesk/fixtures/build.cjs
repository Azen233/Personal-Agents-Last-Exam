'use strict';
const crypto = require('node:crypto');
const app = require('../plugin.cjs');
const { iso, day } = require('../shipping.cjs');
const initial = require('./minimal.json'),
  identity = require('./binding.json'),
  policies = require('./policies.json');
const { businessDate, zoneFor } = require('../postal.cjs');
const places = require('./places.json');
const books = [
  '97403 97032 98261 97759 97205 98368 97032 97381',
  '98101 94103 98109 83702 98103 99201 94103 98004',
  '10001 11201 10003 02108 10011 19103 11201 07030',
  '60601 53202 60614 48226 60607 55401 53202 60201',
  '78701 75201 78704 77002 78702 85004 75201 78664',
  '80202 84101 80203 80302 80204 80903 84101 80521'
];
function addressBook(data, sender, choose) {
  const zips = books[sender - 1].split(' ');
  // A saved apartment pair deliberately shares a building but not a unit.
  const first = [
    'Terry',
    'Jules',
    'Quinn',
    'Robin',
    'Jo',
    'Reese',
    'Drew',
    'Kit',
    'Charlie',
    'Rio',
    'Lynn',
    'Dana'
  ];
  const last = [
    'West',
    'Quill',
    'Stone',
    'Hill',
    'Reed',
    'Shore',
    'Lake',
    'Vega',
    'Sage',
    'Hale',
    'Perry',
    'Dale'
  ];
  const streets = [
    'Aster',
    'Grove',
    'Vale',
    'Petal',
    'Orchid',
    'Bluff',
    'Wren',
    'Clay',
    'Garland',
    'Maple',
    'Dune'
  ];
  data.catalog.forEach((a, i) => {
    const k = i === 6 ? 1 : i;
    const postal = zips[i];
    Object.assign(a, {
      postal,
      city: places[postal][0],
      zone: zoneFor(zips[0], postal),
      street:
        33 +
        sender * 117 +
        k * 13 +
        ' ' +
        choose('street' + k, streets) +
        ' ' +
        choose('suffix' + k, ['Way', 'Court', 'Lane', 'Place']),
      name: i ? choose('first' + k, first) + ' ' + choose('last' + k, last) : a.name
    });
    if (a.unit) a.unit = 'Apt ' + (sender * 3 + (i === 6 ? 2 : 1));
  });
  data.saved_addresses = data.saved_addresses.filter(
    (_, i) => i !== 7 && i !== [3, 4, 5, 2, 6, 1][sender - 1]
  );
}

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
    addressBook(data, sender, choose);
    // Explicit boundary mailings and a pre-Thanksgiving parcel exercise the calendar.
    const plannedDays = { '5/0/0': 1, '1/22/1': 25, '1/23/1': 30 };
    for (let month = 0; month < 24; month++) {
      const count = choose(month, [0, 0, 1, 1, 1, 2, 2]);
      for (let slot = 0; slot < count; slot++) {
        const key = month + '/' + slot;
        const pick = (column, values) => choose(key + '/' + column, values);
        const date =
          plannedDays[sender + '/' + key] ??
          1 + slot * 14 + pick('day', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
        const at = Date.UTC(
          2025,
          month,
          date,
          pick('hour', [7, 8, 9, 11, 12, 14, 15, 17, 19, 20]),
          pick(
            'minute',
            Array.from({ length: 60 }, (_, m) => m)
          ),
          pick(
            'second',
            Array.from({ length: 60 }, (_, s) => s)
          )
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
        const integer = (key, lo, hi) =>
          lo +
          pick(
            key,
            Array.from({ length: hi - lo + 1 }, (_, i) => i)
          );
        const package_type = pick('contents', ['envelope', 'envelope', 'tube', 'box', 'box', 'box', 'box']);
        const [length_cm, width_cm, height_cm, weight_g] =
          package_type === 'envelope'
            ? [
                integer('long', 20, 36),
                integer('short', 12, 19),
                integer('thick', 1, 3),
                integer('mass', 54, 363)
              ]
            : package_type === 'tube'
              ? ((diameter) => [integer('roll', 35, 81), diameter, diameter, integer('mass', 250, 1080)])(
                  integer('diameter', 5, 12)
                )
              : ((length, width, height) => [
                  length,
                  width,
                  height,
                  Math.ceil((length * width * height * integer('density', 42, 225)) / 1000) +
                    integer('packing', 45, 210)
                ])(integer('long', 25, 53), integer('short', 15, 24), integer('thick', 6, 15));
        const shipDate = businessDate(at, 1);
        const draft = createDraft(recipient.id, shipDate, weight_g, {
          origin: { catalog_address_id: origin },
          package_type,
          length_cm,
          width_cm,
          height_cm
        });
        const label = purchase(
          draft,
          pick('service', ['ground', 'ground', 'ground', 'priority', 'priority', 'express'])
        );
        const variant = pick('outcome', [0, 1, 2, 2, 2, 3, 4, 5]);
        const source = data.catalog.find((a) => a.id === origin);
        const facility = source.city + ' station';
        const handover = Date.parse(shipDate) + integer('arrival', 510, 920) * 60000;
        const accepted = handover + integer('intake', 9, 128) * 60000;
        const delivered =
          Date.parse(
            businessDate(
              Date.parse(shipDate),
              integer('days', label.service === 'express' ? 1 : 2, label.service === 'ground' ? 5 : 3)
            )
          ) +
          integer('delivery', 540, 1130) * 60000;
        const transit = accepted + Math.floor(((delivered - accepted) * integer('progress', 18, 79)) / 100);
        function after(timestamp, action) {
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
          after(at + integer('request', 8, 290) * 60000, () => {
            refund = call('refund_request', { id: label.id });
          });
          if (variant === 1)
            after(accepted, () =>
              event('carrier_scan', { label_id: label.id, status: 'accepted', facility_id: facility })
            );
          after(accepted + integer('decision', 93, 2470) * 60000, () =>
            event('refund_result', {
              refund_request_id: refund.id,
              outcome: variant ? 'denied' : 'approved',
              reason: variant
                ? pick('denial', ['Acceptance scan on file', 'Postage used at drop-off'])
                : pick('approval', ['Unused postage credited before carrier acceptance', 'Mailing cancelled before handover'])
            })
          );
        } else if (variant < 4) {
          const pickup = call('pickup_book', {
            label_ids: [label.id],
            instructions:
              pick(
                'where',
                origin === 'addr-home'
                  ? [
                      'Under the porch bench',
                      'Inside the screen door',
                      'Beside the planter',
                      'In the covered bin',
                      'At the side gate'
                    ]
                  : ['At reception', 'On the dispatch cart', 'In the parcel room', 'At the loading desk']
              ) +
              pick('note', [
                '. Ring once.',
                '. Please avoid the bell.',
                '. Use the ramp.',
                '. Ask for ' + source.name.split(' ')[0] + '.',
                '. Take only the marked ' + package_type + '.',
                '. Call on arrival.',
                '. Look for the ' + pick('color', ['red', 'blue', 'green', 'white']) + ' tag.'
              ])
          });
          after(handover, () =>
            event('pickup_result', {
              pickup_id: pickup.id,
              outcome: variant === 2 ? 'completed' : 'missed',
              reason:
                variant === 2
                  ? pick('visit', [
                      'Handed over by ' + source.name,
                      'Collected at the designated location',
                      'Sender met carrier outside',
                      'Picked up the marked ' + package_type,
                      origin === 'addr-home' ? 'Collected at the front entrance' : 'Released by reception'
                    ])
                  : pick('miss', [
                      'Parcel was not set out',
                      'No matching ' + package_type + ' found',
                      'Sender requested a later visit',
                      'Access blocked during the route',
                      origin === 'addr-home' ? 'Side gate locked' : 'Office closed when carrier arrived'
                    ])
            })
          );
          if (variant === 2) {
            for (const [timestamp, status, site] of [
              [accepted, 'accepted', facility],
              [transit, 'in_transit', source.city + ' processing center'],
              [delivered, 'delivered', recipient.city + ' delivery unit']
            ]) {
              after(timestamp, () =>
                event('carrier_scan', { label_id: label.id, status, facility_id: site })
              );
            }
          }
        } else if (variant === 4)
          after(accepted, () =>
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
    bundle.dataset.description =
      'Shared postal catalog plus synthetic domestic postage history for ' + account;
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
