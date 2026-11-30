import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("native timezone readiness requires an isolated supported matching acknowledgement", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createServer} from "node:http";
    import {WebSocketServer} from "ws";
    import {readChromiumTimezoneStatus} from "./src/runtime-adapter/chromium-timezone.ts";
    const sockets=new WebSocketServer({noServer:true});let value,missingWorld=false,exception=false,evaluations=0;
    const server=createServer((request,response)=>{
      assert.equal(request.url,"/json/list");response.setHeader("content-type","application/json");
      response.end(JSON.stringify([{id:"owned",type:"page",url:"about:blank",webSocketDebuggerUrl:"ws://127.0.0.1:"+server.address().port+"/devtools/page/owned"}]));
    });
    server.on("upgrade",(request,socket,head)=>sockets.handleUpgrade(request,socket,head,client=>sockets.emit("connection",client)));
    sockets.on("connection",socket=>socket.on("message",raw=>{
      const message=JSON.parse(String(raw));let result;
      if(message.method==="Inspector.enable")result={};
      else if(message.method==="Page.getFrameTree")result={frameTree:{frame:{id:"frame"}}};
      else if(message.method==="Page.createIsolatedWorld") {assert.equal(message.params.frameId,"frame");result=missingWorld?{}:{executionContextId:7};}
      else {assert.equal(message.method,"Runtime.evaluate");assert.equal(message.params.contextId,7);assert.equal(message.params.allowUnsafeEvalBlockedByCSP,false);evaluations++;result=exception?{exceptionDetails:{text:"Unavailable native Intl"}}:{result:{value}};}
      socket.send(JSON.stringify({id:message.id,result}));
    }));
    await new Promise(done=>server.listen(0,"127.0.0.1",done));
    const port=server.address().port,session={id:"owned",profileId:"profile",status:"running",cdpPort:port,cdpEndpoint:"http://127.0.0.1:"+port};
    try {
      for(const [payload,status]of [
        [{supported:true,canonical:"America/New_York",actual:"America/New_York"},"applied"],
        [{supported:true,canonical:"America/New_York",actual:"UTC"},"mismatch"],
        [{supported:false},"unsupported"],
        [null,"unavailable"],[[],"unavailable"],[{supported:"false"},"unavailable"],
        [{supported:true,canonical:"UTC"},"unavailable"],[{supported:true,canonical:"",actual:""},"unavailable"]
      ]) {value=payload;assert.equal(await readChromiumTimezoneStatus(session,"US/Eastern"),status);}
      exception=true;assert.equal(await readChromiumTimezoneStatus(session,"UTC"),"unavailable");exception=false;
      missingWorld=true;const before=evaluations;assert.equal(await readChromiumTimezoneStatus(session,"UTC"),"unavailable");
      assert.equal(evaluations,before,"A missing isolated reader must not fall back to main-world evaluation");
    } finally {for(const socket of sockets.clients)socket.terminate();await new Promise(done=>sockets.close(done));await new Promise(done=>server.close(done));}
  `], { stdio: "pipe", windowsHide: true, timeout: 30000 });
});
