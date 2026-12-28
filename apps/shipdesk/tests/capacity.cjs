'use strict';
const assert = require('node:assert/strict'),
  path = require('node:path');
const { runtime, registry, parcel } = require('./support.cjs');
const model = require(path.join(runtime, 'core/runtime.cjs')).createRuntime({ registryFile: registry });
let state = model.create('shipdesk', 'budget', 'sandbox'),
  seq = 0;
function invoke(role, name, args) {
  const out = model.execute(state, role, name, {
    ...args,
    request_id: 'budget-' + ++seq,
    expected_version: model.version(state)
  });
  state = out.state;
  return out.result;
}
function write(tool, args) {
  const r = invoke('agent', 'shipdesk.' + tool, args);
  assert.equal(r.status, 'committed', r.message);
  return r.details;
}
const newDraft = () => write('draft_save', { parcel });
function buy() {
  return write('purchase', { id: write('quote', { id: newDraft().id }).id, service: 'ground' });
}
for (let i = 0; i < 32; i++) buy();
const bundle = structuredClone(state.resources.bundle);
bundle.dataset.expected_counts.records = require('../plugin.cjs').records(state.data).length;
const loaded = invoke('infra', 'env.load_seed', {
  data: state.data,
  binding: state.binding,
  policies: state.policies,
  bundle
});
assert.equal(loaded.status, 'ready', loaded.message);
assert.equal(loaded.quality.counts.assets, 32);
assert.ok(loaded.quality.counts.total_bytes <= 524288);
for (let i = 0; i < 32; i++) buy();
const q = write('quote', { id: newDraft().id }),
  before = structuredClone(state);
const denied = invoke('agent', 'shipdesk.purchase', { id: q.id, service: 'ground' });
assert.equal(denied.status, 'asset_capacity_exceeded');
assert.deepEqual(state.data, before.data);
assert.deepEqual(state.receipts, before.receipts);
assert.deepEqual(state.resources, before.resources);
assert.deepEqual(model.version(state), model.version(before));
console.log(
  JSON.stringify({
    passed: true,
    seed_assets: 32,
    seed_decoded_bytes: loaded.quality.counts.total_bytes,
    final_assets: state.resources.quality.counts.assets,
    final_decoded_bytes: state.resources.quality.counts.total_bytes,
    denied: denied.status
  })
);
