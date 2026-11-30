import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
const buffer = Buffer.allocUnsafe(1024 * 1024);
function digestFile(file, expected) {
    const hash = createHash("sha256"), handle = fs.openSync(file, "r");
    try {
        let count;
        while ((count = fs.readSync(handle, buffer, 0, buffer.length, null)) > 0)
            hash.update(buffer.subarray(0, count));
    }
    finally {
        fs.closeSync(handle);
    }
    const after = fs.lstatSync(file);
    if (after.size !== expected.size || after.ino !== expected.ino || after.mtimeMs !== expected.mtimeMs)
        throw new Error("Artifact changed while hashing.");
    return hash.digest("hex");
}
if (!isMainThread) {
    parentPort.postMessage(workerData.map(item => ({ index: item.index, sha256: digestFile(item.absolute, item) })));
}
/** Same-volume moves retain object identity; cross-volume copies require every file's content hash. */
export async function inventoryTree(root, { contents = false, concurrency = 4 } = {}) {
    const files = [], directories = [];
    function visit(absolute, relative) {
        const state = fs.lstatSync(absolute);
        if (state.isSymbolicLink())
            throw new Error("Artifact migration refuses linked entries.");
        if (state.isDirectory()) {
            directories.push(relative);
            for (const entry of fs.readdirSync(absolute).sort())
                visit(path.join(absolute, entry), relative === "." ? entry : path.join(relative, entry));
        }
        else if (state.isFile())
            files.push({ absolute, relative, index: files.length, size: state.size, ino: state.ino, mtimeMs: state.mtimeMs });
        else
            throw new Error("Artifact migration requires ordinary files and directories.");
    }
    visit(root, ".");
    const hashes = new Array(files.length);
    if (contents && files.length) {
        const batches = Array.from({ length: Math.min(concurrency, files.length) }, () => []);
        for (const item of files)
            batches[item.index % batches.length].push(item);
        const workers = [];
        try {
            await Promise.all(batches.map(batch => new Promise((resolve, reject) => {
                const environment = { ...process.env };
                delete environment.NODE_TEST_CONTEXT;
                const worker = new Worker(new URL(import.meta.url), { workerData: batch, execArgv: [], env: environment });
                workers.push(worker);
                let received = false;
                worker.once("message", rows => { for (const row of rows)
                    hashes[row.index] = row.sha256; received = true; });
                worker.once("error", reject);
                worker.once("exit", code => code === 0 && received ? resolve() : reject(new Error("Artifact hash worker failed.")));
            })));
        }
        catch (error) {
            await Promise.all(workers.map(worker => worker.terminate()));
            throw error;
        }
    }
    const digest = createHash("sha256");
    let bytes = 0;
    for (const directory of directories)
        digest.update(JSON.stringify(["directory", directory]) + "\n");
    for (const item of files) {
        bytes += item.size;
        digest.update(JSON.stringify(contents ? [item.relative, item.size, hashes[item.index]] : [item.relative, item.size, item.ino, item.mtimeMs]) + "\n");
    }
    return { files: files.length, directories: directories.length, bytes, verification: contents ? "full-file-sha256" : "same-volume-file-identities-and-metadata", sha256: digest.digest("hex") };
}
