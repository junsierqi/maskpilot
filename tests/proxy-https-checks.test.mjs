import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import test from "node:test";

test("HTTPS Proxy Core checks use strict TLS bounded CONNECT and persisted API evidence", { timeout: 90000 }, () => {
  // Trust only the public test certificate in the isolated child, never in product defaults.
  const environment = { ...process.env, NODE_EXTRA_CA_CERTS: resolve("tests/fixtures/proxy-tls/trusted-cert.pem") };
  delete environment.NODE_TEST_CONTEXT;
  const output = execFileSync(process.execPath, ["--test", "tests/helpers/proxy-https-checks.mjs"], {
    env: environment,
    encoding: "utf8", windowsHide: true, timeout: 85000
  });
  if (!/tests 3\b/u.test(output) || !/pass 3\b/u.test(output) || !/fail 0\b/u.test(output)) {
    throw new Error(`HTTPS child acceptance did not execute all three cases: ${output}`);
  }
  console.log(output);
});
