/** Controlled native WebGL operations; encoded strings/hashes are not rendering evidence. */
export function webGlConstraintProbe(input = {}) {
  if (typeof document !== "object" && typeof OffscreenCanvas !== "function") return { webgl: { available: false, constructorExposed: false }, webgl2: { available: false, constructorExposed: false } };
  const result = {};
  for (const [name, version] of [["webgl", 1], ["webgl2", 2]]) {
    const canvas = typeof document === "object" ? document.createElement("canvas") : new OffscreenCanvas(2, 2);
    canvas.width = 2; canvas.height = 2;
    const gl = canvas.getContext(name, { antialias: false });
    if (!gl) { result[name] = { available: false }; continue; }
    const objects = [], own = (value, remove) => { objects.push(() => remove(value)); return value; };
    try {
      const limits = Object.fromEntries(["MAX_TEXTURE_SIZE", "MAX_CUBE_MAP_TEXTURE_SIZE", "MAX_RENDERBUFFER_SIZE"].map(key => [key, gl.getParameter(gl[key])]));
      const precision = [];
      for (const shader of ["VERTEX_SHADER", "FRAGMENT_SHADER"]) for (const format of ["LOW_FLOAT", "MEDIUM_FLOAT", "HIGH_FLOAT", "LOW_INT", "MEDIUM_INT", "HIGH_INT"]) {
        const value = gl.getShaderPrecisionFormat(gl[shader], gl[format]); precision.push({ shader, format, rangeMin: value.rangeMin, rangeMax: value.rangeMax, precision: value.precision });
      }
      const invalidPrecision = gl.getShaderPrecisionFormat(0, gl.HIGH_FLOAT), invalidPrecisionError = gl.getError();
      let invalidReceiver; try { gl.getParameter.call({}, gl.MAX_TEXTURE_SIZE); } catch (error) { invalidReceiver = error.name; }
      const extensions = gl.getSupportedExtensions(), floatExtension = gl.getExtension("oes_TEXTURE_float") !== null;
      const observation = { available: true, limits, precision, extensions, floatExtension, invalidReceiver, invalidPrecisionNull: invalidPrecision === null,
        invalidPrecisionError, nativeMethods: [gl.getParameter, gl.getExtension, gl.getShaderPrecisionFormat].every(method => /\[native code\]/u.test(Function.prototype.toString.call(method))) };
      if (input.exercise) {
        const texture = own(gl.createTexture(), value => gl.deleteTexture(value)); gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, input.limits.MAX_TEXTURE_SIZE + 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        observation.textureAboveCeilingError = gl.getError();
        const source = typeof document === "object" ? document.createElement("canvas") : new OffscreenCanvas(input.limits.MAX_TEXTURE_SIZE + 1, 1);
        source.width = input.limits.MAX_TEXTURE_SIZE + 1; source.height = 1; source.getContext("2d").fillRect(0, 0, source.width, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); observation.canvasTextureAboveCeilingError = gl.getError();
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 2, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(16));
        observation.smallTextureError = gl.getError();
        const framebuffer = own(gl.createFramebuffer(), value => gl.deleteFramebuffer(value)); gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        observation.framebufferComplete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        const shader = (kind, source) => { const value = own(gl.createShader(kind), shader => gl.deleteShader(shader)); gl.shaderSource(value, source); gl.compileShader(value); if (!gl.getShaderParameter(value, gl.COMPILE_STATUS)) throw Error("Native shader compilation failed: " + gl.getShaderInfoLog(value)); return value; };
        const vertex = shader(gl.VERTEX_SHADER, version === 2 ? "#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}" : "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}");
        const fragment = shader(gl.FRAGMENT_SHADER, version === 2 ? "#version 300 es\nprecision highp float;out vec4 color;void main(){color=vec4(0.25+0.75,0.,0.,1.);}" : "precision highp float;void main(){gl_FragColor=vec4(0.25+0.75,0.,0.,1.);}");
        const program = own(gl.createProgram(), value => gl.deleteProgram(value)); gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error("Native shader linking failed"); gl.useProgram(program);
        const buffer = own(gl.createBuffer(), value => gl.deleteBuffer(value)); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const attribute = gl.getAttribLocation(program, "p"); gl.enableVertexAttribArray(attribute); gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);
        gl.viewport(0, 0, 2, 2); gl.drawArrays(gl.TRIANGLES, 0, 3); const pixel = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        observation.shaderPixel = Array.from(pixel); observation.shaderError = gl.getError(); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        const cube = own(gl.createTexture(), value => gl.deleteTexture(value)); gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube);
        const size = input.limits.MAX_CUBE_MAP_TEXTURE_SIZE + 1;
        gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); observation.cubeAboveCeilingError = gl.getError();
        const renderbuffer = own(gl.createRenderbuffer(), value => gl.deleteRenderbuffer(value)); gl.bindRenderbuffer(gl.RENDERBUFFER, renderbuffer);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA4, input.limits.MAX_RENDERBUFFER_SIZE + 1, 1); observation.renderbufferAboveCeilingError = gl.getError();
        observation.renderbufferWidthAfterAbove = gl.getRenderbufferParameter(gl.RENDERBUFFER, gl.RENDERBUFFER_WIDTH);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA4, 2, 2); observation.smallRenderbufferError = gl.getError();
        if (version === 1) {
          gl.bindTexture(gl.TEXTURE_2D, texture); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.FLOAT, null); observation.floatTextureError = gl.getError();
        } else {
          observation.multisampleSamples = Math.min(2, gl.getParameter(gl.MAX_SAMPLES));
          gl.renderbufferStorageMultisample(gl.RENDERBUFFER, observation.multisampleSamples, gl.RGBA8, input.limits.MAX_RENDERBUFFER_SIZE + 1, 1);
          observation.multisampleAboveCeilingError = gl.getError(); observation.multisampleWidthAfterAbove = gl.getRenderbufferParameter(gl.RENDERBUFFER, gl.RENDERBUFFER_WIDTH);
          const storage = own(gl.createTexture(), value => gl.deleteTexture(value)); gl.bindTexture(gl.TEXTURE_2D, storage);
          gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, input.limits.MAX_TEXTURE_SIZE + 1, 1); observation.storage2dAboveCeilingError = gl.getError();
          const array = own(gl.createTexture(), value => gl.deleteTexture(value)); gl.bindTexture(gl.TEXTURE_2D_ARRAY, array);
          gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, input.limits.MAX_TEXTURE_SIZE + 1, 1, 1); observation.storageArrayAboveCeilingError = gl.getError();
        }
      }
      result[name] = observation;
    } finally { for (const release of objects.reverse()) release(); gl.getExtension("WEBGL_lose_context")?.loseContext(); }
  }
  return result;
}

/** Small real compute/copy/map and device-request controls; no large allocation or hardware claim. */
export async function webGpuConstraintProbe(input = {}) {
  if (!navigator.gpu) return { exposed: false };
  const adapter = await navigator.gpu.requestAdapter(); if (!adapter) return { exposed: true, adapterAvailable: false };
  const keys = ["maxTextureDimension1D", "maxTextureDimension2D", "maxTextureDimension3D", "maxTextureArrayLayers", "maxUniformBufferBindingSize", "maxStorageBufferBindingSize", "maxBufferSize"];
  const result = { exposed: true, adapterAvailable: true, features: Array.from(adapter.features), limits: Object.fromEntries(keys.map(key => [key, adapter.limits[key]])),
    nativeMethods: /\[native code\]/u.test(Function.prototype.toString.call(adapter.requestDevice)) };
  const info = adapter.info ?? await adapter.requestAdapterInfo();
  result.backend = { vendor: info.vendor, architecture: info.architecture, isFallbackAdapter: typeof adapter.isFallbackAdapter === "boolean" ? adapter.isFallbackAdapter : info.isFallbackAdapter };
  const featureAdapter = await navigator.gpu.requestAdapter();
  try {
    const featureDevice = await featureAdapter.requestDevice({ requiredFeatures: ["timestamp-query"] });
    try { const query = featureDevice.createQuerySet({ type: "timestamp", count: 2 }); result.timestampFeatureRequest = "accepted"; result.timestampQueryCount = query.count; query.destroy(); }
    finally { featureDevice.destroy(); }
  } catch (error) { result.timestampFeatureRequest = error.name; }
  const privateAdapter = await navigator.gpu.requestAdapter(), privateFeature = "chromium-experimental-timestamp-query-inside-passes";
  result.privateTimestampAvailable = privateAdapter.features.has(privateFeature);
  try {
    const privateDevice = await privateAdapter.requestDevice({ requiredFeatures: [privateFeature] });
    try {
      privateDevice.pushErrorScope("validation"); const query = privateDevice.createQuerySet({ type: "timestamp", count: 2 });
      result.privateTimestampFeatureRequest = "accepted"; result.privateTimestampQueryCount = query.count;
      result.privateTimestampValidationError = await privateDevice.popErrorScope() !== null; query.destroy();
    } finally { privateDevice.destroy(); }
  } catch (error) { result.privateTimestampFeatureRequest = error.name; }
  if (input.exercise) {
    const limitAdapter = await navigator.gpu.requestAdapter();
    try { const device = await limitAdapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: input.storageCeiling + 4 } }); result.aboveLimitRequest = "accepted"; device.destroy(); }
    catch (error) { result.aboveLimitRequest = error.name; }
  }
  const device = await adapter.requestDevice(input.deviceStorageLimit === undefined ? {} : { requiredLimits: { maxStorageBufferBindingSize: input.deviceStorageLimit } }); const buffers = [];
  try {
    result.deviceLimits = Object.fromEntries(keys.map(key => [key, device.limits[key]]));
    device.pushErrorScope("validation");
    const storage = device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }); buffers.push(storage);
    const readback = device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }); buffers.push(readback);
    const module = device.createShaderModule({ code: "@group(0) @binding(0) var<storage,read_write> data: array<u32>; @compute @workgroup_size(1) fn main(){data[0]=42u;}" });
    const pipeline = device.createComputePipeline({ layout: "auto", compute: { module, entryPoint: "main" } });
    const bind = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: storage } }] });
    const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass(); pass.setPipeline(pipeline); pass.setBindGroup(0, bind); pass.dispatchWorkgroups(1); pass.end();
    encoder.copyBufferToBuffer(storage, 0, readback, 0, 16); device.queue.submit([encoder.finish()]); await readback.mapAsync(GPUMapMode.READ);
    result.computeValue = new Uint32Array(readback.getMappedRange())[0]; readback.unmap(); result.computeValidationError = await device.popErrorScope() !== null;
    if (input.exercise) {
      device.pushErrorScope("validation"); const invalid = device.createBuffer({ size: device.limits.maxBufferSize + 4, usage: GPUBufferUsage.COPY_DST }); buffers.push(invalid);
      result.oversizedBufferValidationError = await device.popErrorScope() instanceof GPUValidationError;
    }
  } finally { for (const buffer of buffers) buffer.destroy(); device.destroy(); }
  return result;
}

/** Executed only in the controlled fixture page with an explicitly admitted native user gesture. */
export async function gpuConstraintContexts({ input, origins }) {
  const results = { page: await gpuConstraintProbe(input) }, releases = [];
  let failure;
  function reply(port, input) {
    return new Promise((done, reject) => {
      const timer = setTimeout(() => reject(Error("Native GPU worker reply unavailable")), 15000);
      const receive = event => { clearTimeout(timer); port.removeEventListener("message", receive); event.data.error ? reject(Error(event.data.error)) : done(event.data.value); };
      const failed = event => { clearTimeout(timer); reject(Error(event.message || "Native GPU worker delivery failed")); };
      port.addEventListener("error", failed); port.addEventListener("messageerror", failed);
      releases.push(() => { clearTimeout(timer); port.removeEventListener("message", receive); port.removeEventListener("error", failed); port.removeEventListener("messageerror", failed); });
      port.addEventListener("message", receive); port.start?.(); port.postMessage(input);
    });
  }
  async function page(target, origin) {
    const nonce = crypto.randomUUID();
    return new Promise((done, reject) => {
      const timer = setTimeout(() => reject(Error("Native GPU frame/popup reply unavailable")), 15000);
      const receive = event => { if (event.source !== target || event.origin !== origin || event.data?.nonce !== nonce) return;
        clearTimeout(timer); removeEventListener("message", receive); event.data.error ? reject(Error(event.data.error)) : done(event.data.value); };
      releases.push(() => { clearTimeout(timer); removeEventListener("message", receive); });
      addEventListener("message", receive); target.postMessage({ type: "gpu-constraints", nonce, input: { ...input, exercise: false } }, origin);
    });
  }
  try {
    for (const [name, origin] of [["same-frame", origins[0]], ["cross-frame", origins[1]]]) {
      const frame = document.createElement("iframe"); releases.push(() => frame.remove());
      await new Promise((done, reject) => { const timer = setTimeout(() => reject(Error("Native GPU frame load unavailable")), 5000); releases.push(() => clearTimeout(timer)); frame.onload = () => { clearTimeout(timer); done(); }; frame.src = origin + "/frame"; document.body.append(frame); });
      results[name] = await page(frame.contentWindow, origin);
    }
    const popup = window.open(origins[0] + "/popup"); if (!popup) throw Error("Controlled GPU popup was blocked"); releases.push(() => popup.close());
    const end = Date.now() + 5000; while (popup.document?.title !== "Native GPU constraints" && Date.now() < end) await new Promise(done => setTimeout(done, 30));
    if (popup.document?.title !== "Native GPU constraints") throw Error("Controlled GPU popup did not become ready"); results.popup = await page(popup, origins[0]);
    const worker = new Worker("/worker.js"); releases.push(() => worker.terminate()); results.worker = await reply(worker, input);
    const shared = new SharedWorker("/shared.js"); releases.push(() => shared.port.close()); results.shared = await reply(shared.port, { ...input, exercise: false });
    const registration = await navigator.serviceWorker.register("/sw.js"); releases.push(() => registration.unregister());
    const ready = await Promise.race([navigator.serviceWorker.ready, new Promise((_, reject) => { const timer = setTimeout(() => reject(Error("Native GPU service-worker readiness unavailable")), 5000); releases.push(() => clearTimeout(timer)); })]), channel = new MessageChannel(); releases.push(() => { channel.port1.close(); channel.port2.close(); });
    results.service = await new Promise((done, reject) => {
      const timer = setTimeout(() => reject(Error("Native GPU service-worker reply unavailable")), 15000); releases.push(() => clearTimeout(timer));
      channel.port1.onmessage = event => { clearTimeout(timer); event.data.error ? reject(Error(event.data.error)) : done(event.data.value); };
      ready.active.postMessage({ ...input, exercise: false }, [channel.port2]);
    });
    return results;
  } catch (error) { failure = error; throw error; } finally {
    const errors = []; for (const release of releases.reverse()) try { await release(); } catch (error) { errors.push(error); }
    if (errors.length) throw new AggregateError([...(failure ? [failure] : []), ...errors], "Native GPU context cleanup failed");
  }
}
