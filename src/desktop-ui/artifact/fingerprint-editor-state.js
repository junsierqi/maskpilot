(function () {
  // These are presentation bindings, not Core defaults or validation rules.
  const fields = [
    ["doNotTrack", "privacy.doNotTrack"],
    ["assetBrowserMajor", "browser.majorVersion", "number"],
    ["userAgent", "browser.userAgent"],
    ["clientHintsPlatform", "browser.clientHintsPlatform"],
    ["clientHintsPlatformVersion", "browser.clientHintsPlatformVersion"],
    ["clientHintsArchitecture", "browser.clientHintsArchitecture"],
    ["clientHintsBitness", "browser.clientHintsBitness"],
    ["clientHintsMobile", "browser.clientHintsMobile", "boolean"],
    ["clientHintsBrands", "browser.clientHintsBrands", "json"],
    ["mobileMode", "mobile.mode"],
    ["mobileModel", "mobile.model"],
    ["mobileOrientation", "mobile.orientation"],
    ["mobileMaxTouchPoints", "mobile.maxTouchPoints", "number"],
    ["assetLanguage", "locale.locale"],
    ["assetLanguages", "locale.languages", "json"],
    ["assetTimezone", "locale.timezone"],
    ["geolocationMode", "location.mode"],
    ["geolocationLatitude", "location.latitude", "number"],
    ["geolocationLongitude", "location.longitude", "number"],
    ["geolocationAccuracy", "location.accuracy", "number"],
    ["screenWidth", "display.width", "number"],
    ["screenHeight", "display.height", "number"],
    ["assetDeviceScale", "display.deviceScaleFactor", "number"],
    ["cpuCores", "hardware.concurrency", "number"],
    ["memoryGb", "hardware.deviceMemory", "number"],
    ["hardwarePlatform", "hardware.platform"],
    ["assetWebglVendor", "graphics.webglVendor"],
    ["assetWebglRenderer", "graphics.webglRenderer"],
    ["canvasNoiseSeed", "graphics.canvasNoiseSeed"],
    ["canvasNoise", "graphics.canvasNoise"],
    ["audioNoise", "graphics.audioNoise"],
    ["webgpuMode", "graphics.webgpu"],
    ["webglLimits", "graphicsConstraints.webglLimits", "json"],
    ["webglDisabledExtensions", "graphicsConstraints.webglDisabledExtensions", "json"],
    ["webgpuLimits", "graphicsConstraints.webgpuLimits", "json"],
    ["webgpuDisabledFeatures", "graphicsConstraints.webgpuDisabledFeatures", "json"],
    ["fonts", "fontText.expectedFamilies", "json"],
    ["clientRectsNoise", "fontText.clientRects"],
    ["pluginsPolicy", "media.plugins"],
    ["pdfViewerPolicy", "media.pdfViewer"],
    ["mediaDevicesMode", "media.mediaDevices"],
    ["speechOverride", "media.speechVoices"],
    ["deviceLabels", "mediaMetadata.deviceLabels", "json"],
    ["voiceNames", "mediaMetadata.voiceNames", "json"],
    ["highSignalApisPolicy", "media.highSignalApis"],
    ["webrtc", "network.webRtc"],
    ["portGuard", "network.portGuard"],
    ["portGuardAllowlist", "network.portAllowlist", "json"],
    ["permissionsJson", "capabilities.permissions", "json"]
  ].map(([name, path, type = "string"]) => Object.freeze({ name, path, type,
    emptyChoice: ["clientHintsPlatformVersion", "canvasNoiseSeed"].includes(name) }));

  const byName = new Map(fields.map(field => [field.name, field]));
  // Distinguish a disabled unset choice from an explicitly empty string; never submit this marker.
  const unsetValue = "__maskpilot_fingerprint_unset__";
  const optionalChoices = new Set(["clientHintsArchitecture", "clientHintsBitness", "clientHintsMobile"]);
  const read = (schema, path) => path.split(".").reduce((value, key) => value?.[key], schema);
  const copy = value => JSON.parse(JSON.stringify(value));

  function hasSavedSchema(schema) {
    const object = value => value && typeof value === "object" && !Array.isArray(value);
    return Boolean(object(schema) && [...new Set(fields.map(field => field.path.split(".")[0]))].every(group => object(schema[group])));
  }

  function project(schema) {
    return Object.fromEntries(fields.flatMap(field => {
      const value = read(schema, field.path);
      return [[field.name, value === undefined ? optionalChoices.has(field.name) ? unsetValue : "" : field.type === "json" ? JSON.stringify(value) : String(value)],
        ...(field.emptyChoice ? [[`${field.name}Empty`, "false"]] : [])];
    }));
  }

  function inputError(field) {
    const error = new Error("Fingerprint input cannot be represented in its saved field type.");
    error.name = "FingerprintEditorInputError";
    error.field = field;
    return error;
  }

  function parse(field, raw) {
    if (field.type === "json") {
      try { return JSON.parse(raw); } catch { throw inputError(field.name); }
    }
    if (field.type === "number") {
      if (!raw.trim() || !Number.isFinite(Number(raw))) throw inputError(field.name);
      return Number(raw);
    }
    if (field.type === "boolean") {
      if (!["true", "false"].includes(raw)) throw inputError(field.name);
      return raw === "true";
    }
    return raw;
  }

  function patch(formData, initial = {}) {
    const result = {};
    for (const field of fields) {
      if (!formData.has(field.name)) continue;
      const raw = String(formData.get(field.name));
      const previous = String(initial[field.name] ?? "");
      const explicitEmpty = field.emptyChoice && raw === "" && formData.get(`${field.name}Empty`) === "true";
      if (raw === previous && !explicitEmpty) continue;
      if (optionalChoices.has(field.name) && raw === unsetValue) throw inputError(field.name);
      const value = parse(field, raw);
      if (field.type === "json" && previous) {
        try { if (JSON.stringify(value) === JSON.stringify(JSON.parse(previous))) continue; } catch { /* Changed invalid historical input still reaches its owner. */ }
      }
      const [group, key] = field.path.split(".");
      (result[group] ??= {})[key] = value;
    }
    return result;
  }

  function submission({ id, name, sourceSchema, sourceTemplateId, initialInputs, formData, existing }) {
    const changed = patch(formData, initialInputs);
    const result = { ...(!existing ? { id, ...(sourceTemplateId === undefined ? {} : { templateId: sourceTemplateId }) } : {}) };
    if (!existing || String(name) !== String(initialInputs?.name ?? "")) result.name = name;
    if (!existing && sourceSchema) {
      // A copy carries the saved source; the Core still owns normalization/validation.
      result.schema = copy(sourceSchema);
      if (Object.keys(changed).length) result.schemaPatch = changed;
    } else if (Object.keys(changed).length) result.schema = changed;
    return result;
  }

  function errorField(error) {
    if (byName.has(error?.field)) return error.field;
    if (error?.status !== 400) return undefined;
    const issues = error.details?.field ? [{ path: error.details.field }] : error.details?.issues;
    if (!Array.isArray(issues)) return undefined;
    for (const issue of issues) {
      const path = issue?.path ?? "";
      if (path === "name") return "name";
      if (path === "schema.mobile") return "mobileMode";
      if (path === "schema.mediaMetadata") return "deviceLabels";
      if (path === "schema.graphicsConstraints") return "webglLimits";
      const field = fields.find(entry => path === `schema.${entry.path}` || path.startsWith(`schema.${entry.path}.`) || path.startsWith(`schema.${entry.path}[`));
      if (field) return field.name;
    }
  }

  window.MaskPilotFingerprintEditor = Object.freeze({ fields: Object.freeze(fields), unsetValue, hasSavedSchema, project, patch, submission, errorField });
})();
