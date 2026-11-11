/** Real optional-feature requests and tiny native resources, including dependent entry paths. */
export async function webGpuFeaturePolicyProbe(input) {
  const first = await navigator.gpu.requestAdapter(); if (!first) throw Error("Native feature-policy adapter unavailable");
  const features = Array.from(first.features), results = [];
  for (const spec of input.cases) {
    const current = { name: spec.name, required: spec.required, advertised: features.includes(spec.name) };
    let device, resource;
    try {
      const adapter = await navigator.gpu.requestAdapter(); device = await adapter.requestDevice({ requiredFeatures: spec.required });
      current.accepted = true; current.deviceFeatures = Array.from(device.features); device.pushErrorScope("validation");
      if (spec.operation === "timestamp") { resource = device.createQuerySet({ type: "timestamp", count: 2 }); current.queryCount = resource.count; }
      else if (spec.format) {
        const compressed = spec.format.startsWith("bc") || spec.format.startsWith("astc") || spec.format.startsWith("etc2");
        resource = device.createTexture({ size: [4, 4, 1], dimension: spec.dimension ?? "2d", format: spec.format,
          usage: compressed ? GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST : GPUTextureUsage.RENDER_ATTACHMENT });
        if (compressed) {
          const bytes = spec.format.startsWith("astc") ? 16 : 8;
          device.queue.writeTexture({ texture: resource }, new Uint8Array(bytes), { bytesPerRow: bytes }, [4, 4, 1]); await device.queue.onSubmittedWorkDone();
          current.compressedUploadCompleted = true;
        }
      }
      current.validationError = await device.popErrorScope() !== null;
    } catch (error) { current.error = error.name; }
    finally { resource?.destroy(); device?.destroy(); }
    results.push(current);
  }
  const adapter = await navigator.gpu.requestAdapter(), device = await adapter.requestDevice();
  try {
    const buffer = device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_WRITE | GPUBufferUsage.COPY_SRC, mappedAtCreation: true });
    try { const view = new Uint32Array(buffer.getMappedRange()); view[0] = 42; return { features, results, defaultDeviceFeatures: Array.from(device.features), defaultMappedValue: view[0] }; }
    finally { buffer.unmap(); buffer.destroy(); }
  } finally { device.destroy(); }
}
