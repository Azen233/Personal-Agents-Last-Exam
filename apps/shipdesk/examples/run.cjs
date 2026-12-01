'use strict';
const app = require('../plugin.cjs');
const seed = require('../fixtures/minimal.json');
const scenario = require('./scenario.json');
if (require.main === module) {
  const result = app.applyEvent({ virtual_now: scenario.at }, structuredClone(seed), scenario);
  console.log(
    JSON.stringify({
      operation: scenario.operation,
      tariff_revision: result.tariff_revision,
      notice: result.notices[0].id
    })
  );
}
