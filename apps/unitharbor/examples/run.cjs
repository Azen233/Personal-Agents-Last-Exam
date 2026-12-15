'use strict';
const { applyEvent } = require('../plugin.cjs');
const scenario = require('./scenario.json');
const data = applyEvent({ virtual_now: scenario.at }, require('../fixtures/minimal.json'), scenario);
require('node:assert/strict').equal(data.facilities[1].types[1].available.length, 0);
console.log('Inventory revision 2: the selected 5x10 offer at facility-02 is unavailable.');
