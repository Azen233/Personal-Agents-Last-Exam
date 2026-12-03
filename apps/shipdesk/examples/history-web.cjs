'use strict';
const { build } = require('../fixtures/build.cjs');
const { session, registry, runtime } = require('../tests/support.cjs');
const path = require('node:path');
async function main() {
  const seed = build('history', Number(process.argv[2] || 2), process.argv[3]);
  const s = await session('shipdesk-history');
  let host;
  try {
    s.success(await s.admin('load_seed', { ...seed, request_id: 'demo-history' }), 'ready');
    host = await require(path.join(runtime, 'web/server.cjs')).start({
      app: 'shipdesk',
      run: s.run,
      stateDir: s.dir,
      registry
    });
    console.log('Open ' + host.accessUrl.replace('/#', '/history#'));
    await new Promise((resolve) => {
      process.once('SIGINT', resolve);
      process.once('SIGTERM', resolve);
    });
  } finally {
    await host?.close();
    await s.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
