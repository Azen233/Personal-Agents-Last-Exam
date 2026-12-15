'use strict';
const path = require('node:path');
const os = require('node:os');
const {runtime,registry,load,connect} = require('./load.cjs');
const {start} = require(path.join(runtime,'web/server.cjs'));
async function main() {
  const home=process.argv[2]||'mina', later=process.argv[3]==='december';
  if(!['mina','jo','ren'].includes(home)) throw Error('Choose mina, jo, or ren');
  const run=process.env.PALE_RUN_ID||'supperclock-'+home+(later?'-december':'-november');
  const stateDir=process.env.PALE_STATE_DIR||path.join(os.homedir(),'.pale','supperclock');
  const infra=connect('infra',run,stateDir,{initialProfile:'sandbox'});
  try {
    await infra.initialize();
    const before=await infra.call('env.snapshot');
    if(before.version.epoch===1 && before.version.revision===0) await load(infra,home,later);
  } finally {await infra.close();}
  const host=await start({app:'supperclock',registry,run,stateDir,profile:'sandbox',port:Number(process.env.PORT||0)});
  console.log('Open the private local session link in your own browser:\n'+host.accessUrl);
  async function close(){await host.close();process.exitCode=0;}
  process.once('SIGINT',close);process.once('SIGTERM',close);
}
if(require.main===module) main().catch(error=>{console.error(error.message);process.exitCode=1;});
