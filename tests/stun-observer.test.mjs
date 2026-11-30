import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createSocket } from "node:dgram";
import test from "node:test";
import { startStunObserver } from "./helpers/stun-observer.mjs";

test("controlled UDP observer requires actual binding packets and releases its socket", async()=>{
  const previous=process.env.MASKPILOT_TEST_STUN_WSL_DISTRIBUTION;delete process.env.MASKPILOT_TEST_STUN_WSL_DISTRIBUTION;
  let observer,count=0;const sender=createSocket("udp4");
  try{
    observer=await startStunObserver(()=>count++);const port=Number(observer.url.split(":").at(-1));
    const valid=Buffer.alloc(20);valid.writeUInt16BE(1);valid.writeUInt32BE(0x2112a442,4);
    const invalidType=Buffer.from(valid);invalidType.writeUInt16BE(2);
    const invalidCookie=Buffer.from(valid);invalidCookie.writeUInt32BE(0,4);
    for(const packet of [valid.subarray(0,19),invalidType,invalidCookie,valid])await new Promise((done,reject)=>sender.send(packet,port,"127.0.0.1",error=>error?reject(error):done()));
    const deadline=Date.now()+1000;while(!count&&Date.now()<deadline)await new Promise(done=>setTimeout(done,10));
    assert.equal(count,1);observer.assertHealthy();
  }finally{
    sender.close();await observer?.stop();
    if(previous===undefined)delete process.env.MASKPILOT_TEST_STUN_WSL_DISTRIBUTION;else process.env.MASKPILOT_TEST_STUN_WSL_DISTRIBUTION=previous;
  }
});
