import assert from "node:assert/strict";
import {mkdtemp,writeFile,mkdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import test from "node:test";
import {createServer} from "node:http";
import {register} from "tsx/esm/api";
import {connectChromiumWebSocket,navigateChromiumFixture} from "./helpers/chromium-cdp.mjs";
import {cleanupNativeFixture,assertNativeFixtureRootAbsent} from "./helpers/native-fixture-cleanup.mjs";
register();
const {createFingerprint}=await import("../src/fingerprint-core/index.ts");
const {createExecutionPlan}=await import("../src/browser-bridge/index.ts");
const {buildChromiumRuntimeConfiguration}=await import("../src/browser-carriers/chromium-runtime-config.ts");
const {createChromiumProcessRuntimeAdapter}=await import("../src/runtime-adapter/index.ts");
const {assertChromiumMobileReady}=await import("../src/runtime-adapter/chromium-mobile.ts");
const {withChromiumConnection,createChromiumReaderContext}=await import("../src/runtime-adapter/chromium-connection.ts");
async function mobileWorkerContexts() {
  const cleanup = [], result = {}, nonce = `${Date.now()}-${Math.random()}`;
  const bounded = (subscribe, label) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error(`Native ${label} response unavailable`)), 3000);
    subscribe(value => { clearTimeout(timer); value?.error ? reject(Error(value.error)) : resolve(value); }, error => { clearTimeout(timer); reject(Error(`Native ${label} failed: ${error.message}`)); });
  });
  let failure;
  try {
    const worker = new Worker(`/worker.js?type=dedicated&nonce=${nonce}`); cleanup.push(() => worker.terminate());
    result.dedicated = await bounded((done, fail) => { worker.onmessage = event => done(event.data); worker.onerror = fail; }, "dedicated worker");
    const shared = new SharedWorker(`/worker.js?type=shared&nonce=${nonce}`); cleanup.push(() => shared.port.close());
    result.shared = await bounded((done, fail) => { shared.port.onmessage = event => done(event.data); shared.onerror = fail; shared.port.start(); }, "shared worker");
    const registration = await navigator.serviceWorker.register(`/sw-${nonce}/worker.js`, { scope: `/sw-${nonce}/` });
    cleanup.push(async () => { if (!await registration.unregister()) throw Error("Native service worker unregister was not acknowledged"); });
    const active = registration.active ?? registration.installing ?? registration.waiting;
    if (!active) throw Error("Native service worker unavailable");
    if (active.state !== "activated") await bounded((done, fail) => {
      const listener = () => { if (active.state === "activated") done(true); else if (active.state === "redundant") fail(Error("Service worker became redundant")); };
      active.addEventListener("statechange", listener); cleanup.push(() => active.removeEventListener("statechange", listener)); listener();
    }, "service worker activation");
    const channel = new MessageChannel(); cleanup.push(() => channel.port1.close());
    result.service = await bounded(done => { channel.port1.onmessage = event => done(event.data); active.postMessage("observe", [channel.port2]); }, "service worker");
  } catch (error) { failure = error; }
  const cleanupErrors = [];
  for (const close of cleanup.reverse()) { try { await close(); } catch (error) { cleanupErrors.push(error.message); } }
  if (failure || cleanupErrors.length) throw Error(JSON.stringify({ error: failure?.message, cleanupErrors }));
  return result;
}
async function nativeBackendInventory() {
  const descriptors = { Accelerometer: ["accelerometer"], Gyroscope: ["gyroscope"], Magnetometer: ["magnetometer"],
    AmbientLightSensor: ["ambient-light-sensor"], GravitySensor: ["accelerometer"], LinearAccelerationSensor: ["accelerometer"],
    AbsoluteOrientationSensor: ["accelerometer", "gyroscope", "magnetometer"], RelativeOrientationSensor: ["accelerometer", "gyroscope"] };
  const sensors = await Promise.all(Object.entries(descriptors).map(async ([name, permissions]) => {
    if (typeof globalThis[name] !== "function") return [name, { state: "unavailable", reason: "Native constructor absent" }];
    let grants;
    try { grants = await Promise.all(permissions.map(async permission => ({ name: permission, state: (await navigator.permissions.query({ name: permission })).state }))); }
    catch (error) { return [name, { state: "unavailable", reason: "Native permission query unavailable", error: error.name }]; }
    if (!grants.every(value => value.state === "granted")) return [name, { state: "unavailable", reason: "Native permission not granted; no access requested", permissions: grants }];
    let sensor, timer, reading, error, result;
    try {
      sensor = new globalThis[name]();
      result = await new Promise(resolve => {
        reading = () => resolve({ state: "reading", permissions: grants });
        error = event => resolve({ state: "unavailable", reason: "Native sensor reported an error", error: event.error?.name ?? "UnknownError", permissions: grants });
        sensor.addEventListener("reading", reading); sensor.addEventListener("error", error);
        timer = setTimeout(() => resolve({ state: "unavailable", reason: "No native reading within1500ms", permissions: grants }), 1500);
        sensor.start();
      });
    } catch (failure) { result = { state: "unavailable", reason: "Native sensor start unavailable", error: failure.name, permissions: grants }; }
    finally { clearTimeout(timer); if (sensor) { sensor.removeEventListener("reading", reading); sensor.removeEventListener("error", error); sensor.stop(); } }
    return [name, result];
  }));
  const devices = await navigator.mediaDevices.enumerateDevices();
  return { secure: isSecureContext, sensors: Object.fromEntries(sensors),
    media: { nativeApi: typeof navigator.mediaDevices.getUserMedia === "function", counts: Object.fromEntries(["audioinput", "videoinput", "audiooutput"].map(kind => [kind, devices.filter(device => device.kind === kind).length])), constraints: navigator.mediaDevices.getSupportedConstraints(), captureProven: false },
    optionalApis: Object.fromEntries(["bluetooth", "hid", "serial", "usb"].map(name => [name, name in navigator])), physicalPhoneProven: false };
}
test("owned native Android early contexts, touch gestures and read-only lifetime preserve actual browser state", {timeout:180000}, async()=>{
const major=process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR;assert.ok(["122","149"].includes(major));
const directory="runtime/mp-078-fingerprint/android-context-native";await mkdir(directory,{recursive:true});
const attempt=String(Date.now()),output=join(directory,`context-${major}-${attempt}-${process.pid}.json`);
const prefix="maskpilot-mobile-graph-",root=await mkdtemp(join(tmpdir(),prefix));
const id=`mobile-graph-${major}-${process.pid}`,sid=`${id}-session`,nonce=`${process.pid}-${attempt}`;
const evidence={validationType:"real product-path: lower Runtime Adapter owned-native context/input coverage; not Local API or formal Desktop",major,root,events:[],phases:[]};
const save=()=>writeFile(output,JSON.stringify(evidence,null,2)+"\n");
const model='Graph "Device" \\ model';
const snapshot=`({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,screen:[screen.width,screen.height],orientation:[screen.orientation.type,screen.orientation.angle],touch:navigator.maxTouchPoints,coarse:matchMedia('(pointer:coarse)').matches,fine:matchMedia('(pointer:fine)').matches,hover:matchMedia('(hover:hover)').matches,deviceWidth:matchMedia('(device-width:390px)').matches,deviceHeight:matchMedia('(device-height:844px)').matches,visual:{width:visualViewport.width,height:visualViewport.height,scale:visualViewport.scale}})`;
const requests=[];evidence.requests=requests;
const server=createServer((request,response)=>{
  requests.push({url:request.url,at:Date.now()});
  const kind=new URL(request.url,"http://local.test").pathname.slice(1);
  if (kind.endsWith("worker.js")) {
    response.writeHead(200,{"content-type":"text/javascript","cache-control":"no-store"});
    const observe="(async()=>({platform:navigator.platform,userAgent:navigator.userAgent,hints:await navigator.userAgentData.getHighEntropyValues(['model','architecture','bitness','platformVersion']),touch:'maxTouchPoints' in navigator?navigator.maxTouchPoints:null,window:typeof window,screen:typeof screen,visualViewport:typeof visualViewport}))()";
    const reply = port => `${observe}.then(value=>${port}.postMessage(value)).catch(error=>${port}.postMessage({error:error.message}))`;
    response.end(kind.startsWith("sw-")
      ? `self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));self.addEventListener('message',event=>event.waitUntil(${reply("event.ports[0]")}));`
      : new URL(request.url,"http://local.test").searchParams.get("type")==="shared"
        ? `self.onconnect=event=>{${reply("event.ports[0]")}};` : `${reply("self")};`);
    return;
  }
  response.writeHead(200,{"content-type":"text/html","accept-ch":"Sec-CH-UA-Model"});
  response.end(`<!doctype html>${kind==='no-meta'?'':'<meta name="viewport" content="width=device-width,initial-scale=1">'}<script>window.first=${snapshot};window.facts=[];window.inputs=[];addEventListener('message',e=>{if(e.data?.nonce===${JSON.stringify(nonce)})facts.push(e.data)});for(const type of ['touchstart','touchend','pointerdown','pointerup'])addEventListener(type,e=>inputs.push({type:e.type,trusted:e.isTrusted,pointerType:e.pointerType??null}),{passive:true});(async()=>{const value={nonce:${JSON.stringify(nonce)},kind:${JSON.stringify(kind)},first,early:window.earlyMobile??null,model:(await navigator.userAgentData.getHighEntropyValues(['model'])).model,extraHints:await navigator.userAgentData.getHighEntropyValues(['formFactors','formFactor','wow64'])};if(${JSON.stringify(kind)}==='main')facts.push(value);else (opener||parent).postMessage(value,'*')})().catch(e=>{window.probeError=e.name});</script><body>${kind==='main'?`<iframe src="/same"></iframe><iframe src="http://localhost:${server.address().port}/cross"></iframe>`:""}<button id="native-tap" style="position:absolute;top:60px;left:60px;width:120px;height:50px" onclick="window.nativeTaps=(window.nativeTaps||[]).concat(event.isTrusted)">Native tap</button><input id="native-text" style="position:absolute;top:130px;left:60px;width:160px;height:40px"></body>`);
});
const adapter=createChromiumProcessRuntimeAdapter({defaultExecutablePath:process.env.MASKPILOT_CHROMIUM_PATH,defaultUserDataRoot:join(root,"profiles")});
let browser,observer,rootSocket,session,failure,asyncFailure;const sessions=new Map(),tasks=new Set();
try{
  await new Promise(done=>server.listen(0,"127.0.0.1",done));
  const fingerprint=createFingerprint({id:`${id}-fp`,name:"Native graph experiment",schema:{display:{width:390,height:844,deviceScaleFactor:2.625},browser:{majorVersion:149,userAgent:"Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36",clientHintsPlatform:"Android",clientHintsMobile:true},hardware:{platform:"Linux armv8l"}}});
  const plan=createExecutionPlan({profileId:id,fingerprint,runtimeSettings:{id:`${id}-rs`,target:"chromium",headless:true}});
  const configuration=buildChromiumRuntimeConfiguration(plan);configuration.fingerprint.mobile={mode:"android",model,orientation:"portrait",maxTouchPoints:5};
  const config=join(root,"native.json");await writeFile(config,JSON.stringify(configuration),{flag:"wx"});
  evidence.phases.push("lower-launch-attempt");await save();
  session=await adapter.launch({sessionId:sid,adapterKind:"chromium",plan,runtimeConfigPath:config,startupUrl:"about:blank",launchArgs:["--enable-logging",`--log-file=${join(root,"native.log")}`],requestedAt:new Date()});
  await withChromiumConnection(session,"page",connection=>assertChromiumMobileReady(connection,{mobile:configuration.fingerprint.mobile,display:configuration.fingerprint.display}));
  evidence.productionReadinessHelperConfirmed=true;await save();
  evidence.initialBlankModel=await withChromiumConnection(session,"page",async connection=>{
    const contextId=await createChromiumReaderContext(connection);
    const result=await connection.send("Runtime.evaluate",{contextId,returnByValue:true,awaitPromise:true,timeout:1500,silent:true,expression:"(async()=>({secure:isSecureContext,api:typeof navigator.userAgentData,model:navigator.userAgentData?(await navigator.userAgentData.getHighEntropyValues(['model'])).model:null}))()"});
    return result.result?.value??{exception:!!result.exceptionDetails};
  });await save();

  const origin=session.cdpEndpoint,version=await(await fetch(`${origin}/json/version`)).json();
  // Capture only this real Node transport's close event; native replies are unchanged.
  const RealSocket=globalThis.WebSocket;
  globalThis.WebSocket=class extends RealSocket {constructor(...args){super(...args);rootSocket=this;}};
  try{browser=await connectChromiumWebSocket(version.webSocketDebuggerUrl);}finally{globalThis.WebSocket=RealSocket;}
  evidence.engine=await browser.send("Browser.getVersion");assert.equal(evidence.engine.product.match(/\/(\d+)\./u)[1],major);
  browser.on("Target.attachedToTarget",(params,parent)=>{
    const {sessionId,targetInfo,waitingForDebugger}=params;
    if(!["page","iframe"].includes(targetInfo?.type))return;
    const row={sessionId,parent:parent??null,targetId:targetInfo.targetId,type:targetInfo.type,url:targetInfo.url,waitingForDebugger,phase:"attached"};sessions.set(sessionId,row);evidence.events.push(row);
    const job=(async()=>{
      await browser.send("Inspector.enable",{},sessionId);
      await browser.send("Page.enable",{},sessionId);
      await browser.send("Page.addScriptToEvaluateOnNewDocument",{source:`window.earlyMobile=${snapshot};`},sessionId);
      await browser.send("Target.setAutoAttach",{autoAttach:true,waitForDebuggerOnStart:true,flatten:true,filter:[{type:"iframe"},{exclude:true}]},sessionId);
      row.phase="prepared-before-resume";await save();
      await browser.send("Runtime.runIfWaitingForDebugger",{},sessionId);row.phase="resumed";await save();
    })().catch(error=>{asyncFailure??=error;row.error=error.message;});
    tasks.add(job);void job.then(()=>tasks.delete(job));
  });
  await browser.send("Target.setAutoAttach",{autoAttach:true,waitForDebuggerOnStart:true,flatten:true,filter:[{type:"page"},{exclude:true}]});
  while(tasks.size)await Promise.all([...tasks]);if(asyncFailure)throw asyncFailure;
  const primary=[...sessions.values()].find(row=>row.type==="page"&&row.url==="about:blank");assert.ok(primary,"existing blank page attached and prepared");
  await browser.send("Page.enable",{},primary.sessionId);
  evidence.initialBlank=await browser.evaluate(snapshot,primary.sessionId);await save();
  await browser.send("Page.navigate",{url:`http://127.0.0.1:${server.address().port}/main`},primary.sessionId);
  const waitFacts=number=>browser.evaluate(`new Promise((resolve,reject)=>{const started=performance.now();const poll=()=>{if(window.facts?.length>=${number})resolve(facts);else if(performance.now()-started>6000)reject(Error('Controlled first-script facts missing'));else setTimeout(poll,20)};poll()})`,primary.sessionId);
  evidence.frameFacts=await waitFacts(3);await save();
  const popup=await browser.send("Runtime.evaluate",{expression:`Boolean(window.open('http://localhost:${server.address().port}/popup'))`,userGesture:true,returnByValue:true},primary.sessionId);
  assert.equal(popup.result?.value,true,"native controlled user-gesture popup opened");
  evidence.allFacts=await waitFacts(4);while(tasks.size)await Promise.all([...tasks]);if(asyncFailure)throw asyncFailure;await save();
  assert.deepEqual(evidence.allFacts.map(value=>value.kind).sort(),["cross","main","popup","same"]);
  for(const value of evidence.allFacts){assert.equal(value.model,model);assert.equal(value.first.touch,5);assert.equal(value.first.coarse,true);assert.equal(value.first.fine,false);assert.equal(value.first.hover,false);assert.equal(value.first.dpr,2.625);assert.equal(value.first.deviceWidth,true);assert.equal(value.first.deviceHeight,true);assert.deepEqual(value.first.screen,[390,844]);assert.deepEqual(value.first.orientation,["portrait-primary",0]);}
  for(const value of evidence.allFacts){
    assert.ok(value.early,"native pre-HTML observation exists in every context");
    for(const key of ["touch","coarse","fine","hover","dpr","deviceWidth","deviceHeight"])assert.deepEqual(value.early[key],value.first[key],`${value.kind} early ${key}`);
    assert.deepEqual(value.early.screen,[390,844]);assert.deepEqual(value.early.orientation,["portrait-primary",0]);
  }
  assert.ok(evidence.events.some(row=>row.type==="iframe"&&row.waitingForDebugger),"actual cross-site iframe was paused before first script");
  assert.ok(evidence.events.some(row=>row.type==="page"&&row.waitingForDebugger),"new popup was paused before first script");
  {
    const scoped={send:(method,params)=>browser.send(method,params,primary.sessionId),evaluate:expression=>browser.evaluate(expression,primary.sessionId),on:(method,listener)=>browser.on(method,(params,sessionId)=>{if(sessionId===primary.sessionId)listener(params);})};
    await navigateChromiumFixture(scoped,`http://127.0.0.1:${server.address().port}/no-meta`);
    evidence.noMetaFirst=await browser.evaluate("first",primary.sessionId);await save();
    assert.equal(evidence.noMetaFirst.width,980);assert.equal(evidence.noMetaFirst.touch,5);
  }
  evidence.beforeNativeInput=await browser.evaluate("({visibility:document.visibilityState,focus:document.hasFocus()})",primary.sessionId);
  await browser.send("Page.bringToFront",{},primary.sessionId);
  await browser.evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))",primary.sessionId);
  evidence.afterNativeInputFocus=await browser.evaluate("({visibility:document.visibilityState,focus:document.hasFocus()})",primary.sessionId);await save();
  const touchTarget=async selector=>{
    const point=await browser.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`,primary.sessionId);
    evidence.inputPhase={selector,point,phase:"touchStart-attempt"};await save();
    await browser.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{...point,id:0,radiusX:1,radiusY:1,force:1}]},primary.sessionId);
    evidence.inputPhase.phase="touchStart-acknowledged";await save();
    await browser.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]},primary.sessionId);
    evidence.inputPhase.phase="touchEnd-acknowledged";await save();
    return point;
  };
  evidence.nativeTapPoint=await touchTarget("#native-tap");
  evidence.nativeTaps=await browser.evaluate("new Promise((resolve,reject)=>{const start=performance.now();const poll=()=>{if(window.nativeTaps?.length)resolve(nativeTaps);else if(performance.now()-start>3000)reject(Error('Native touch click absent'));else setTimeout(poll,20)};poll()})",primary.sessionId);assert.deepEqual(evidence.nativeTaps,[true]);await save();
  evidence.nativeTextPoint=await touchTarget("#native-text");
  assert.equal(await browser.evaluate("document.activeElement===document.querySelector('#native-text')",primary.sessionId),true);
  await browser.send("Input.insertText",{text:"Native Android text"},primary.sessionId);
  evidence.nativeText=await browser.evaluate("document.querySelector('#native-text').value",primary.sessionId);assert.equal(evidence.nativeText,"Native Android text");
  await browser.evaluate("window.inputs=[]",primary.sessionId);await save();
  await browser.send("Page.bringToFront",{},primary.sessionId);
  await browser.evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))",primary.sessionId);
  assert.equal(await browser.evaluate("document.elementFromPoint(20,400)?.tagName",primary.sessionId),"HTML","root input point is outside child frames");
  await browser.send("Input.emulateTouchFromMouseEvent",{type:"mousePressed",x:20,y:400,button:"left",clickCount:1},primary.sessionId);
  await browser.evaluate("new Promise(resolve=>requestAnimationFrame(resolve))",primary.sessionId);
  await browser.send("Input.emulateTouchFromMouseEvent",{type:"mouseReleased",x:20,y:400,button:"left",clickCount:1},primary.sessionId);
  evidence.input=await browser.evaluate("new Promise((resolve,reject)=>{const start=performance.now();const poll=()=>{if(inputs.some(e=>e.type==='touchend'))resolve(inputs);else if(performance.now()-start>3000)reject(Error('Native converted touchend absent'));else setTimeout(poll,20)};poll()})",primary.sessionId);await save();
  assert.ok(evidence.input.some(e=>e.type==="touchstart"&&e.trusted));assert.ok(evidence.input.some(e=>e.type==="pointerdown"&&e.trusted&&e.pointerType==="touch"));
  const pages=await(await fetch(`${origin}/json/list`)).json();const target=pages.find(page=>page.id===primary.targetId);assert.ok(target?.webSocketDebuggerUrl);
  observer=await connectChromiumWebSocket(target.webSocketDebuggerUrl);
  evidence.beforeControlLoss=await observer.evaluate(snapshot);await save();
  let closeTimer;
  const closed=new Promise(resolve=>rootSocket.addEventListener("close",event=>resolve({code:event.code,wasClean:event.wasClean}),{once:true}));
  browser.close();
  try{evidence.controlConnectionClosed=await Promise.race([closed,new Promise((_,reject)=>{closeTimer=setTimeout(()=>reject(Error("Actual control socket close unconfirmed")),4000)})]);}finally{clearTimeout(closeTimer);}
  await observer.evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
  evidence.afterControlLoss=await observer.evaluate(snapshot);
  evidence.parserAfterControlLoss=await observer.send("Browser.getMaskPilotMobileState");
  evidence.sameTouchAfterControlLoss=evidence.afterControlLoss.touch===evidence.beforeControlLoss.touch;
  evidence.lifetimeObservationOnly=true;await save();
  {
    assert.equal(evidence.sameTouchAfterControlLoss,true);
    assert.equal(evidence.afterControlLoss.coarse,true);assert.equal(evidence.afterControlLoss.fine,false);assert.equal(evidence.afterControlLoss.hover,false);
    assert.equal(evidence.afterControlLoss.width,980);
    evidence.nativeDefaultsWithoutEmulationMutations=true;
  }
  {
    await navigateChromiumFixture(observer,`http://127.0.0.1:${server.address().port}/gesture`);
    await observer.send("Page.bringToFront");
    evidence.phases.push("native-workers-attempt");await save();
    evidence.workerContexts=await observer.evaluate(`(${mobileWorkerContexts.toString()})()`);await save();
    assert.deepEqual(Object.keys(evidence.workerContexts).sort(),["dedicated","service","shared"]);
    for(const facts of Object.values(evidence.workerContexts)) {
      assert.equal(facts.hints.model,model);assert.equal(facts.hints.mobile,true);assert.equal(facts.hints.platform,"Android");
      assert.equal(facts.platform,"Linux armv8l");assert.match(facts.userAgent,/Android.*Chrome\/149\.0\.0\.0 Mobile/u);
      assert.equal(facts.window,"undefined");assert.equal(facts.screen,"undefined");assert.equal(facts.visualViewport,"undefined");
      assert.equal(facts.touch,null,"Absent worker touch API is not manufactured from intent");
    }
    evidence.phases.push("native-backend-inventory-attempt");await save();
    evidence.backendInventory=await observer.evaluate(`(${nativeBackendInventory.toString()})()`);await save();
    assert.equal(evidence.backendInventory.secure,true);assert.equal(Object.keys(evidence.backendInventory.sensors).length,8);
    for(const value of Object.values(evidence.backendInventory.sensors)) {
      assert.ok(["reading","unavailable"].includes(value.state));
      if(value.state==="unavailable")assert.ok(typeof value.reason==="string"&&value.reason.length>0);
    }
    assert.equal(evidence.backendInventory.media.nativeApi,true);assert.equal(evidence.backendInventory.media.captureProven,false);
    for(const count of Object.values(evidence.backendInventory.media.counts))assert.ok(Number.isInteger(count)&&count>=0);
    await observer.evaluate("document.body.style.minHeight='5000px'; new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
    const viewport="({x:scrollX,y:scrollY,width:visualViewport.width,height:visualViewport.height,scale:visualViewport.scale,pageTop:visualViewport.pageTop,pageLeft:visualViewport.pageLeft,touch:navigator.maxTouchPoints,scrollHeight:document.scrollingElement.scrollHeight,clientHeight:document.scrollingElement.clientHeight,hit:document.elementFromPoint(190,400)?.tagName,events:window.inputs})";
    evidence.gestureBefore=await observer.evaluate(viewport);evidence.phases.push("native-scroll-attempt");await save();
    const contacts=points=>points.map((point,id)=>({...point,id,radiusX:1,radiusY:1,force:1}));
    const touch=async(type,points)=>{await observer.send("Input.dispatchTouchEvent",{type,touchPoints:contacts(points)});await observer.evaluate("new Promise(resolve=>requestAnimationFrame(resolve))");};
    await touch("touchStart",[{x:190,y:600}]);
    for(let step=1;step<=12;step++)await touch("touchMove",[{x:190,y:600-step*30}]);
    await touch("touchEnd",[]);
    await observer.evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
    evidence.gestureScrolled=await observer.evaluate(viewport);await save();
    assert.ok(evidence.gestureScrolled.pageTop>evidence.gestureBefore.pageTop+100,"native touch scroll must move the viewport");
    evidence.phases.push("native-pinch-attempt");await save();
    await touch("touchStart",[{x:140,y:300},{x:240,y:300}]);
    for(let step=1;step<=10;step++)await touch("touchMove",[{x:140-step*5,y:300},{x:240+step*5,y:300}]);
    await touch("touchEnd",[]);
    await observer.evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
    evidence.gesturePinched=await observer.evaluate(viewport);await save();
    assert.ok(evidence.gesturePinched.scale>evidence.gestureScrolled.scale*1.2,"native touch pinch must increase visual scale");
    evidence.gestureSettled=await observer.evaluate(`new Promise((resolve,reject)=>{let last,stable=0,frames=0;const samples=[];const poll=()=>{const value={x:scrollX,y:scrollY,scale:visualViewport.scale,pageTop:visualViewport.pageTop,pageLeft:visualViewport.pageLeft};samples.push(value);stable=JSON.stringify(value)===JSON.stringify(last)?stable+1:0;last=value;if(stable>=12)resolve({value,samples});else if(++frames>=240)reject(Error('Native viewport did not settle'));else requestAnimationFrame(poll)};requestAnimationFrame(poll)})`);await save();
    let readerSocket;globalThis.WebSocket=class extends RealSocket {constructor(...args){super(...args);readerSocket=this;}};
    let reader;try{reader=await connectChromiumWebSocket(target.webSocketDebuggerUrl);}finally{globalThis.WebSocket=RealSocket;}
    let readerCloseTimer;
    const readerClosed=new Promise(resolve=>readerSocket.addEventListener("close",event=>resolve({code:event.code,wasClean:event.wasClean}),{once:true}));
    try { evidence.gestureReadOnlyBefore=await reader.evaluate(viewport); } finally { reader.close(); }
    try{evidence.gestureReaderClosed=await Promise.race([readerClosed,new Promise((_,reject)=>{readerCloseTimer=setTimeout(()=>reject(Error('Actual read-only socket close unconfirmed')),4000)})]);}finally{clearTimeout(readerCloseTimer);}
    await observer.evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
    evidence.gestureAfterReadOnlyClose=await observer.evaluate(viewport);await save();
    assert.deepEqual(evidence.gestureAfterReadOnlyClose,evidence.gestureReadOnlyBefore,"read-only disconnect must preserve settled viewport/scroll");
  }
  evidence.phases.push("bounded-graph-assertions-passed");await save();
}catch(error){failure=error;evidence.error={name:error.name,message:error.message};
  if(browser){
    try{evidence.targetsOnFailure=await browser.send("Target.getTargets");}catch(e){evidence.targetsReadError=e.message;}
    evidence.sessionFactsOnFailure=[];
    for(const row of sessions.values()){
      try{const actual=await browser.evaluate("({url:location.href,ready:document.readyState,first:window.first??null,probeError:window.probeError??null,facts:window.facts??null,opener:!!opener,inputs:window.inputs??null,nativeTaps:window.nativeTaps??null,active:document.activeElement?.id,text:document.querySelector('#native-text')?.value})",row.sessionId);evidence.sessionFactsOnFailure.push({targetId:row.targetId,type:row.type,actual});}
      catch(e){evidence.sessionFactsOnFailure.push({targetId:row.targetId,type:row.type,error:e.message});}
    }
  }
  await save();throw error;}
finally{await cleanupNativeFixture({root,prefix,failure,operations:[
  save,async()=>{const known=await adapter.status(sid);if(known){const stopped=await adapter.shutdown(sid);assert.equal(stopped.id,sid);assert.equal(stopped.profileId,id);assert.equal(stopped.status,"stopped");}},()=>browser?.close(),()=>observer?.close(),()=>assertNativeFixtureRootAbsent(root),
  ()=>new Promise((done,reject)=>{server.closeAllConnections();server.close(error=>error&&error.code!=="ERR_SERVER_NOT_RUNNING"?reject(error):done());})
]});}
console.log(JSON.stringify({major,validationType:"real product-path: lower Runtime Adapter owned native",firstScriptContexts:4,workerContexts:3,nativeTouch:true,nativeScrollAndPinch:true,settledViewportPreservedAfterReadOnlyClose:true,controlLossObserved:true,sameTouchAfterControlLoss:evidence.sameTouchAfterControlLoss,formalDesktopProven:false,physicalPhoneProven:false}));
});
