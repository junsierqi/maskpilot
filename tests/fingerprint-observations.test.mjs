import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("fixed native sample expectations and bounded observation comparisons retain measured scope", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {chromiumDiagnosticExpectations,CHROMIUM_DIAGNOSTIC_SAMPLE} from "./src/diagnostics-center/chromium-diagnostic-samples.ts";
    import {observationsFromBrowserSnapshot,browserObservationSelection} from "./src/diagnostics-center/browser-evidence.ts";
    const fingerprint=createFingerprint({id:"fingerprint-1",name:"Samples",schema:{graphics:{canvasNoiseSeed:"a14-controlled-seed",canvasNoise:"stable",audioNoise:"stable"},fontText:{expectedFamilies:["Arial"],clientRects:"stable-noise"},media:{plugins:"hidden",pdfViewer:"hidden",mediaDevices:"empty",speechVoices:"empty"},network:{webRtc:"block"},capabilities:{permissions:[{name:"geolocation",state:"denied",origin:"https://example.test"}]}}});
    const plan=createExecutionPlan({profileId:"profile",fingerprint,runtimeSettings:{id:"settings",target:"chromium",headless:true}});
    const expected=chromiumDiagnosticExpectations(plan);
    // Golden fixed-sample hashes were independently observed in owned Chromium for this resource/seed.
    assert.equal(expected.canvasHash,"c579b453");assert.equal(expected.audioHash,"55fdfaa1");
    assert.deepEqual(browserObservationSelection(plan),{fontFamilies:["Arial"],permissionNames:["geolocation"],sample:CHROMIUM_DIAGNOSTIC_SAMPLE});
    const scale=expected.clientRectsScale,baseline={x:10,y:20,width:100,height:50};
    const values={webGl:{vendor:fingerprint.schema.graphics.webglVendor,renderer:fingerprint.schema.graphics.webglRenderer},canvas:{sampleHash:expected.canvasHash,repeatHash:expected.canvasHash},audio:{sampleHash:expected.audioHash,repeatHash:expected.audioHash},webGpu:{adapterAvailable:false},fonts:{entries:[{family:"Arial",available:true}],requested:1,truncated:false},clientRects:{baseline,rect:{x:10*scale.x,y:20*scale.y,width:100*scale.x,height:50*scale.y}},plugins:[],pdfViewer:false,mediaDevices:[],voices:[],permissions:{origin:"https://example.test",entries:[{name:"geolocation",state:"denied"}],truncated:false},viewport:{innerWidth:800,innerHeight:600,outerWidth:820,outerHeight:680,deviceScaleFactor:1},origin:"https://example.test",userAgent:fingerprint.schema.browser.userAgent,platform:fingerprint.schema.hardware.platform,concurrency:8,deviceMemory:8,workerContext:{userAgent:fingerprint.schema.browser.userAgent,languages:fingerprint.schema.locale.languages,platform:fingerprint.schema.hardware.platform,concurrency:8,deviceMemory:8}};
    const snapshot={profileId:"profile",sessionId:"session",planId:plan.id,collectedAt:new Date().toISOString(),world:"isolated-reader",values,unavailable:{}};
    const observe=(id,patch={})=>observationsFromBrowserSnapshot(plan,{...snapshot,values:{...values,...patch}}).find(row=>row.requirementId===id);
    const measured=["graphics.webgl","graphics.canvasNoise","graphics.audioNoise","graphics.webgpu","fontText.expectedFamilies","fontText.clientRects","media.plugins","media.pdfViewer","media.mediaDevices","capabilities.permissions"];
    for(const id of measured)assert.equal(observe(id).status,"passed",id);
    for(const id of ["display.viewport","network.portGuard","context.propagation","media.speechVoices"])assert.equal(observe(id).status,"partial",id);
    assert.equal(observe("graphics.canvasNoise",{canvas:{sampleHash:"00000000",repeatHash:"00000000"}}).status,"failed");
    assert.equal(observe("graphics.audioNoise",{audio:{sampleHash:expected.audioHash,repeatHash:"00000000"}}).status,"failed");
    assert.equal(observe("graphics.webgpu",{webGpu:{adapterAvailable:true}}).status,"failed");
    assert.equal(observe("fontText.expectedFamilies",{fonts:{entries:[{family:"Arial",available:false}],truncated:false}}).status,"failed");
    assert.equal(observe("fontText.expectedFamilies",{fonts:{entries:[{family:"Arial",unavailable:"Timed out"}],truncated:false}}).status,"partial");
    assert.equal(observe("fontText.expectedFamilies",{fonts:{entries:[{family:"Arial",available:true}],truncated:true}}).status,"partial");
    assert.equal(observe("fontText.clientRects",{clientRects:{rect:baseline,reason:"Unstable"}}).status,"partial");
    assert.equal(observe("fontText.clientRects",{clientRects:{baseline,rect:{...baseline,width:101}}}).status,"failed");
    assert.equal(observe("media.plugins",{plugins:[{name:"PDF",filename:"internal",description:"PDF"}]}).status,"failed");
    assert.equal(observe("media.mediaDevices",{mediaDevices:[42]}).status,"unverified");
    assert.equal(observe("capabilities.permissions",{permissions:{origin:"https://example.test",entries:[{name:"geolocation",state:"granted"}],truncated:false}}).status,"failed");
    assert.equal(observe("capabilities.permissions",{permissions:{origin:"https://other.test",entries:[{name:"geolocation",state:"prompt"}],truncated:false}}).status,"partial");
    assert.equal(observe("network.webRtc").status,"unverified");
    assert.equal(observe("context.propagation",{workerContext:{...values.workerContext,userAgent:"Different"}}).status,"failed");
    assert.equal(observe("context.propagation",{workerContext:{...values.workerContext,concurrency:16}}).status,"failed");
    assert.equal(observe("context.propagation",{workerContext:{...values.workerContext,languages:42}}).status,"unverified");
    assert.equal(observe("graphics.webgl",{webGl:undefined}).status,"unverified");
    for(const id of [...measured,"media.speechVoices"]) {
      assert.equal(observationsFromBrowserSnapshot(plan,{...snapshot,world:undefined}).find(row=>row.requirementId===id).status,"unverified",id+" untrusted");
      assert.equal(observationsFromBrowserSnapshot(plan,{...snapshot,profileId:"other"}).find(row=>row.requirementId===id).status,"unverified",id+" foreign");
    }
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});

test("isolated native expression bounds selections and preserves basic reads when worker and optional APIs fail", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";import vm from "node:vm";
    import {chromiumSnapshotExpression} from "./src/runtime-adapter/browser-snapshot-probes.ts";
    const calls={fonts:[],permissions:[],capture:0,output:0,mainGpu:0,mutations:0,workers:0,peers:0};
    const scope={setTimeout,clearTimeout,URL,Blob,innerWidth:800,innerHeight:600,outerWidth:820,outerHeight:680,devicePixelRatio:1,location:{origin:"https://example.test"},screen:{width:800,height:600},
      navigator:{userAgent:"Fixture",platform:"Win32",language:"en-US",languages:["en-US"],hardwareConcurrency:8,deviceMemory:8,plugins:[],pdfViewerEnabled:false,
        mediaDevices:{enumerateDevices:async()=>[],getUserMedia:()=>{calls.capture++;throw Error();}},permissions:{query:async({name})=>{calls.permissions.push(name);return{state:"denied"};}}},
      CSS:{escape:value=>"escaped_"+value},FontFace:class{constructor(name,source){calls.fonts.push(source);}load(){return Promise.resolve({status:"loaded"});}},
      Worker:class{constructor(){calls.workers++;throw Error("Worker policy denied");}},OffscreenCanvas:class{constructor(){calls.mainGpu++;throw Error();}},RTCPeerConnection:class{constructor(){calls.peers++;throw Error();}},
      OfflineAudioContext:class{constructor(){throw Error("Optional offline API unavailable");}},AudioContext:class{constructor(){calls.output++;throw Error();}},
      speechSynthesis:{getVoices:()=>[]},document:{fonts:{add:()=>{calls.mutations++;throw Error();}},createElement:()=>{calls.mutations++;throw Error();}}};
    const snapshot=await vm.runInNewContext(chromiumSnapshotExpression({fontFamilies:Array.from({length:20},(_,i)=>"Font"+i),permissionNames:Array.from({length:40},(_,i)=>"permission"+i)}),scope);
    assert.equal(snapshot.values.userAgent,"Fixture");assert.equal(snapshot.values.concurrency,8);
    assert.equal(calls.fonts.length,16);assert.ok(calls.fonts.every(source=>source.startsWith("local(escaped_")));
    assert.equal(calls.permissions.length,32);assert.equal(snapshot.values.fonts.truncated,true);assert.equal(snapshot.values.permissions.truncated,true);
    for(const key of ["canvas","webGl","webGpu","audio"])assert.equal(typeof snapshot.unavailable[key],"string",key);
    assert.equal(calls.workers,1);assert.equal(calls.capture,0);assert.equal(calls.output,0);assert.equal(calls.mainGpu,0);assert.equal(calls.mutations,0);assert.equal(calls.peers,0);
    assert.match(snapshot.unavailable.webRtc,/does not create peer/);
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});
