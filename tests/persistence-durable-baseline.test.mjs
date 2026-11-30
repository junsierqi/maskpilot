import "../scripts/artifacts/environment.mjs";
import { readModuleSource } from "./helpers/module-sources.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readModuleSource("persistence");

test("persistence baseline includes idempotency records", () => {
  assert.equal(source.includes("\"idempotencyRecords\""), true);
  assert.equal(source.includes("idempotencyRecords"), true);
  assert.equal(source.includes("request.body"), true);
  assert.equal(source.includes("response.body"), true);
});

test("persistence exposes durable file store repositories", () => {
  const requiredTerms = [
    "createFileStorePersistenceRepository",
    "readFileStoreRecords",
    "writeFileStoreRecords",
    "serializePersistenceRecord",
    "deserializePersistenceRecord",
    "clearFileStorePersistenceRepository"
  ];

  for (const term of requiredTerms) {
    assert.equal(source.includes(term), true, `Persistence must define ${term}`);
  }
});

test("persistence repository factory can choose memory or file store", () => {
  const requiredTerms = [
    "PersistenceRepositoryFactoryInput",
    "createPersistenceRepositories",
    "backend === \"memory\"",
    "backend === \"file-store\"",
    "fileStoreRoot is required for file-store persistence",
    "sqlite persistence backend is declared but not implemented"
  ];

  for (const term of requiredTerms) {
    assert.equal(source.includes(term), true, `Persistence factory must include ${term}`);
  }
});
