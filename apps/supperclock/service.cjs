#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');

let dir = __dirname;
let runtime = process.env.PALE_RUNTIME_ROOT;
while (!runtime) {
  const candidate = path.join(dir, 'runtime');
  if (fs.existsSync(path.join(candidate, 'launch.cjs'))) runtime = candidate;
  else {
    const parent = path.dirname(dir);
    if (parent === dir) throw Error('Set PALE_RUNTIME_ROOT to the public runtime directory.');
    dir = parent;
  }
}
require(path.join(path.resolve(runtime), 'launch.cjs')).main({appDirectory: __dirname, fixedApp: 'supperclock'});
