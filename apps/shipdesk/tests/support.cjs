'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict');
const runtime = process.env.PALE_RUNTIME_ROOT || path.resolve(__dirname, '../../../runtime');
const { Client } = require(path.join(runtime, 'client.cjs'));
const registry = path.join(__dirname, '../registry.json');
const parcel = {
  origin: { catalog_address_id: 'addr-home' },
  destination: { saved_address_id: 'saved-family' },
  package_type: 'box',
  weight_g: 500,
  length_cm: 20,
  width_cm: 15,
  height_cm: 10,
  ship_date: '2026-11-28',
  normalization_accepted: true
};
async function session(run = 'shipdesk-test') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shipdesk-test-')),
    clients = [];
  async function open(role, other = run) {
    const c = new Client('shipdesk', role, other, dir, 'shipdesk-tests', {
      registry,
      ...(role === 'infra' ? { initialProfile: 'sandbox' } : {})
    });
    clients.push(c);
    await c.initialize();
    return c;
  }
  const infra = await open('infra');
  await infra.call('env.snapshot');
  const agent = await open('agent');
  let seq = 0;
  const snap = () => infra.call('env.snapshot');
  const read = (op, args = {}) => agent.call('shipdesk.' + op, args);
  async function write(op, args) {
    return agent.call('shipdesk.' + op, {
      ...args,
      request_id: 'agent-' + ++seq,
      expected_version: (await snap()).version
    });
  }
  async function admin(op, args) {
    return infra.call('env.' + op, { ...args, expected_version: (await snap()).version });
  }
  const success = (r, status = 'committed') => {
    assert.equal(r.status, status, JSON.stringify(r));
    return r.details;
  };
  async function buy() {
    const d = success(await write('draft_save', { parcel }));
    const q = success(await write('quote', { id: d.id }));
    return success(await write('purchase', { id: q.id, service: 'ground' }));
  }
  async function event(operation, payload, at = '2026-11-28T10:00:00Z') {
    return admin('apply_event', {
      event: { event_id: 'evt-' + ++seq, at, operation: 'shipdesk.' + operation, payload }
    });
  }
  return {
    agent,
    infra,
    open,
    dir,
    run,
    snap,
    read,
    write,
    admin,
    event,
    success,
    buy,
    close: async () => {
      await Promise.all(clients.map((c) => c.close()));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}
module.exports = { runtime, session, parcel, registry };
