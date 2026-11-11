/** Actual device negotiation and bounded resources for each supported maximum limit. */
export async function webGpuLimitPolicyProbe(input) {
  const adapter = await navigator.gpu.requestAdapter(); if (!adapter) throw Error("Native limit-policy adapter unavailable");
  const keys = Object.keys(input.ceilings), limits = Object.fromEntries(keys.map(key => [key, adapter.limits[key]])), requests = {};
  for (const [key, ceiling] of Object.entries(input.ceilings)) {
    requests[key] = {};
    for (const [name, value] of [["exact", ceiling], ["above", ceiling + 1]]) {
      const candidate = await navigator.gpu.requestAdapter(); let device;
      try { device = await candidate.requestDevice({ requiredLimits: { [key]: value } }); requests[key][name] = { status: "accepted", actual: device.limits[key] }; }
      catch (error) { requests[key][name] = { status: error.name }; }
      finally { device?.destroy(); }
    }
  }
  const required = input.nativeDevice ? limits : input.ceilings;
  const device = await adapter.requestDevice({ requiredLimits: required }), operations = {};
  let bindingBuffer;
  async function scoped(run) {
    device.pushErrorScope("validation"); let resource;
    try { resource = run(); return (await device.popErrorScope()) instanceof GPUValidationError; }
    finally { resource?.destroy?.(); }
  }
  try {
    const textures = {
      maxTextureDimension1D: value => ({ size: [value, 1, 1], dimension: "1d" }),
      maxTextureDimension2D: value => ({ size: [1, value, 1], dimension: "2d" }),
      maxTextureDimension3D: value => ({ size: [1, 1, value], dimension: "3d" }),
      maxTextureArrayLayers: value => ({ size: [1, 1, value], dimension: "2d" })
    };
    for (const [key, descriptor] of Object.entries(textures)) {
      operations[key] = {};
      for (const [name, value] of [["exact", input.ceilings[key]], ["above", input.ceilings[key] + 1]]) {
        operations[key][name] = await scoped(() => device.createTexture({ ...descriptor(value), format: "r8unorm", usage: GPUTextureUsage.TEXTURE_BINDING }));
      }
    }
    // A bounded 128 MiB buffer is never uploaded or mapped; bind ranges test real Dawn validation.
    const bindingSize = Math.max(input.ceilings.maxUniformBufferBindingSize, input.ceilings.maxStorageBufferBindingSize) + 16;
    bindingBuffer = device.createBuffer({ size: bindingSize, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.STORAGE });
    for (const [key, type] of [["maxUniformBufferBindingSize", "uniform"], ["maxStorageBufferBindingSize", "read-only-storage"]]) {
      const layout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type } }] });
      operations[key] = {};
      for (const [name, size] of [["exact", input.ceilings[key]], ["above", input.ceilings[key] + 4]]) {
        operations[key][name] = await scoped(() => device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: bindingBuffer, size } }] }));
      }
    }
    if (!input.nativeDevice) operations.maxBufferSize = { above: await scoped(() => device.createBuffer({ size: input.ceilings.maxBufferSize + 4, usage: GPUBufferUsage.COPY_DST })) };
    return { limits, requests, operations, deviceLimits: Object.fromEntries(keys.map(key => [key, device.limits[key]])), boundedBindingBufferBytes: bindingSize };
  } finally { bindingBuffer?.destroy(); device.destroy(); }
}
