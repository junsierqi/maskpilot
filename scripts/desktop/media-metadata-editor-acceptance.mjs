import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { closeWindowsWithUserAction } from "./native-desktop-controls.mjs";

/** Formal native editor path; actual capture and backend synthesis have separate tests. */
export async function acceptMediaMetadataEditor(context, workflow) {
  const { appData, debugPort, controls, request, waitFor, capture, getDesktop, normalExit, startDesktop, setStep } = context;
  const { edit, section, runtime, nativeReport, source, fingerprints, settled, closeDraft, value } = workflow;
  const { clickControl, replaceInputText, selectOptionWithKeys, evaluateBoolean } = controls;
  const drawer = "#asset-drawer.open", save = `${drawer} [data-editor-save]`, path = join(appData, "persistence", "fingerprints.json");
  const before = await source(), origin = workflow.origin;
  const choose = (name, selected) => selectOptionWithKeys(debugPort, `${drawer} [name="${name}"]`, selected);
  const text = (name, text) => replaceInputText(debugPort, `${drawer} [name="${name}"]`, text);
  const saveDraft = async () => { await clickControl(debugPort, save); await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "native media editor save", 10000); };
  async function facts() {
    const reply = await request("/v1/profiles/profile-1/browser-control", "POST", { action: "evaluateJson", expression: `(async()=>{
      const end=Date.now()+4000;while(!speechSynthesis.getVoices().length&&Date.now()<end)await new Promise(done=>setTimeout(done,30));
      return {devices:(await navigator.mediaDevices.enumerateDevices()).map(device=>device.toJSON()),
      voices:speechSynthesis.getVoices().map(voice=>({voiceURI:voice.voiceURI,name:voice.name,lang:voice.lang,default:voice.default,localService:voice.localService}))};})()` });
    assert.equal(reply.status, 200, JSON.stringify(reply.body)); return reply.body.evaluation.value;
  }
  async function rows() {
    const result = (await nativeReport()).rows.filter(row => row.kind === "observed" && ["media.deviceLabels", "media.voiceNames"].includes(row.requirementId));
    assert.equal(result.length, 2); return result;
  }
  async function show() { await edit(); await section("capabilities"); }
  setStep("native media alias controls and source-preserving diagnostics");
  await show(); await choose("mediaDevicesMode", "real"); await choose("speechOverride", "real");
  await text("permissionsJson", JSON.stringify([...before.schema.capabilities.permissions.filter(permission => !["camera", "microphone"].includes(permission.name)),
    ...["camera", "microphone"].map(name => ({ name, state: "granted", origin }))])); await saveDraft();
  await runtime("start"); const native = await facts(); await runtime("stop");
  const voice = native.voices.find(voice => !voice.default && voice.localService);
  assert.ok(voice, "A native nondefault voice is required for formal source-preserving configuration");
  for (const kind of ["audioinput", "videoinput"]) assert.ok(native.devices.some(device => device.kind === kind && device.label), "Permission-revealed native source required: " + kind);
  const labels = { audioinput: "UI 麦克风 🎙", videoinput: "UI 摄像头 🎥" }, names = [{ voiceURI: voice.voiceURI, name: "UI 语音 🎵" }];
  const unchanged = await readFile(path);
  await show(); await choose("mediaDevicesMode", "metadata"); await choose("speechOverride", "custom");
  await text("deviceLabels", "{invalid"); await text("voiceNames", JSON.stringify(names)); await clickControl(debugPort, save);
  await waitFor(() => evaluateBoolean(debugPort, "document.activeElement?.name==='deviceLabels' && document.activeElement.getAttribute('aria-invalid')==='true'"), "native alias JSON feedback", 10000);
  assert.deepEqual(await readFile(path), unchanged);
  await text("deviceLabels", JSON.stringify(labels)); await text("voiceNames", JSON.stringify([{ ...names[0], lang: "unsupported" }])); await clickControl(debugPort, save);
  await waitFor(() => evaluateBoolean(debugPort, "document.activeElement?.name==='voiceNames' && document.activeElement.getAttribute('aria-invalid')==='true'"), "native voice array owner focus", 10000);
  assert.deepEqual(await readFile(path), unchanged); await closeDraft(drawer);
  await show(); await choose("mediaDevicesMode", "metadata"); await choose("speechOverride", "custom");
  await text("deviceLabels", JSON.stringify(labels)); await text("voiceNames", JSON.stringify(names)); await saveDraft();
  const active = await source(); assert.deepEqual(active.schema.mediaMetadata, { deviceLabels: labels, voiceNames: names });
  await fingerprints(); await clickControl(debugPort, '[data-template-duplicate="fingerprint-1"]'); await text("name", "Native media alias copy"); await saveDraft();
  const list = await request("/v1/fingerprints"); assert.equal(list.status, 200);
  const copied = list.body.fingerprints.find(row => row.name === "Native media alias copy"); assert.ok(copied && copied.id !== active.id); assert.deepEqual(copied.schema, active.schema);
  await runtime("start"); const observed = await facts();
  // Native group IDs use document-scoped privacy salts, unlike persistent device IDs.
  assert.deepEqual(observed.devices.map(device => ({ ...device, label: undefined, groupId: undefined })), native.devices.map(device => ({ ...device, label: undefined, groupId: undefined })));
  assert.ok(observed.devices.every((device, index) => device.groupId && device.groupId !== native.devices[index].groupId));
  assert.deepEqual((await facts()).devices, observed.devices);
  for (const device of observed.devices) if (device.label && labels[device.kind]) assert.equal(device.label, labels[device.kind]);
  assert.deepEqual(observed.voices, native.voices.map(source => source.voiceURI === voice.voiceURI ? { ...source, name: names[0].name } : source));
  assert.ok((await rows()).every(row => row.status === "passed"));
  const nextLabels = { ...labels, audioinput: "New saved UI microphone" }, nextNames = [{ ...names[0], name: "New saved UI voice" }];
  await show(); await text("deviceLabels", JSON.stringify(nextLabels)); await text("voiceNames", JSON.stringify(nextNames)); await saveDraft();
  await clickControl(debugPort, '[data-view-target="profiles"]'); await settled(); assert.ok((await rows()).every(row => row.status === "failed"));
  await capture("fingerprint-native-media-alias-mismatch.png"); await runtime("stop"); await runtime("start");
  const restarted = await facts(); assert.ok(restarted.devices.filter(device => device.kind === "audioinput" && device.label).every(device => device.label === nextLabels.audioinput));
  assert.equal(restarted.voices.find(source => source.voiceURI === voice.voiceURI).name, nextNames[0].name); await runtime("stop");
  assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit(); await startDesktop(); await show();
  await value("deviceLabels", JSON.stringify(nextLabels)); await value("voiceNames", JSON.stringify(nextNames));
  await choose("mediaDevicesMode", before.schema.media.mediaDevices); await choose("speechOverride", before.schema.media.speechVoices);
  await text("deviceLabels", JSON.stringify(before.schema.mediaMetadata.deviceLabels)); await text("voiceNames", JSON.stringify(before.schema.mediaMetadata.voiceNames));
  await text("permissionsJson", JSON.stringify(before.schema.capabilities.permissions)); await saveDraft(); assert.deepEqual((await source()).schema, before.schema);
  return { nativeMediaAliasInvalidCancelSaveCopyOriginalIDsAndVoiceFieldsLiveMismatchStopRestartAndReopen: true,
    mediaEditorCaptureSynthesisOrAcousticProof: false };
}
