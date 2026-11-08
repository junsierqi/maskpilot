import { readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import ts from "typescript";
import { sourceFiles } from "./module-sources.mjs";

// Composition connects existing module ports; public API implementations do not execute runtimes.
const core = ["profile-core", "fingerprint-core", "browser-storage", "proxy-core", "runtime-settings", "workspace-core", "persistence"];
const allowed = {
  ...Object.fromEntries(core.map(name => [name, []])),
  "browser-bridge": ["profile-core", "fingerprint-core"],
  "browser-carriers": ["browser-bridge"],
  "runtime-adapter": ["browser-bridge", "browser-carriers"],
  "diagnostics-center": ["browser-bridge", "browser-carriers", "fingerprint-core"],
  "automation-api": ["profile-core", "proxy-core", "runtime-settings"],
  "desktop-ui": ["automation-api"]
};
const assemblyTargets = [...core, "browser-bridge", "browser-carriers", "runtime-adapter", "diagnostics-center"];
const sharedContracts = new Set([
  "browser-bridge/chromium-numbers",
  "browser-bridge/requirement-values",
  "browser-carriers/chromium-network",
  "browser-carriers/chromium-proxy-auth",
  "browser-carriers/chromium-runtime-config",
  "diagnostics-center/browser-control-audit",
  "diagnostics-center/browser-evidence",
  "diagnostics-center/report-storage"
]);

export function moduleDependencyIssues(sources, root = process.cwd()) {
  const edges = new Map();
  const issues = [];
  for (const [path, source] of sources) {
    const local = relative(root, resolve(root, path)).replaceAll("\\", "/");
    const owner = local.match(/^src\/([^/]+)\//)?.[1];
    if (!local.startsWith("src/")) continue;
    if (!owner || !Object.hasOwn(allowed, owner)) {
      issues.push(`${local}: source file must belong to an approved module directory`);
      continue;
    }
    const assembly = /^src\/automation-api\/composition(?:\.ts|\/)/.test(local);
    const permit = assembly ? assemblyTargets : allowed[owner];
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
    function inspect(node) {
      let specifier;
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) specifier = node.moduleSpecifier;
      else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) specifier = node.moduleReference.expression;
      else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.getText(file) === "require")) specifier = node.arguments[0];
      else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) specifier = node.argument.literal;
      if (specifier && ts.isStringLiteralLike(specifier)) {
        const text = specifier.text;
        const target = text.startsWith("@maskpilot/") ? text.split("/")[1]
          : text.startsWith(".") ? relative(root, resolve(dirname(resolve(root, path)), text)).replaceAll("\\", "/").match(/^src\/([^/]+)\//)?.[1] : undefined;
        if (text.startsWith(".") && !target) {
          const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
          issues.push(`${local}:${line}: module source cannot import an entry outside src: ${text}`);
        }
        if (target && target !== owner) {
          const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
          if (!Object.hasOwn(allowed, target) || !permit.includes(target)) issues.push(`${local}:${line}: ${owner} cannot depend on ${target}`);
          const targetPath = (text.startsWith("@maskpilot/") ? text.slice("@maskpilot/".length)
            : relative(resolve(root, "src"), resolve(dirname(resolve(root, path)), text)).replaceAll("\\", "/"))
            .replace(/\.(?:[cm]?js|ts)$/, "");
          if (targetPath !== target && targetPath !== `${target}/index` && !sharedContracts.has(targetPath)) {
            issues.push(`${local}:${line}: private cross-module import: ${targetPath}`);
          }
          const targets = edges.get(owner) ?? new Set();
          targets.add(target); edges.set(owner, targets);
        }
      }
      ts.forEachChild(node, inspect);
    }
    inspect(file);
  }
  const visited = new Set();
  function visit(module, stack) {
    if (stack.includes(module)) { issues.push(`Cross-module cycle: ${[...stack, module].join(" -> ")}`); return; }
    if (visited.has(module)) return;
    for (const target of edges.get(module) ?? []) visit(target, [...stack, module]);
    visited.add(module);
  }
  for (const module of edges.keys()) visit(module, []);
  return issues;
}

export function repositoryModuleSources(root = process.cwd()) {
  return sourceFiles(resolve(root, "src")).map(file => [file, readFileSync(file, "utf8")]);
}
