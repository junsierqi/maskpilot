// Serialized into controlled diagnostic contexts; never read configured expectations here.
export async function graphicsContextSnapshot({ fillStyle = "rgb(0, 0, 0)" } = {}) {
  const createCanvas = (width, height) => {
    if (typeof document !== "undefined" && document.createElement) {
      const canvas = document.createElement("canvas");
      canvas.width = width; canvas.height = height;
      return canvas;
    }
    if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
    throw new Error("Canvas API is unavailable in this context.");
  };
  const readGl = async (type) => {
    let gl;
    try {
      gl = createCanvas(4, 4).getContext(type);
      if (!gl) return { apiAvailable: false, reason: "The WebGL context is unavailable." };
      const beforeVendor = gl.getParameter(0x9245), beforeVendorError = gl.getError();
      const beforeRenderer = gl.getParameter(0x9246), beforeRendererError = gl.getError();
      const invalid = gl.getParameter(0xffffffff), invalidError = gl.getError();
      const maskedVendor = gl.getParameter(gl.VENDOR), maskedRenderer = gl.getParameter(gl.RENDERER);
      const debug = gl.getExtension("WEBGL_debug_renderer_info");
      const result = {
        apiAvailable: true, debugAvailable: Boolean(debug), maskedVendor, maskedRenderer,
        maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE), maxCubeMapTextureSize: gl.getParameter(gl.MAX_CUBE_MAP_TEXTURE_SIZE),
        beforeVendor, beforeVendorError, beforeRenderer, beforeRendererError, invalid, invalidError,
        ...(debug ? { vendor: gl.getParameter(debug.UNMASKED_VENDOR_WEBGL), renderer: gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) } :
          { reason: "The debug renderer extension is unavailable." })
      };
      const loss = gl.getExtension("WEBGL_lose_context");
      if (loss) {
        loss.loseContext();
        await new Promise(resolve => setTimeout(resolve, 0));
        result.lost = { isLost: gl.isContextLost(), value: gl.getParameter(gl.VENDOR) };
      } else result.lossUnavailable = "The context-loss extension is unavailable.";
      return result;
    } catch { return { apiAvailable: false, reason: "The WebGL observation could not complete." }; }
    finally { if (gl && !gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext(); }
  };
  const decode = async blob => {
    let bitmap, gl, texture, framebuffer;
    try {
      bitmap = await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
      if (bitmap.width !== 1 || bitmap.height !== 1) throw new Error();
      gl = createCanvas(1, 1).getContext("webgl");
      if (!gl) throw new Error();
      texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
      framebuffer = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error();
      const pixels = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      if (gl.getError() !== gl.NO_ERROR) throw new Error();
      return { pixels: Array.from(pixels) };
    } catch { return { unavailable: "PNG pixels could not be decoded independently in this context." }; }
    finally {
      if (gl) { gl.deleteFramebuffer(framebuffer); gl.deleteTexture(texture); gl.getExtension("WEBGL_lose_context")?.loseContext(); }
      bitmap?.close();
    }
  };
  const readCanvas = async target => {
    try {
      const context = target.getContext("2d");
      if (!context) throw new Error();
      context.fillStyle = fillStyle; context.fillRect(0, 0, 1, 1);
      const first = Array.from(context.getImageData(0, 0, 1, 1).data);
      const second = Array.from(context.getImageData(0, 0, 1, 1).data);
      const encode = () => target.convertToBlob ? target.convertToBlob({ type: "image/png" }) :
        new Promise(resolve => target.toBlob(resolve, "image/png"));
      const blob = await encode(), repeated = await encode();
      if (!blob || !repeated || blob.size > 65536 || repeated.size > 65536) throw new Error();
      const encodedBytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
      const hash = bytes => { let value = 2166136261; for (const byte of bytes) value = Math.imul(value ^ byte, 16777619); return value >>> 0; };
      const dataUrl = typeof target.toDataURL === "function" ? target.toDataURL("image/png") : undefined;
      const dataUrlDecoded = dataUrl ? await decode(await (await fetch(dataUrl)).blob()) : undefined;
      const after = Array.from(context.getImageData(0, 0, 1, 1).data);
      return { apiAvailable: true, kind: target.constructor?.name, first, second, after,
        encodedHash: hash(encodedBytes), repeatedEncodedHash: hash(new Uint8Array(await repeated.arrayBuffer())), encodedBytes,
        decoded: await decode(blob), dataUrl, dataUrlDecoded };
    } catch { return { apiAvailable: false, reason: "The Canvas observation could not complete." }; }
  };
  let canvas, offscreen;
  try { canvas = await readCanvas(createCanvas(1, 1)); }
  catch { canvas = { apiAvailable: false, reason: "The Canvas API is unavailable." }; }
  if (typeof document !== "undefined" && typeof OffscreenCanvas !== "undefined") offscreen = await readCanvas(new OffscreenCanvas(1, 1));
  return { scope: globalThis.constructor?.name, canvas, offscreen, webgl: await readGl("webgl"), webgl2: await readGl("webgl2") };
}

export function graphicsSnapshotIssues(snapshot, expected) {
  const issues = [];
  for (const type of ["webgl", "webgl2"]) {
    const value = snapshot[type];
    if (!value?.apiAvailable || !value.debugAvailable) { issues.push(`${type} GPU identity is unavailable.`); continue; }
    if ((expected.vendor !== undefined && value.vendor !== expected.vendor) ||
        (expected.renderer !== undefined && value.renderer !== expected.renderer)) issues.push(`${type} GPU identity differs from the Profile.`);
    if ((expected.maxTextureSize !== undefined && value.maxTextureSize !== expected.maxTextureSize) ||
        (expected.maxCubeMapTextureSize !== undefined && value.maxCubeMapTextureSize !== expected.maxCubeMapTextureSize)) issues.push(`${type} limits differ from the configured expectation.`);
    if (value.maskedVendor !== "WebKit" || value.maskedRenderer !== "WebKit WebGL") issues.push(`${type} masked Chromium strings changed.`);
    if (value.beforeVendor !== null || value.beforeRenderer !== null || value.beforeVendorError !== 1280 || value.beforeRendererError !== 1280) issues.push(`${type} disabled-extension semantics changed.`);
    if (value.invalid !== null || value.invalidError !== 1280) issues.push(`${type} invalid-enum semantics changed.`);
    if (!value.lost?.isLost || value.lost.value !== null) issues.push(`${type} context-loss semantics are unavailable or changed.`);
  }
  issues.push(...canvasSnapshotIssues(snapshot.canvas, expected));
  if (snapshot.offscreen) issues.push(...canvasSnapshotIssues(snapshot.offscreen, expected).map(issue => `Window OffscreenCanvas: ${issue}`));
  return issues;
}

export function canvasSnapshotIssues(canvas, expected = {}) {
  if (!canvas?.apiAvailable) return ["Canvas observation is unavailable."];
  const issues = [];
  const equal = (a, b) => Array.isArray(a) && a.length === 4 && a.every(value => Number.isInteger(value) && value >= 0 && value <= 255) && JSON.stringify(a) === JSON.stringify(b);
  if (!equal(canvas.first, canvas.second) || !equal(canvas.first, canvas.after) ||
      (expected.rgba && !equal(canvas.first, expected.rgba))) issues.push("Canvas readback is inconsistent.");
  if (!equal(canvas.decoded?.pixels, canvas.first) ||
      (canvas.kind === "HTMLCanvasElement" && !equal(canvas.dataUrlDecoded?.pixels, canvas.first))) issues.push("Lossless PNG pixels differ from readback or are unavailable.");
  if (canvas.encodedHash !== canvas.repeatedEncodedHash) issues.push("PNG encoding is not repeatable within its route.");
  return issues;
}
