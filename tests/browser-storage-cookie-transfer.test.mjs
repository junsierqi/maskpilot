import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";

test("Cookie owner transfer preserves scope, flags, expiry and rejects unsupported loss before writes", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {parseCookieTransfer as parse,convertCookieTransfer as convert,parseCookiePayload,BrowserStorageError,BrowserStorageUnavailableError,createInMemoryBrowserStorageRepository,createBrowserStorageService,createBrowserStorageReference,createCookieSnapshot} from './src/browser-storage/index.ts';
    import {createLocalAutomationService} from './src/automation-api/index.ts';
    const now=new Date('2026-11-07T00:00:00Z');
    const header=text=>parse({format:'set-cookie',text,origin:'https://shop.example.test/account/login'},now);
    const jar='# Netscape HTTP Cookie File\\n#HttpOnly_.example.test\\tTRUE\\t/\\tTRUE\\t1893456000\\tsession\\tvalue=with=equals\\nshop.example.test\\tFALSE\\t/account\\tFALSE\\t0\\tempty\\t\\n';
    const cookies=parse({format:'netscape',text:jar});
    assert.equal(cookies[0].domain,'.example.test');assert.equal(cookies[0].httpOnly,true);assert.equal(cookies[0].secure,true);assert.equal(cookies[0].expires,1893456000);
    assert.equal(cookies[1].url,'http://shop.example.test/');assert.equal(cookies[1].domain,undefined);assert.equal(cookies[1].expires,undefined);assert.equal(cookies[1].value,'');
    const output=convert({cookies,format:'netscape'});assert.deepEqual(parse({format:output.format,text:output.text}),cookies);
    const parsed=header('Set-Cookie: secret=abc; HttpOnly; Secure; SameSite=None; Max-Age=60; Expires=Tue, 01 Jan 2030 00:00:00 GMT');
    assert.equal(parsed[0].url,'https://shop.example.test/');assert.equal(parsed[0].domain,undefined);assert.equal(parsed[0].path,'/account');assert.equal(parsed[0].expires,now.getTime()/1000+60);assert.equal(parsed[0].sameSite,'None');
    const roundtrip=convert({cookies:parsed,format:'set-cookie',origin:'https://shop.example.test/'});
    assert.deepEqual(parse({format:roundtrip.format,text:roundtrip.text,origin:'https://shop.example.test/'}),parsed);
    assert.equal(header('deleted=x; Max-Age=0')[0].expires,0);assert.equal(header('deleted=x; Max-Age=-1')[0].expires,0);
    assert.equal(header('domain=x; Domain=example.test; Path=/')[0].domain,'.example.test');
    assert.equal(header('quoted="abc"; Path=/')[0].value,'abc');assert.equal(header('session=x; Path=/')[0].expires,undefined);
    assert.equal(parse({format:'netscape',text:'.example.test\\tTRUE\\t/\\tFALSE\\t0\\tunicode\\t'+String.fromCodePoint(0x4e2d)})[0].value,String.fromCodePoint(0x4e2d));
    assert.equal(convert({cookies:[],format:'set-cookie'}).text,'');assert.deepEqual(parse({format:'netscape',text:'# comment\\n'}),[]);
    for(const text of ['x=a, next=b','x=a; Partitioned','x=a; Priority=High','x=a; Secure=true','x=a; Path=/; Path=/other','x=a; Max-Age=no','x=a; SameSite=Maybe','x=a; SameSite=None','x=a; Domain=foreign.test; Path=/','x=a; Expires=Sat, 30 Feb 2030 00:00:00 GMT'])assert.throws(()=>header(text),BrowserStorageError,text);
    for(const input of [{format:'set-cookie',text:'x=a; Path=/'},{format:'set-cookie',text:'x=a; Path=/',origin:'https://user:pass@example.test/'},{format:'netscape',text:'.example.test\\tFALSE\\t/\\tFALSE\\t0\\tx\\ty'},{format:'netscape',text:'example.test\\tMAYBE\\t/\\tFALSE\\t0\\tx\\ty'},{format:'json',text:'{}'},{format:'json',text:'[{"name":"x","value":"y","domain":"example.test","partitionKey":{}}]'},{format:'unknown',text:''},{format:'json',text:' '.repeat(4194305)},{format:'json',text:JSON.stringify(Array.from({length:501},()=>({name:'x',value:'y',domain:'example.test'})))}])assert.throws(()=>parse(input),BrowserStorageError);
    for(const input of [{cookies:parsed,format:'netscape'},{cookies:header('x=y; Max-Age=0'),format:'netscape'},{cookies:parsed,format:'set-cookie',origin:'https://foreign.test'},{cookies:[{name:'x',value:'y',url:'https://example.test/',expires:1.5}],format:'netscape'}])assert.throws(()=>convert(input),BrowserStorageError);
    assert.throws(()=>parseCookiePayload({cookies:[],transfer:{format:'json',text:'[]'}}),BrowserStorageError);
    assert.throws(()=>parseCookiePayload({cookies:[{name:'x',value:'y',domain:'example.test',unknown:true}]}),BrowserStorageError);
    const noDot=convert({cookies:[{name:'x',value:'y',domain:'example.test'}],format:'netscape'});assert.match(noDot.text,/example.test\\tFALSE/);
    const pathCookie={name:'pathControl',value:'fixture',url:'https://shop.example.test/',path:'/account'+String.fromCharCode(160)};
    const pathJar=convert({cookies:[pathCookie],format:'netscape'});
    assert.equal(parse({format:'netscape',text:pathJar.text})[0].path,pathCookie.path);
    assert.equal(createCookieSnapshot({id:'path',profileId:'p',browserStorageId:'s',name:'Path',cookies:[pathCookie]}).cookies[0].path,pathCookie.path);
    assert.throws(()=>convert({cookies:[pathCookie],format:'set-cookie',origin:pathCookie.url}),/trailing path whitespace/);
    assert.throws(()=>parseCookiePayload({cookies:[{...pathCookie,path:'/account '}]}),BrowserStorageError);
    const repository=createInMemoryBrowserStorageRepository(),reference=createBrowserStorageReference({id:'storage',profileId:'profile'});await repository.saveReference(reference);
    const faulty=createBrowserStorageService({repository:{...repository,saveCookieSnapshot:async()=>{throw Error('private-store-location');},listCookieSnapshots:async()=>{throw Error('private-store-location');},deleteCookieSnapshot:async()=>{throw Error('private-store-location');}}});
    const unavailable=error=>error instanceof BrowserStorageUnavailableError&&!error.message.includes('private-store-location');
    await assert.rejects(faulty.saveSnapshot(createCookieSnapshot({id:'snapshot',profileId:'profile',browserStorageId:'storage',name:'Safe',cookies:[]})),unavailable);
    await assert.rejects(faulty.listSnapshots('profile'),unavailable);
    await assert.rejects(faulty.deleteSnapshot({reference,snapshotId:'snapshot'}),unavailable);
    let conversions=0;
    const port={async read(){},async importCookies(){},async exportCookies(){},async clear(){},async convertTransfer(){conversions++;return {format:'json',text:'[]',cookies:[]};}};
    const service=createLocalAutomationService({browserStoragePort:port,tokenScopes:{reader:['management:read'],writer:['management:write']}});
    const route=token=>({method:'POST',path:'/v1/browser-storage/storage/cookie-transfer',headers:{'x-maskpilot-token':token},body:{cookies:[],format:'json'}});
    assert.equal((await service.handle(route('writer'))).status,403);assert.equal(conversions,0);
    assert.equal((await service.handle(route('reader'))).status,200);assert.equal(conversions,1);
    const unsupported=createLocalAutomationService({browserStoragePort:{...port,convertTransfer:undefined},tokenScopes:{reader:['management:read']}});
    assert.equal((await unsupported.handle(route('reader'))).status,503);assert.equal(conversions,1);
  `], { stdio: "pipe", windowsHide: true, timeout: 20000 });
});

test("actual Cookie transfer API is scoped, read-only for conversion and durable for validated archive Save", { timeout: 60000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-cookie-transfer-"));
  let api;
  const path = "/v1/browser-storage/browser-storage-1";
  const transfer = { format: "set-cookie", origin: "https://shop.example.test/account/login", text: "Set-Cookie: session=stored; Path=/; HttpOnly; Secure; SameSite=Strict\n" };
  try {
    api = await startLocalApi(root);
    const file = join(root, "persistence", "browserStorage.json");
    const pathCookie = { name: "pathControl", value: "fixture", url: "https://shop.example.test/", path: "/account\u00a0" };
    const pathSaved = await api.request(path + "/snapshots", { method: "POST", body: { snapshot: { id: "path-exact", name: "Exact path", cookies: [pathCookie] } } });
    assert.equal(pathSaved.status, 200); assert.equal(pathSaved.body.snapshot.cookies[0].path, pathCookie.path);
    const pathBytes = await readFile(file);
    assert.equal((await api.request(path + "/cookie-transfer", { method: "POST", body: { cookies: [pathCookie], format: "set-cookie", origin: pathCookie.url } })).status, 400);
    assert.deepEqual(await readFile(file), pathBytes);
    const before = await readFile(file);
    const convert = body => api.request(path + "/cookie-transfer", { method: "POST", body });
    const converted = await convert({ transfer, format: "json" });
    assert.equal(converted.status, 200, JSON.stringify(converted.body));
    assert.equal(converted.body.transfer.cookies[0].httpOnly, true);
    assert.equal(converted.body.transfer.cookies[0].sameSite, "Strict");
    assert.equal(converted.body.transfer.cookies[0].url, "https://shop.example.test/");
    assert.deepEqual(await readFile(file), before, "conversion must not persist archive data");
    assert.equal((await api.request(path + "/cookie-transfer", { method: "POST", token: "invalid", body: { cookies: [], format: "json" } })).status, 401);
    assert.equal((await convert({ transfer, format: "netscape" })).status, 400);
    const saved = await api.request(path + "/snapshots", { method: "POST", body: { snapshot: { id: "formatted", name: "Formatted", transfer } } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const stored = await readFile(file);
    for (const text of ["bad header", "x=y; Partitioned", "x=y, next=z"]) {
      const result = await api.request(path + "/snapshots", { method: "POST", body: { snapshot: { id: "formatted", name: "Must not change", transfer: { ...transfer, text } } } });
      assert.equal(result.status, 400); assert.deepEqual(await readFile(file), stored);
    }
    const stopped = await api.request(path + "/import-cookies", { method: "POST", body: { transfer } });
    assert.equal(stopped.status, 503);
    assert.deepEqual(await readFile(file), stored);
    await writeFile(file, "{controlled-transfer-store-fault");
    try {
      for (const [endpoint, body] of [["/cookie-transfer", { transfer, format: "json" }], ["/snapshots", { snapshot: { id: "formatted", name: "No change", transfer } }]]) {
        const unavailable = await api.request(path + endpoint, { method: "POST", body });
        assert.equal(unavailable.status, 503); assert.equal(JSON.stringify(unavailable.body).includes("controlled-transfer-store-fault"), false);
        assert.equal(await readFile(file, "utf8"), "{controlled-transfer-store-fault");
      }
      assert.equal((await api.request("/v1/browser-storage")).status, 503);
    } finally { await writeFile(file, stored); }
    await api.stop(); api = await startLocalApi(root);
    const reloaded = (await api.request(path)).body.browserStorage.snapshots.find(row => row.id === "formatted");
    assert.deepEqual(reloaded, saved.body.snapshot);
    assert.equal((await api.request(path)).body.browserStorage.snapshots.find(row => row.id === "path-exact").cookies[0].path, pathCookie.path);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "authenticated Local API Cookie transfer", conversionNoWrites: true, invalidSaveNoWrites: true, stoppedNativeImport: 503, archiveRestart: true, nativeCookieEffectsProven: false }));
  } finally { await api?.stop(); await rm(root, { recursive: true, force: true }); }
});
