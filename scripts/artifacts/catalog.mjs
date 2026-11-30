import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { artifactDirectory, repositoryRoot, resolveEngineeringOutput } from "./paths.mjs";
export function artifactLocations() {
    const directory = artifactDirectory("archive", "catalog"), rows = [];
    for (const file of fs.readdirSync(directory).filter(file => file.endsWith(".json")).sort()) {
        const batch = JSON.parse(fs.readFileSync(path.join(directory, file), "utf8"));
        if (batch.schemaVersion !== 1 || !Array.isArray(batch.entries))
            throw new Error("Artifact location catalog is invalid.");
        for (const entry of batch.entries) {
            resolveEngineeringOutput(entry.managed);
            rows.push(entry);
        }
    }
    return rows;
}
function within(root, file) { const value = path.relative(root, file); return value === "" || !path.isAbsolute(value) && value !== ".." && !value.startsWith(".." + path.sep); }
export function locateArtifact(value) {
    const requested = path.resolve(repositoryRoot, value), rows = artifactLocations().sort((a, b) => b.original.length - a.original.length);
    for (const row of rows) {
        for (const original of [row.original, row.requestedOriginal].filter(Boolean)) {
            if (within(original, requested))
                return { original: requested, managed: path.resolve(repositoryRoot, row.managed, path.relative(original, requested)), relocatedAt: row.relocatedAt, provenance: row.provenance };
        }
    }
    if (fs.existsSync(requested))
        return { original: requested, managed: requested, relocated: false };
    throw new Error("No existing artifact or relocation record matches the requested path.");
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    try {
        const [operation, value] = process.argv.slice(2);
        if (operation === "list") {
            const rows = artifactLocations(), summary = {};
            for (const row of rows) {
                const item = summary[row.kind] ??= { locations: 0, files: 0, bytes: 0 };
                item.locations++;
                item.files += row.inventory.files;
                item.bytes += row.inventory.bytes;
            }
            console.log(JSON.stringify({ root: path.join(repositoryRoot, "artifacts"), relocated: summary, directories: rows.filter(row => row.inventory.directories > 0).map(({ original, managed, kind }) => ({ original, managed, kind })) }, null, 2));
        }
        else if (operation === "locate" && value)
            console.log(JSON.stringify(locateArtifact(value), null, 2));
        else
            throw new Error("Use list or locate <original path>.");
    }
    catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}
