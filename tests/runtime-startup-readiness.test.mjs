import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("native startup waits for an owned readable page after browser discovery without accepting invalid targets", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';import {createServer} from 'node:http';import {EventEmitter} from 'node:events';import {PassThrough} from 'node:stream';
    import {waitForChromiumReady} from './src/runtime-adapter/chromium-process.ts';
    const events=new EventEmitter();let port,phase=0,settled=false;
    const child=Object.assign(new EventEmitter(),{exitCode:null,signalCode:null,stderr:new PassThrough()});
    const server=createServer((q,r)=>{
      r.setHeader('content-type','application/json');
      if(q.url==='/json/version')r.end(JSON.stringify({webSocketDebuggerUrl:'ws://127.0.0.1:'+port+'/devtools/browser/owned'}));
      else{
        const page=webSocketDebuggerUrl=>({type:'page',url:'about:blank',webSocketDebuggerUrl});
        const valid='ws://127.0.0.1:'+port+'/devtools/page/current';
        const data=phase===0?[]:phase===1?{targets:[]}:phase===2?[
          {type:'worker',url:'about:blank',webSocketDebuggerUrl:valid},
          {type:'page',url:'chrome://settings/',webSocketDebuggerUrl:valid},
          page('ws://127.0.0.1:1/devtools/page/foreign'),page('ws://user@127.0.0.1:'+port+'/devtools/page/foreign'),
          page('ws://127.0.0.1:'+port+'/devtools/page/'),page(valid+'#fragment')]:[page(valid)];
        r.end(JSON.stringify(data));events.emit('inventory');
      }
    });
    await new Promise(r=>server.listen(0,'127.0.0.1',r));port=server.address().port;
    const next=()=>new Promise(r=>events.once('inventory',r));const first=next();
    const ready=waitForChromiumReady(child,port).then(()=>{settled=true;});
    child.stderr.write('DevTools listening on ws://127.0.0.1:'+port+'/devtools/browser/owned\\n');
    try{
      assert.equal(await Promise.race([first.then(()=>'inventory'),ready.then(()=>'premature')]),'inventory');
      for(phase=1;phase<=3;phase++){assert.equal(settled,false);const observed=next();await observed;}
      await ready;assert.equal(settled,true);
    }finally{child.exitCode=0;await ready.catch(()=>{});server.closeAllConnections();await new Promise(r=>server.close(r));}
    console.log(JSON.stringify({validationType:'fixture-only',browserEndpointAloneInsufficient:true,emptyMalformedAndForeignTargetsRejected:true,validPageAcknowledged:true}));
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});

test("native startup does not accept foreign browser discovery or a process that exits before its page", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';import {createServer} from 'node:http';import {PassThrough} from 'node:stream';import {EventEmitter} from 'node:events';
    import {waitForChromiumReady} from './src/runtime-adapter/chromium-process.ts';
    for(const mode of ['foreign-browser','exited-before-page']){
      let port,observed;const requestSeen=new Promise(r=>observed=r),child=Object.assign(new EventEmitter(),{exitCode:null,signalCode:null,stderr:new PassThrough()});let pageReads=0;
      const server=createServer((q,r)=>{r.setHeader('content-type','application/json');
        if(q.url==='/json/version'){r.end(JSON.stringify({webSocketDebuggerUrl:'ws://127.0.0.1:'+port+'/devtools/browser/'+(mode==='foreign-browser'?'foreign':'owned')}));observed();}
        else{pageReads++;child.exitCode=1;r.end(JSON.stringify([{type:'page',url:'about:blank',webSocketDebuggerUrl:'ws://127.0.0.1:'+port+'/devtools/page/owned'}]));}
      });
      await new Promise(r=>server.listen(0,'127.0.0.1',r));port=server.address().port;
      const ready=waitForChromiumReady(child,port);const rejected=assert.rejects(ready,error=>error.name==='RuntimeProcessExitError'&&error.code==='MP_RUNTIME_ABNORMAL_EXIT');
      child.stderr.write('DevTools listening on ws://127.0.0.1:'+port+'/devtools/browser/owned\\n');
      try{await requestSeen;if(mode==='foreign-browser')child.exitCode=1;await rejected;if(mode==='foreign-browser')assert.equal(pageReads,0);else assert.equal(pageReads,1);}
      finally{child.exitCode=1;await ready.catch(()=>{});server.closeAllConnections();await new Promise(r=>server.close(r));}
    }
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});
