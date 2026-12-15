'use strict';
const {validateSeed} = require('./src/model.cjs');
const {handleTool} = require('./src/operations.cjs');
const {applyEvent} = require('./src/events.cjs');

const records = data => [...data.equipment, ...data.recipes, ...data.sessions];
module.exports = {
  validateSeed, handleTool, applyEvent, records,
  objects: data => records(data).map(row => row.id),
  references: () => [],
  assetReferences: () => []
};
