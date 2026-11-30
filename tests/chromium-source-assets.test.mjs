import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const repoRoot = process.cwd();
const patchsetRoot = join(repoRoot, "browser", "chromium", "patchsets", "chromium-122");
const metadata = JSON.parse(readFileSync(join(patchsetRoot, "patch-carriers.json"), "utf8"));

function readText(...pathParts) {
  return readFileSync(join(repoRoot, ...pathParts), "utf8");
}

test("chromium 122 patch queue is migrated with an ordered series", () => {
  const series = readText("browser", "chromium", "patchsets", "chromium-122", "series")
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  const patchFiles = readdirSync(patchsetRoot).filter((name) => name.endsWith(".patch")).sort();

  assert.equal(series.length, 50);
  assert.deepEqual(series, patchFiles);
  assert.equal(series[0], "0001-maskpilot-components-runtime-config.patch");
  assert.deepEqual(series.slice(-14), [
    "0043-maskpilot-native-allocation-alignment.patch",
    "0044-maskpilot-native-windows-storage-paths.patch",
    "0045-maskpilot-protected-proxy-launch.patch",
    "0046-maskpilot-runtime-configuration-ownership.patch",
    "0047-maskpilot-owned-windows-profile-directory.patch",
    "0048-maskpilot-owned-windows-network-sandbox.patch",
    "0049-maskpilot-owned-windows-speech-shutdown.patch",
    "0050-maskpilot-private-debugger-capability.patch",
    "0051-maskpilot-authenticated-native-shutdown.patch",
    "0052-maskpilot-native-storage-shutdown-result.patch",
    "0053-maskpilot-managed-session-cookie-restoration.patch",
    "0054-maskpilot-portable-local-storage.patch",
    "0055-maskpilot-owned-windows-dictionaries.patch",
    "0056-maskpilot-windows-application-icon.patch"
  ]);
});

test("managed Cookie restoration preserves native session semantics without restoring early tabs", () => {
  for (const major of [122, 149]) {
    const patch = readText("browser", "chromium", "patchsets", `chromium-${major}`, "0053-maskpilot-managed-session-cookie-restoration.patch");
    assert.match(patch, /bool ProfileImpl::ShouldRestoreOldSessionCookies/);
    assert.match(patch, /if \(maskpilot::UsesManagedCookieStore\(\)\)/);
    assert.match(patch, /managed-session-cookies\/v1/);
    assert.ok(!patch.includes("StartupBrowserCreator::") && !patch.includes("is_persistent ="));
  }
});

test("portable LocalStorage carriers declare their asynchronous generated protocol and bounded owned native access", () => {
  for (const major of [122, 149]) {
    const patch = readText("browser", "chromium", "patchsets", `chromium-${major}`, "0054-maskpilot-portable-local-storage.patch");
    assert.deepEqual([...patch.matchAll(/^diff --git a\/(\S+) b\/\1$/gmu)].map(match => match[1]), [
      "content/browser/devtools/protocol/storage_handler.cc", "content/browser/devtools/protocol/storage_handler.h",
      "content/browser/devtools/protocol/browser_handler.cc",
      major === 122 ? "third_party/blink/public/devtools_protocol/browser_protocol.pdl" : "third_party/blink/public/devtools_protocol/domains/Storage.pdl",
      "content/browser/devtools/protocol_config.json"
    ], "The full version-specific Native protocol queue must survive incremental fixes");
    assert.match(patch, /protocol_config\.json/);
    const asyncLine = patch.split("\n").find(line => line.startsWith("+") && line.includes('"async":'));
    for (const method of ["getMaskPilotLocalStorageKeys", "getMaskPilotLocalStorage", "setMaskPilotLocalStorageItem"]) assert.ok(asyncLine?.includes(`"${method}"`));
    assert.match(patch, /portable-local-storage\/v1/);
    assert.match(patch, /cookie-encoding-validation\/v1/);
    assert.match(patch, /base::IsStringUTF8\(cookie.Name\(\)\)/);
    assert.match(patch, /base::IsStringUTF8\(cookie.Value\(\)\)/);
    assert.match(patch, /base::IsStringUTF8\(cookie.Domain\(\)\)/);
    assert.match(patch, /base::IsStringUTF8\(cookie.Path\(\)\)/);
    assert.match(patch, /Cookie encoding cannot be represented losslessly\./);
    assert.match(patch, /maskpilot::IsEnabled\(\)/);
    const trustGuard = major === 122 ? "!client_is_trusted_" : "!client_->IsTrusted()";
    assert.equal(patch.split(`+  if (${trustGuard} || !maskpilot::IsEnabled() ||`).length - 1, 3,
      "All-origin enumeration, read and write must reject untrusted debugger clients before storage access");
    assert.match(patch, /GetLocalStorageUsage/);
    assert.match(patch, /Storage limit exceeded/);
    assert.match(patch, /set_disconnect_handler/);
    assert.ok(!patch.includes("Page.navigate") && !patch.includes("Runtime.evaluate"));
  }
});

test("Windows broker carriers normalize mapped addresses without removing sandboxing", () => {
  for (const major of [122, 149]) {
    const patch = readText("browser", "chromium", "patchsets", `chromium-${major}`, "0035-maskpilot-windows-mapped-address-broker.patch");
    assert.match(patch, /ConvertIPv4MappedIPv6ToIPv4/);
    assert.match(patch, /normalized_address\.IsLoopback/);
    assert.match(patch, /MappedLoopback/);
    assert.match(patch, /EXPECT_FALSE[\s\S]*IPAddress\(8, 8, 8, 8\)/);
    assert.doesNotMatch(patch, /^\+[^+].*(?:disable-features|NetworkServiceSandbox)/mu);
  }
});

test("chromium patch metadata references every migrated patch file exactly once", () => {
  const series = readText("browser", "chromium", "patchsets", "chromium-122", "series")
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  const referenced = metadata.records.flatMap((record) => record.patchFiles ?? []).sort();

  assert.deepEqual(referenced, [...series].sort());
  assert.equal(metadata.versionPolicy.isPermanentProductLock, false);

  for (const record of metadata.records) {
    assert.equal(record.sourceImplementationLevel, "chromium-source");
    assert.ok(record.patchFiles.length > 0, `${record.id} must reference patch files`);
  }
});

test("chromium overlay component is migrated and preserves maskpilot helper boundary", () => {
  const overlayRoot = join(repoRoot, "browser", "chromium", "overlay", "components", "maskpilot");
  const expectedFiles = ["BUILD.gn", "README.md", "runtime_config.cc", "runtime_config.h", "switches.cc", "switches.h"];

  for (const file of expectedFiles) {
    assert.equal(existsSync(join(overlayRoot, file)), true, `missing overlay file ${file}`);
  }

  const readme = readText("browser", "chromium", "overlay", "components", "maskpilot", "README.md");
  const runtimeConfig = readText("browser", "chromium", "overlay", "components", "maskpilot", "runtime_config.cc");

  assert.match(readme, /maskpilot::/);
  assert.match(readme, /Chromium122 helper snapshot/);
  assert.match(readme, /canonical source/);
  assert.match(runtimeConfig, /namespace maskpilot/);
  assert.match(runtimeConfig, /kMaskPilotRuntimeConfig/);
});

test("chromium scripts and config examples are migrated without committed local paths", () => {
  const requiredScripts = [
    "apply-patches.ps1",
    "build-chromium.ps1",
    "export-patches.ps1",
    "fetch-chromium.ps1",
    "package-chromium.ps1",
    "resolve-paths.ps1",
    "sync-chromium.ps1",
    "verify-patches.ps1",
    "verify-runtime.ps1",
    "verify-runtime.mjs",
    "apply-patches.sh",
    "build-chromium.sh",
    "export-patches.sh",
    "fetch-chromium.sh",
    "package-chromium.sh",
    "resolve-paths.sh",
    "sync-chromium.sh"
  ];

  for (const script of requiredScripts) {
    assert.equal(existsSync(join(repoRoot, "scripts", "chromium", script)), true, `missing Chromium script ${script}`);
  }

  const scannedFiles = [
    "config/chromium/README.md",
    "config/chromium/chromium-paths.windows.example.json",
    "config/chromium/chromium-paths.linux.example.json",
    "config/chromium/chromium-paths.macos.example.json",
    "browser/chromium/README.md",
    "browser/chromium/patchsets/chromium-122/README.md"
  ];
  const combined = scannedFiles.map((path) => readText(...path.split("/"))).join("\n");
  const forbiddenSnippets = [
    "D:/code/",
    "C:/chromium.org/",
    "/home/YOUR_USER/",
    "/Users/YOUR_USER/"
  ];

  for (const snippet of forbiddenSnippets) {
    assert.equal(combined.includes(snippet), false, `committed Chromium docs/examples must not include ${snippet}`);
  }

  assert.match(readText("config", "chromium", "README.md"), /chromium-paths.local.json/);
  assert.match(readText(".gitignore"), /config\/chromium\/chromium-paths\.local\.json/);
});

test("chromium package scripts copy runtime assets, not only the executable", () => {
  const powershellPackage = readText("scripts", "chromium", "package-chromium.ps1");
  const shellPackage = readText("scripts", "chromium", "package-chromium.sh");
  assert.match(powershellPackage, /assert-package-roots\.mjs/);
  assert.match(powershellPackage, /copy-runtime-dependencies\.mjs/);
  assert.match(shellPackage, /copy-runtime-dependencies\.mjs/);
  assert.match(shellPackage, /assert-package-roots\.mjs/);

  for (const source of [powershellPackage, shellPackage]) {
    assert.match(source, /locales/);
    assert.match(source, /resources/);
    assert.match(source, /MEIPreload/);
    assert.match(source, /\*\.pak/);
  }

  assert.match(powershellPackage, /\*\.dll/);
  assert.match(shellPackage, /powershell\.exe -NoProfile.*package-chromium\.ps1/);
  assert.match(powershellPackage, /Enable-ChromiumInstallationAccess/);
  assert.match(powershellPackage, /Publish-PackageDirectory/);
  for (const source of [powershellPackage, shellPackage]) {
    assert.match(source, /vk_swiftshader_icd\.json/);
    assert.doesNotMatch(source, /\*\.json/);
  }
});

test("chromium runtime verifier covers worker propagation contexts", () => {
  const runtimeVerifier = readText("scripts", "chromium", "verify-runtime.mjs");

  for (const expectedTerm of [
    "/worker.js",
    "/shared-worker.js",
    "/service-worker.js",
    "/audio-worklet.js",
    "new Worker",
    "new SharedWorker",
    "navigator.serviceWorker.register",
    "new AudioWorkletNode"
  ]) {
    assert.match(runtimeVerifier, new RegExp(expectedTerm.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")));
  }

  assert.match(runtimeVerifier, /sharedWorker/);
  assert.match(runtimeVerifier, /workletSnapshotIssues/);
  const workletProbe = readText("scripts", "chromium", "worklet-observation.mjs");
  assert.match(workletProbe, /notApplicable\.navigator/);
  assert.doesNotMatch(runtimeVerifier, /AudioWorklet navigator unavailable/);
});


test("version-scoped149 queue owns every candidate carrier without inheriting122 verification", () => {
  const root = join(repoRoot, "browser", "chromium", "patchsets", "chromium-149");
  const names = readFileSync(join(root, "series"), "utf8").trim().split(/\r?\n/u);
  const manifest = JSON.parse(readFileSync(join(root, "patch-carriers.json"), "utf8"));
  assert.equal(names.length, 56);
  assert.deepEqual(names, readdirSync(root).filter(name => name.endsWith(".patch")).sort());
  assert.deepEqual(manifest.records.flatMap(record => record.patchFiles).sort(), [...names].sort());
  const broker=readFileSync(join(root,"0035-maskpilot-windows-mapped-address-broker.patch"),"utf8");
  const lifetime=readFileSync(join(root,"0036-maskpilot-websocket-reporter-lifetime.patch"),"utf8");
  assert.match(broker,/ConvertIPv4MappedIPv6ToIPv4/);
  assert.match(broker,/MappedLoopback/);
  assert.match(lifetime,/^\+.*SharedRemote<.*ExtensionWebRequestReporter/mu);
  assert.match(lifetime,/ReporterOutlivesProvider/);
  assert.match(lifetime,/ReleaseAfterProvider/);
  assert.doesNotMatch(lifetime,/^\+.*(?:DanglingUntriaged|DisableDanglingPtrDetection)/mu);
  assert.equal(manifest.target.majorVersion, 149);
  assert.equal(manifest.versionPolicy.isPermanentProductLock, false);
  for (const record of manifest.records) {
    assert.equal(record.target.majorVersion, 149);
    assert.equal(record.target.patchsetPath, "browser/chromium/patchsets/chromium-149/");
    assert.equal(record.sourceImplementationLevel, "chromium-source");
    assert.ok(record.verification.every(item => ["passed", "unverified"].includes(item.status)));
    if (record.verification.some(item => item.status === "unverified")) assert.ok(record.unverifiedFacts.length > 0);
    else assert.deepEqual(record.unverifiedFacts, []);
  }
});

test("native allocation compatibility preserves sampling, alignment and ordinary hook controls in each kernel", () => {
  const expectedFiles = [
    "base/allocator/partition_allocator/src/partition_alloc/partition_alloc_hooks.cc",
    "base/allocator/partition_allocator/src/partition_alloc/partition_alloc_hooks.h",
    "base/allocator/partition_allocator/src/partition_alloc/partition_alloc_unittest.cc",
    "base/allocator/partition_allocator/src/partition_alloc/partition_root.h",
    "components/gwp_asan/client/sampling_partitionalloc_shims.cc",
    "components/gwp_asan/client/sampling_partitionalloc_shims_unittest.cc"
  ];
  for (const major of [122, 149]) {
    const patch = readText("browser", "chromium", "patchsets", `chromium-${major}`, "0043-maskpilot-native-allocation-alignment.patch");
    const files = [...patch.matchAll(/^diff --git a\/(\S+) b\/\1$/gmu)].map(match => match[1]);
    assert.deepEqual(files, expectedFiles);
    for (const invariant of [
      "std::optional<size_t> alignment = std::nullopt",
      "gpa->Allocate(size, alignment.value_or(0), type_name)",
      "SampledAlignedZeroedAllocations", "CHECK(sampled)",
      "GetPartitionAllocGpaForTesting().PointerIsMine(ptr)",
      "CHECK_EQ(reinterpret_cast<uintptr_t>(ptr) % alignment, 0u)",
      "AllocFlags::kZeroFill", "EXPECT_FALSE(alignment.has_value())",
      "CHECK(!GetPartitionAllocGpaForTesting().PointerIsMine(fallback))"
    ]) assert.ok(patch.includes(invariant), `${major}: ${invariant}`);
    assert.doesNotMatch(patch, /^-.*(?:PA_CHECK|kKnownFlags|sampling_state\.Sample|AllocationObserverHookIfEnabled|FreeOverrideHook)/mu);
    assert.doesNotMatch(patch, /^\+.*(?:kNoHooks|DisableDanglingPtrDetection)/mu);
    if (major === 122) assert.doesNotMatch(patch, /^-.*PA_MALLOC_ALIGNED/mu);
  }
});

test("each mobile native queue declares parser, generated protocol, model and emulator screen ownership without a widget shortcut", () => {
  for (const major of [122,149]) {
    const root=join(repoRoot,"browser","chromium","patchsets",`chromium-${major}`);
    const patch=readFileSync(join(root,"0041-maskpilot-native-android-mobile.patch"),"utf8");
    const manifest=JSON.parse(readFileSync(join(root,"patch-carriers.json"),"utf8"));
    const carrier=manifest.records.find(row=>row.id===`chromium-${major}-native-android-mobile`);
    assert.ok(carrier);assert.equal(carrier.inputOwner,"Fingerprint Core");assert.equal(carrier.target.majorVersion,major);
    for(const path of ["components/maskpilot/runtime_config.h","components/maskpilot/runtime_config.cc","components/embedder_support/user_agent_utils.cc","content/browser/devtools/protocol_config.json","content/browser/devtools/protocol/browser_handler.h","content/browser/devtools/protocol/browser_handler.cc","third_party/blink/renderer/core/page/chrome_client_impl.cc"]) assert.ok(patch.includes(`diff --git a/${path} b/${path}`),path);
    assert.match(patch,/\+.*metadata->model = mobile.model/u);
    assert.match(patch,/\+.*GetMaskPilotMobileState/u);
    assert.match(patch,/\+.*InspectorPageAgent::getMaskPilotMobileModel/u);
    assert.match(patch,/\+.*getMaskPilotMobileModel\(String\* model\) override/u);
    assert.match(patch,/\+.*DomWindow\(\)->GetUserAgentMetadata\(\)/u);
    assert.match(patch,new RegExp(major===122?'String::FromUTF8':'String::FromUtf8'));
    assert.match(patch,/\+.*experimental command getMaskPilotMobileModel/u);
    assert.match(patch,/\+.*android-mobile\/v3/u);
    assert.match(patch,/\+.*getMaskPilotMobileState/u);
    assert.match(patch,/\+.*mobile->size\(\) != 4/u);
    assert.match(patch,/\+.*\*points > 16/u);
    assert.match(patch,/\+.*model->size\(\) > 128/u);
    assert.match(patch,/\+.*Keep virtual screen metadata coherent in every local root/u);
    assert.match(patch,/\+.*ScreenOrientation::kPortraitPrimary/u);
    assert.match(patch,/\+.*ScreenOrientation::kLandscapePrimary/u);
    assert.match(patch,/\+.*screen.orientation_angle = portrait \? 0 : 90/u);
    assert.doesNotMatch(patch,/^\+.*WebViewCreated/mu);
    assert.match(patch,/\+.*bool WebFrameWidgetImpl::ApplyMaskPilotMobileEmulation/u);
    assert.match(patch,/\+.*widget_base_->WillBeDestroyed/u);
    assert.match(patch,/\+.*!ForMainFrame\(\) \|\| AutoResizeMode/u);
    assert.match(patch,/\+.*!local_root_->GetFrame\(\)->View\(\)/u);
    assert.match(patch,/\+.*!local_root_->GetFrame\(\)->GetDocument\(\)->IsActive\(\)/u);
    assert.match(patch,/\+.*web_widget_->ApplyMaskPilotMobileEmulation\(false\)/u);
    assert.match(patch,/\+.*device_emulator_ && !restore_existing/u);
    assert.doesNotMatch(patch,/GetPage\(\)->DidInitializeCompositing\(\*AnimationHost\(\)\);\n\+.*ApplyMaskPilotMobileEmulation/u);
    assert.match(patch,/\+.*MainFrameImpl\(\)->FrameWidgetImpl\(\)->ApplyMaskPilotMobileEmulation/u);
    assert.match(patch,/\+.*!View\(\)->HasLocalMainFrameHost\(\)/u);
    assert.match(patch,/diff --git a\/third_party\/blink\/renderer\/core\/exported\/web_view_impl.cc/u);
    assert.match(patch,/\+.*Releasing a debugger must not remove the Profile-owned native baseline/u);
    assert.match(patch,/\+.*web_prefs->pointer_events_max_touch_points = mobile.max_touch_points/u);
    assert.match(patch,/\+.*ui::GestureProviderConfigType::GENERIC_MOBILE/u);
    assert.match(patch,new RegExp(major===122?'base::Value::Dict mobile':'base::DictValue mobile'));
  }
});
