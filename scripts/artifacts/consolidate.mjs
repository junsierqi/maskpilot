import "./environment.mjs";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { repositoryRoot, resolveEngineeringOutput } from "./paths.mjs";
import { inventoryTree } from "./tree-inventory.mjs";
function inside(root, file) { const r = path.relative(root, file); return r !== "" && !path.isAbsolute(r) && r !== ".." && !r.startsWith(".." + path.sep); }
export function validateRelocation(entry, repository = repositoryRoot) {
    if (!entry || typeof entry.source !== "string" || typeof entry.destination !== "string")
        throw new Error("Explicit migration source and destination required.");
    for (let cursor = path.resolve(entry.source);; cursor = path.dirname(cursor)) {
        if (fs.lstatSync(cursor).isSymbolicLink())
            throw new Error("Linked migration root or ancestor refused.");
        if (path.dirname(cursor) === cursor)
            break;
    }
    let source = fs.realpathSync(entry.source);
    const target = resolveEngineeringOutput(entry.destination, { repository });
    if (inside(source, target) || inside(target, source) || source === target)
        throw new Error("Migration roots overlap.");
    const relative = path.relative(repository, source), name = path.basename(source);
    const ordinary = fs.lstatSync(source);
    if (ordinary.isSymbolicLink())
        throw new Error("Linked migration root refused.");
    let allowed = false;
    if (entry.kind === "project-history")
        allowed = path.dirname(source) === path.join(repository, "runtime") && !["desktop", "local-api", "tools"].includes(name);
    if (entry.kind === "native-package")
        allowed = path.dirname(source) === path.join(repository, "browser/chromium/dist") && ordinary.isDirectory();
    if (entry.kind === "desktop-candidate")
        allowed = path.dirname(source) === path.dirname(repository) && /^maskpilot-desktop-mp\d{3}-candidate-\d+$/u.test(name) && fs.existsSync(path.join(source, "maskpilot-desktop.json"));
    if (entry.kind === "private-engineering" && process.platform === "win32" && process.env.LOCALAPPDATA) {
        const expected = fs.realpathSync(path.join(process.env.LOCALAPPDATA, "Temp")), parent = fs.statSync(path.dirname(source)), owned = fs.statSync(expected);
        allowed = parent.isDirectory() && parent.dev === owned.dev && parent.ino === owned.ino && /^MaskPilot-MP\d{3}-/u.test(name) && ordinary.isDirectory();
        if (allowed)
            source = fs.realpathSync(path.join(expected, name));
    }
    if (entry.kind === "generated-dependency")
        allowed = path.dirname(source) === path.join(repository, "src/persistence/native") && /^(?:host\.json|p-[a-f0-9]{24}\.dll)$/u.test(name) && ordinary.isFile();
    if (entry.kind === "native-build") {
        if (typeof entry.sourceCheckout !== "string")
            throw new Error("Native build migration requires its source checkout input.");
        const checkout = fs.realpathSync(entry.sourceCheckout), version = fs.readFileSync(path.join(checkout, "chrome/VERSION"), "utf8");
        allowed = path.dirname(source) === path.join(checkout, "out") && /^MAJOR=(122|149)\s*$/mu.test(version) && ordinary.isDirectory();
    }
    if (!allowed)
        throw new Error("Migration source is outside the explicitly classified engineering roots: " + relative);
    if (fs.existsSync(target))
        throw new Error("Managed migration destination already exists.");
    return { source, target, kind: entry.kind };
}
async function protect(directory, cache = true) { if (process.platform === "win32") {
    const { protectWindowsDirectory } = await import("../../src/persistence/index.ts");
    await protectWindowsDirectory(directory, "data", cache);
} }
function publish(file, value) {
    const pending = file + ".pending-" + randomUUID(), fd = fs.openSync(pending, "wx", 0o600);
    try {
        fs.writeFileSync(fd, JSON.stringify(value, null, 2) + "\n");
        fs.fsyncSync(fd);
    }
    finally {
        fs.closeSync(fd);
    }
    try {
        fs.linkSync(pending, file);
    }
    finally {
        fs.unlinkSync(pending);
    }
}
function assertInactive(sources, journal) {
    if (process.platform !== "win32")
        throw new Error("Artifact consolidation requires a qualified live-process ownership provider; only Windows is currently supported.");
    const sourceList = path.join(journal, "sources-" + randomUUID() + ".input");
    publish(sourceList, sources);
    try {
        execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-File", path.join(repositoryRoot, "scripts/artifacts/assert-inactive.ps1"), "-SourceList", sourceList], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"], timeout: 30000 });
    }
    finally {
        fs.unlinkSync(sourceList);
    }
}
/** Copy bytes and Windows access rules; later inventories decide publication. */
export async function copyArtifactTree(source, stage, journal) {
    resolveEngineeringOutput(stage);
    resolveEngineeringOutput(journal);
    const directory = fs.lstatSync(source).isDirectory();
    if (process.platform === "win32" && directory) {
        const log = path.join(journal, "copy-" + randomUUID() + ".copylog");
        try {
            execFileSync("robocopy.exe", [source, stage, "/E", "/COPY:DATS", "/DCOPY:DAT", "/R:0", "/W:0", "/XJ", "/MT:8", "/NP", "/NFL", "/NDL", "/LOG:" + log], { windowsHide: true, stdio: "ignore" });
        }
        catch (error) {
            if (!Number.isInteger(error.status) || error.status < 0 || error.status >= 8)
                throw new Error("Artifact copy failed; original retained. See " + log, { cause: error });
        }
        execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-File", path.join(repositoryRoot, "scripts/artifacts/copy-root-permissions.ps1"), "-Source", source, "-Target", stage], { windowsHide: true, stdio: "pipe", timeout: 30000 });
    }
    else
        await fs.promises.cp(source, stage, { recursive: directory, force: false, errorOnExist: true, preserveTimestamps: true });
}
export async function consolidate(entries, { repository = repositoryRoot } = {}) {
    if (!Array.isArray(entries) || !entries.length)
        throw new Error("A nonempty explicit migration plan is required.");
    const checked = entries.map(entry => ({ ...validateRelocation(entry, repository), requestedSource: entry.source }));
    const overlaps = (a, b) => path.relative(a, b) === "" || inside(a, b) || inside(b, a);
    for (let i = 0; i < checked.length; i++) for (let j = i + 1; j < checked.length; j++) {
        const a = checked[i], b = checked[j];
        if (overlaps(a.source, b.source) || overlaps(a.target, b.target)
            || overlaps(a.source, b.target) || overlaps(a.target, b.source)) {
            throw new Error("Migration plan roots overlap or repeat; original sources are unchanged.");
        }
    }
    const archive = resolveEngineeringOutput("artifacts/archive", { repository });
    fs.mkdirSync(archive, { recursive: true });
    const journal = path.join(archive, "catalog");
    fs.mkdirSync(journal, { recursive: true });
    await protect(journal);
    const attempt = path.join(journal, "migration-" + randomUUID()), lock = path.join(journal, ".migration.lock");
    const lease = fs.openSync(lock, "wx", 0o600);
    fs.writeFileSync(lease, JSON.stringify({ pid: process.pid, attempt }));
    const completed = [];
    try {
        assertInactive(checked.map(entry => entry.source), journal);
        for (const entry of checked) {
            if (fs.lstatSync(entry.source).isDirectory())
                assertInactive([entry.source], journal);
            resolveEngineeringOutput(entry.target, { repository });
            fs.mkdirSync(path.dirname(entry.target), { recursive: true });
            const sourceState = fs.lstatSync(entry.source), parentState = fs.statSync(path.dirname(entry.target)), crossVolume = sourceState.dev !== parentState.dev || process.platform === "win32" && path.parse(entry.source).root.toLowerCase() !== path.parse(entry.target).root.toLowerCase();
            console.log(JSON.stringify({ stage: "inventory", source: entry.source, target: entry.target, crossVolume }));
            const before = await inventoryTree(entry.source, { contents: crossVolume });
            console.log(JSON.stringify({ stage: "relocate", source: entry.source, files: before.files, bytes: before.bytes, verification: before.verification }));
            if (crossVolume) {
                const disk = fs.statfsSync(path.dirname(entry.target));
                if (disk.bavail * disk.bsize < before.bytes + 2 * 1024 ** 3)
                    throw new Error("Insufficient managed-volume space; original source retained.");
                const stage = entry.target + ".staging-" + randomUUID();
                resolveEngineeringOutput(stage, { repository });
                // Secure the empty copy root without adding a cache marker to historical bytes.
                if (sourceState.isDirectory()) {
                    fs.mkdirSync(stage);
                    await protect(stage, false);
                }
                await copyArtifactTree(entry.source, stage, journal);
                const copied = await inventoryTree(stage, { contents: true });
                if (JSON.stringify(copied) !== JSON.stringify(before))
                    throw new Error("Cross-volume copy content verification failed; original source retained.");
                fs.renameSync(stage, entry.target);
                const unchanged = await inventoryTree(entry.source, { contents: true });
                if (JSON.stringify(unchanged) !== JSON.stringify(before))
                    throw new Error("Original source changed during relocation; original retained.");
                assertInactive([entry.source], journal);
                const exact = fs.realpathSync(entry.source);
                if (exact !== entry.source)
                    throw new Error("Original removal root changed.");
                fs.rmSync(exact, { recursive: sourceState.isDirectory(), force: false, maxRetries: 3, retryDelay: 100 });
            }
            else {
                fs.renameSync(entry.source, entry.target);
                const after = await inventoryTree(entry.target);
                if (JSON.stringify(after) !== JSON.stringify(before)) {
                    fs.renameSync(entry.target, entry.source);
                    throw new Error("Same-volume move verification failed; original location restored.");
                }
            }
            const record = { original: entry.source, requestedOriginal: entry.requestedSource, managed: path.relative(repository, entry.target).split(path.sep).join("/"), kind: entry.kind, relocatedAt: new Date().toISOString(), inventory: before, provenance: "Exact original objects or verified file bytes relocated; historical observations retain original paths and attribution." };
            publish(path.join(journal, randomUUID() + ".json"), { schemaVersion: 1, entries: [record] });
            completed.push(record);
            console.log(JSON.stringify({ stage: "qualified", original: entry.source, managed: record.managed, files: before.files, bytes: before.bytes }));
        }
        publish(attempt + ".receipt", { accepted: true, entries: completed });
        return completed;
    }
    catch (error) {
        publish(attempt + ".receipt", { accepted: false, entries: completed, error: error.message });
        throw error;
    }
    finally {
        fs.closeSync(lease);
        fs.unlinkSync(lock);
    }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    try {
        if (process.argv[2] !== "--plan" || !process.argv[3])
            throw new Error("Use --plan <managed JSON plan>.");
        const file = resolveEngineeringOutput(process.argv[3]);
        const plan = JSON.parse(fs.readFileSync(file, "utf8"));
        await consolidate(plan.entries);
    }
    catch (error) {
        console.error(error.stack);
        process.exitCode = 1;
    }
}
