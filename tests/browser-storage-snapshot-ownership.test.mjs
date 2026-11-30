import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("snapshot policy preserves ownership creation metadata and reference-scoped reads", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createInMemoryBrowserStorageRepository,createBrowserStorageService,createBrowserStorageReference,createCookieSnapshot,mergeCookieSnapshot} from "./src/browser-storage/index.ts";
    const repository=createInMemoryBrowserStorageRepository(),service=createBrowserStorageService({repository});
    const first=new Date("2026-01-01T00:00:00Z"),later=new Date("2026-01-02T00:00:00Z");
    const references=[createBrowserStorageReference({id:"a",profileId:"owner"}),createBrowserStorageReference({id:"b",profileId:"owner"}),createBrowserStorageReference({id:"c",profileId:"other"})];
    for(const reference of references)await service.saveReference(reference);
    const snapshot=(reference,id,now=first)=>createCookieSnapshot({id,browserStorageId:reference.id,profileId:reference.profileId,name:id,cookies:[{name:"session",value:"private-cookie",domain:"example.test"}],now});
    const original=await service.saveSnapshot(snapshot(references[0],"shared"));
    const conflict=error=>error.name==="BrowserStorageError"&&!error.message.includes("private-cookie");
    for(const reference of references.slice(1)) {
      await assert.rejects(service.saveSnapshot(snapshot(reference,"shared")),conflict);
      await assert.rejects(service.deleteSnapshot({snapshotId:"shared",reference}),conflict);
    }
    await assert.rejects(service.saveSnapshot({...original,profileId:"other"}),conflict);
    const changed=await service.saveSnapshot({...snapshot(references[0],"shared",later),name:"Edited"});
    assert.equal(changed.createdAt.toISOString(),first.toISOString());assert.equal(changed.updatedAt.toISOString(),later.toISOString());
    await service.saveSnapshot(snapshot(references[1],"second"));
    assert.deepEqual((await service.listSnapshots("owner",{browserStorageId:"a",includeSecrets:true})).map(value=>value.id),["shared"]);
    assert.deepEqual((await service.listSnapshots("owner",{browserStorageId:"b",includeSecrets:true})).map(value=>value.id),["second"]);
    assert.throws(()=>mergeCookieSnapshot(original,{...original,id:"changed-id"}),conflict);
    await service.deleteSnapshot({snapshotId:"shared",reference:references[0]});
    await service.deleteSnapshot({snapshotId:"shared",reference:references[0]});
    await service.saveSnapshot(snapshot(references[2],"shared",later));
    await assert.rejects(service.saveSnapshot(original),conflict);
    assert.equal((await service.listSnapshots("other",{includeSecrets:true}))[0].profileId,"other");
  `], { stdio: "pipe" });
});
