import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("file-store mutations serialize writers and preserve complete files on errors", () => {
  const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { spawn } from "node:child_process";
    import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
    import { tmpdir } from "node:os";
    import { join } from "node:path";
    import { createFileStorePersistenceRepository } from "./src/persistence/index.ts";

    const root = await mkdtemp(join(tmpdir(), "maskpilot-file-concurrency-"));
    const filePath = join(root, "profiles.json");
    const repositories = Array.from({ length: 3 }, () => createFileStorePersistenceRepository("profiles", root));
    const now = new Date();
    const record = (id) => ({ dataset: "profiles", id, version: 1, data: { id }, createdAt: now, updatedAt: now });
    try {
      await Promise.all(Array.from({ length: 30 }, (_, index) => repositories[index % 3].put(record("initial-" + index))));
      assert.equal((await repositories[0].list()).records.length, 30);

      const children = Array.from({ length: 3 }, (_, index) => {
        const script = 'import { createFileStorePersistenceRepository } from "./src/persistence/index.ts";'
          + 'const repository = createFileStorePersistenceRepository("profiles", ' + JSON.stringify(root) + ');'
          + 'const now = new Date();'
          + 'await Promise.all(Array.from({length:10},(_,i)=>repository.put({dataset:"profiles",id:"child-' + index + '-"+i,version:1,data:{i},createdAt:now,updatedAt:now})));';
        const child = spawn(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], { stdio: "pipe", windowsHide: true });
        return new Promise((complete, reject) => {
          let stderr = "";
          child.stderr.on("data", (chunk) => { stderr += chunk; });
          child.on("error", reject);
          child.on("exit", (code) => code === 0 ? complete() : reject(new Error(stderr)));
        });
      });
      const childResults = await Promise.allSettled(children);
      for (const result of childResults) assert.equal(result.status, "fulfilled", result.reason?.message);
      assert.equal((await repositories[0].list()).records.length, 60);

      await Promise.all(Array.from({ length: 10 }, (_, index) => repositories[index % 3].delete("initial-" + index)));
      assert.equal((await repositories[0].list()).records.length, 50);
      const writes = Array.from({ length: 20 }, (_, index) => repositories[index % 3].put(record("observed-" + index)));
      for (let index = 0; index < 30; index += 1) JSON.parse(await readFile(filePath, "utf8"));
      await Promise.all(writes);
      assert.equal((await repositories[0].list()).records.length, 70);

      await assert.rejects(repositories[0].put({ ...record("wrong"), dataset: "proxies" }), /cannot store/);
      await writeFile(filePath, "corrupt-json");
      await assert.rejects(repositories[0].put(record("rejected")), SyntaxError);
      assert.equal(await readFile(filePath, "utf8"), "corrupt-json");
      assert.deepEqual(await readdir(root), ["profiles.json"]);
      await writeFile(filePath, "[]");
      await repositories[0].put(record("recovered"));
      assert.equal((await repositories[0].list()).records.length, 1);
      await mkdir(filePath + ".lock");
      await assert.rejects(repositories[0].put(record("locked")), /Timed out waiting for the persistence write lock/);
      assert.equal((await repositories[0].list()).records.length, 1);
      assert.ok((await readdir(root)).includes("profiles.json.lock"));
      await rm(filePath + ".lock", { recursive: true });
      console.log("concurrency, cross-process writers, readers, corruption, and recovery passed");
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  `], { encoding: "utf8", timeout: 30000 });

  assert.match(output, /corruption, and recovery passed/);
});
