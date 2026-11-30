import { lstatSync, mkdirSync, mkdtempSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
export const repositoryRoot = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), "../.."));
export const artifactCategories = Object.freeze(["builds", "packages", "tests", "evidence", "scratch", "archive"]);
export const artifactRoot = join(repositoryRoot, "artifacts");
function inside(parent, child) {
    const part = relative(parent, child);
    return part !== "" && !isAbsolute(part) && part !== ".." && !part.startsWith(".." + sep);
}
/** Validate the spelling and existing physical ancestors before creating output. */
export function resolveEngineeringOutput(value, { repository = repositoryRoot, category } = {}) {
    if (typeof value !== "string" || !value.trim() || value.includes("\0"))
        throw new Error("Engineering output must be a nonempty path.");
    if (value.replaceAll("\\", "/").split("/").includes(".."))
        throw new Error("Engineering output traversal is not allowed.");
    const repo = realpathSync(repository), root = join(repo, "artifacts"), requested = resolve(repo, value);
    const spelling = relative(root, requested).split(sep)[0];
    const group = process.platform === "win32" ? spelling.toLowerCase() : spelling;
    if (!inside(root, requested) || !artifactCategories.includes(group) || category && group !== category) {
        throw new Error("Engineering output must stay inside repository artifacts/<builds|packages|tests|evidence|scratch|archive>. " + value);
    }
    let cursor = requested;
    for (;;) {
        const atRepository = relative(repo, cursor) === "";
        try {
            const info = lstatSync(cursor);
            if (info.isSymbolicLink())
                throw new Error("Engineering output cannot traverse a symbolic link, junction or reparse point.");
            if (!atRepository && !inside(repo, realpathSync(cursor)))
                throw new Error("Engineering output ancestor escapes the repository.");
        }
        catch (error) {
            if (error.code !== "ENOENT")
                throw error;
        }
        if (atRepository)
            break;
        const parent = dirname(cursor);
        if (parent === cursor)
            throw new Error("Engineering output ancestor is outside the repository.");
        cursor = parent;
    }
    return requested;
}
function childOutput(category, parts) {
    if (!artifactCategories.includes(category))
        throw new Error("Unknown engineering artifact category.");
    for (const part of parts) {
        if (typeof part !== "string" || isAbsolute(part) || part.replaceAll("\\", "/").split("/").includes(".."))
            throw new Error("Engineering output child traversal or absolute path is not allowed.");
    }
    return resolveEngineeringOutput(join("artifacts", category, ...parts), { category });
}
export function artifactPath(category, ...parts) {
    const file = childOutput(category, parts);
    artifactDirectory(category);
    return file;
}
export function artifactDirectory(category, ...parts) {
    const directory = childOutput(category, parts);
    mkdirSync(directory, { recursive: true });
    return realpathSync(directory);
}
/** Engineering callers also confine temporary files created by child tools. */
export function engineeringTmpdir() {
    const directory = artifactDirectory("scratch");
    for (const key of ["TMP", "TEMP", "TMPDIR"])
        process.env[key] = directory;
    process.env.PYTHONDONTWRITEBYTECODE = "1";
    return directory;
}
export function engineeringEnvironment(environment = process.env) {
    const directory = artifactDirectory("scratch");
    return { ...environment, TMP: directory, TEMP: directory, TMPDIR: directory, PYTHONDONTWRITEBYTECODE: "1" };
}
export function createArtifactAttempt(category, prefix) {
    if (typeof prefix !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,100}$/u.test(prefix))
        throw new Error("Invalid engineering attempt prefix.");
    return mkdtempSync(join(artifactDirectory(category), prefix + "-"));
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const [operation, value, category] = process.argv.slice(2);
    try {
        if (operation === "validate")
            process.stdout.write(resolveEngineeringOutput(value, { category }));
        else if (operation === "directory")
            process.stdout.write(artifactDirectory(value));
        else if (operation === "temporary")
            process.stdout.write(engineeringTmpdir());
        else
            throw new Error("Use validate <path> [category], directory <category>, or temporary.");
    }
    catch (error) {
        process.stderr.write(error.message + "\n");
        process.exitCode = 1;
    }
}
