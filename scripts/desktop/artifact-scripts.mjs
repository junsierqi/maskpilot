import { readFileSync } from "node:fs";

/** Supporting harnesses use the same script inventory and order as the product artifact. */
export function renderArtifactScripts(artifactRoot) {
  const html = readFileSync(new URL("../../src/desktop-ui/artifact/index.html", import.meta.url), "utf8");
  return [...html.matchAll(/<script src="\.\/([\w.-]+\.js)"><\/script>/gu)]
    .map(([, file]) => `<script src="${artifactRoot}/${file}"></script>`).join("\n");
}
