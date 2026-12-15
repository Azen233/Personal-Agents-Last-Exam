'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const runtime = path.resolve(process.env.PALE_RUNTIME_ROOT || path.join(root, '../../runtime'));
const {Client} = require(path.join(runtime,'client.cjs'));
const registry = path.join(root,'registry.json');
const {cutoff,december,homes,binding} = require('../data/build-history.cjs');
const manifest = require('../contribution/dataset.json');
const catalog = require('../contribution/assets.catalog.json');
const {records} = require('../plugin.cjs');
const read = file => JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
function loadArgs(home, later, version) {
  if(!homes.includes(home)) throw Error('Unknown household '+home);
  const data=read('fixtures/'+(later?'december':'households')+'/'+home+'.json');
  const bundle={dataset:{...manifest,expected_counts:{records:records(data).length,assets:0}},catalog,blobs:{}};
  const args={data,binding:binding(home),bundle,policies:read('fixtures/policies.json'),expected_version:version,
    request_id:'load-'+home+'-'+(later?'dec':'nov')+'-'+version.epoch+'-'+version.revision,virtual_now:later?december:cutoff};
  const payload={jsonrpc:'2.0',id:12345,method:'tools/call',params:{name:'env.load_seed',arguments:args}};
  if(Buffer.byteLength(JSON.stringify(payload)+'\n')>2*1024*1024) throw Error('Seed load exceeds transport limit');
  return args;
}
function connect(role,run,stateDir,options={}) {
  return new Client('supperclock',role,run,stateDir,'supperclock-'+role,{registry,...options});
}
async function load(infra,home,later=false) {
  const snap=await infra.call('env.snapshot');
  const args=loadArgs(home,later,snap.version),result=await infra.call('env.load_seed',args);
  if(result.status!=='ready') throw Error('Seed rejected: '+JSON.stringify(result));
  return {result,args};
}
module.exports={root,runtime,registry,loadArgs,load,read,connect};
