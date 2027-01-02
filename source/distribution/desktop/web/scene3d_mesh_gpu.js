// Thin WebGPU + WebGL 2 Command Executor for Fabrica 3D Triangle-Mesh PBR Scenes.
// Zero triangle-index partitioning in JS (`Fabrica/source/rendering/mesh/mesh_partition.omg`),
// zero console-specific VRAM decoding in JS (`gpu_screen_rgba_ptr`), and zero hardcoded
// WGSL/GLSL shaders in JS (`Fabrica/source/rendering/gpu/web_shaders.omg` embedded as
// passive `<script id="sh-s3d-*" type="text/plain">` blocks).

function s3dShader(id) {
  const el = document.getElementById(id);
  return el ? el.textContent.trimStart() : '';
}

function readPrepartitionedRanges(uView, rawOp, rawXr, rawTr) {
  if ((uView[2] & 128) !== 0) {
    const full = uView[66] - uView[64];
    const contiguous = full >= uView[65] && full % 3 === 0 && uView[66] <= rawOp;
    return {
      // The next static offset bounds the full internal shadow pass,
      // even if the first frame requests only a prefix for color.
      solidInternalOff: uView[64], solidInternalCount: contiguous ? full : uView[65],
      decalInternalOff: uView[66], decalInternalCount: uView[67],
      decalShellOff: uView[68], decalShellCount: uView[69],
      solidShellOff: uView[70], solidShellCount: uView[71],
      glacierShellOff: uView[72], glacierShellCount: uView[73],
      transOtherOff: uView[74], transOtherCount: uView[75]
    };
  }
  return {
    solidInternalOff: 0, solidInternalCount: rawOp,
    decalInternalOff: rawOp, decalInternalCount: 0,
    decalShellOff: rawOp, decalShellCount: 0,
    solidShellOff: rawOp, solidShellCount: rawXr,
    glacierShellOff: rawOp + rawXr, glacierShellCount: 0,
    transOtherOff: rawOp + rawXr, transOtherCount: rawTr
  };
}

// Read the color count every frame. Visibility does not invalidate the
// index buffer. Legacy and unpartitioned producers keep their full draw.
function s3dInternalColorCount(uView, ranges) {
  const full = ranges.solidInternalCount;
  const requested = uView[65];
  if ((uView[2] & (128 | 2 | 4)) !== 128 || requested > full || requested % 3 !== 0) return full;
  return requested;
}

// A revision replaces the same bounded vertex span through the lifetime
// of a topology. Old or malformed range descriptors use every vertex.
// The Omega producer owns deformation, ordering and units.
function s3dVertexPatch(app, state, mem) {
  const total = Number(app.mesh_verts_count(state)) >>> 0;
  const first = typeof app.mesh_vertex_first === 'function' ? Number(app.mesh_vertex_first(state)) : -1;
  const count = typeof app.mesh_vertex_count === 'function' ? Number(app.mesh_vertex_count(state)) : 0;
  const valid = Number.isInteger(first) && first >= 0 && Number.isInteger(count) && count > 0 && first + count <= total;
  const offset = valid ? first * 40 : 0;
  const size = 40 * (valid ? count : total);
  const src = (Number(app.mesh_verts_ptr(state)) >>> 0) + offset;
  return { offset, data: new Uint8Array(mem, src, size) };
}
// End s3dVertexPatch

// One-generation RGBA8 updates are optional. Validate the entire packet
// before issuing any writes. First draw, resize, skipped generations and
// older producers all take the complete-texture path.
function s3dPcbPatch(app, state, mem, width, height, previous, generation) {
  if (typeof app.mesh_pcb_patch !== 'function' || typeof app.mesh_pcb_tex_gen !== 'function' ||
      ((previous + 1) >>> 0) !== (generation >>> 0)) return null;
  const ptr = Number(app.mesh_pcb_patch(state, previous)) >>> 0;
  if (!ptr || ptr + 4 > mem.byteLength) return null;
  const view = new DataView(mem, ptr);
  const end = view.getUint32(0, true);
  const maxRects = 64;
  if (end <= 4 || end > view.byteLength || end > width * height * 4 + 4 + maxRects * 16) return null;
  const rects = [];
  let bottom = 0;
  for (let at = 4; at < end;) {
    if (at + 16 > end || rects.length === maxRects) return null;
    const x = view.getUint32(at, true), y = view.getUint32(at + 4, true);
    const w = view.getUint32(at + 8, true), h = view.getUint32(at + 12, true);
    at += 16;
    const bytes = w * h * 4;
    if (!w || !h || x + w > width || y < bottom || y + h > height || at + bytes > end) return null;
    rects.push({ x, y, w, h, pixels: new Uint8Array(mem, ptr + at, bytes) });
    at += bytes;
    bottom = y + h;
  }
  return rects;
}

function createScene3DWebGPU(device, format) {
  const module = device.createShaderModule({ code: s3dShader('sh-s3d-wgsl') });
  const shadowBgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
      { binding: 2, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } }
    ]
  });
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 2, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
      { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      { binding: 5, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
      { binding: 6, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
      { binding: 7, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      { binding: 8, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
      { binding: 9, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } }
    ]
  });
  const shadowLayout = device.createPipelineLayout({ bindGroupLayouts: [shadowBgl] });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
  const blendState = {
    color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
  };
  const shadowPipeline = device.createRenderPipeline({
    layout: shadowLayout,
    vertex: { module: module, entryPoint: 'vs_shadow' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less-equal', depthBias: 1, depthBiasSlopeScale: 1.5 },
    primitive: { topology: 'triangle-list', cullMode: 'none' }
  });
  const bgPipeline = device.createRenderPipeline({
    layout: layout,
    vertex: { module: module, entryPoint: 'vs_fullscreen' },
    fragment: { module: module, entryPoint: 'fs_bg', targets: [{ format: format }] },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'always' },
    primitive: { topology: 'triangle-list' },
    multisample: { count: 4 }
  });
  const opaquePipeline = device.createRenderPipeline({
    layout: layout,
    vertex: { module: module, entryPoint: 'vs_mesh' },
    fragment: { module: module, entryPoint: 'fs_opaque', targets: [{ format: format }] },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less-equal' },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    multisample: { count: 4 }
  });
  const decalPipeline = device.createRenderPipeline({
    layout: layout,
    vertex: { module: module, entryPoint: 'vs_mesh' },
    fragment: { module: module, entryPoint: 'fs_opaque', targets: [{ format: format }] },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less-equal', depthBias: -1, depthBiasSlopeScale: -1.5 },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    multisample: { count: 4 }
  });
  const transPipeline = device.createRenderPipeline({
    layout: layout,
    vertex: { module: module, entryPoint: 'vs_mesh' },
    fragment: { module: module, entryPoint: 'fs_translucent', targets: [{ format: format, blend: blendState }] },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less-equal' },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    multisample: { count: 4 }
  });

  const uniformBuf = device.createBuffer({ size: 320, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const partsBuf = device.createBuffer({ size: 10240, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  let vertCap = 4096;
  let vertBuf = device.createBuffer({ size: vertCap, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  let idxCap = 4096;
  let idxBuf = device.createBuffer({ size: idxCap, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
  let screenCap = 480 * 270 * 2;
  let screenBuf = device.createBuffer({ size: screenCap, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const dummyL2Buf = device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  let activeL2Buf = dummyL2Buf;
  let activeL2W = 0, activeL2H = 0, l2BgDirty = false;
  const uScratch = new Uint32Array(80);
  let pcbW = 1, pcbH = 1;
  let pcbTex = device.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  device.queue.writeTexture({ texture: pcbTex }, new Uint8Array([22, 94, 61, 255]), { bytesPerRow: 4, rowsPerImage: 1 }, { width: 1, height: 1 });
  const pcbSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
  let backdropW = 1, backdropH = 1, lastBackdropGen = -1;
  let backdropTex = device.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  device.queue.writeTexture({ texture: backdropTex }, new Uint8Array([11, 11, 33, 255]), { bytesPerRow: 4, rowsPerImage: 1 }, { width: 1, height: 1 });
  const backdropSampler = device.createSampler({ magFilter: 'nearest', minFilter: 'nearest', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
  const shadowTex = device.createTexture({ size: [1024, 1024], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
  let rtW = 1, rtH = 1;
  let msaaTex = device.createTexture({ size: [1, 1], sampleCount: 4, format: format, usage: GPUTextureUsage.RENDER_ATTACHMENT });
  let depthTex = device.createTexture({ size: [1, 1], sampleCount: 4, format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT });

  function makeShadowBG() {
    return device.createBindGroup({
      layout: shadowBgl,
      entries: [
        { binding: 0, resource: { buffer: vertBuf } },
        { binding: 1, resource: { buffer: uniformBuf } },
        { binding: 2, resource: { buffer: partsBuf } }
      ]
    });
  }
  function makeBG() {
    return device.createBindGroup({
      layout: bgl,
      entries: [
        { binding: 0, resource: { buffer: vertBuf } },
        { binding: 1, resource: { buffer: uniformBuf } },
        { binding: 2, resource: { buffer: partsBuf } },
        { binding: 3, resource: { buffer: screenBuf } },
        { binding: 4, resource: pcbTex.createView() },
        { binding: 5, resource: pcbSampler },
        { binding: 6, resource: shadowTex.createView() },
        { binding: 7, resource: backdropTex.createView() },
        { binding: 8, resource: backdropSampler },
        { binding: 9, resource: { buffer: activeL2Buf } }
      ]
    });
  }
  let shadowBindGroup = makeShadowBG();
  let bindGroup = makeBG();
  let lastGen = null, lastVertices = null, lastPcbGen = -1, pcbUploadedOnce = false;
  let cachedPart = readPrepartitionedRanges(uScratch, 0, 0, 0);

  return {
    isActive: function (app, state, mem) {
      return new Uint32Array(mem, Number(app.mesh_uniforms_ptr(state)), 1)[0] === 0x464d5348;
    },
    setScreenRgbaBuffer: function (buf, w, h) {
      const nextBuf = (buf && w > 0 && h > 0) ? buf : dummyL2Buf;
      if (nextBuf !== activeL2Buf) { activeL2Buf = nextBuf; l2BgDirty = true; }
      activeL2W = (buf && w > 0 && h > 0) ? (w >>> 0) : 0;
      activeL2H = (buf && w > 0 && h > 0) ? (h >>> 0) : 0;
    },
    resize: function (w, h) {
      const nw = Math.max(1, w), nh = Math.max(1, h);
      if (nw === rtW && nh === rtH) return;
      rtW = nw; rtH = nh;
      msaaTex.destroy(); depthTex.destroy();
      msaaTex = device.createTexture({ size: [rtW, rtH], sampleCount: 4, format: format, usage: GPUTextureUsage.RENDER_ATTACHMENT });
      depthTex = device.createTexture({ size: [rtW, rtH], sampleCount: 4, format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT });
    },
    destroy: function () {
      [uniformBuf, partsBuf, vertBuf, idxBuf, screenBuf, dummyL2Buf, pcbTex, backdropTex, shadowTex, msaaTex, depthTex].forEach(function (r) {
        try { r.destroy(); } catch (_) {}
      });
    },
    renderTo: function (encoder, targetTex, app, state, mem, dirtyMask, pW, pH) {
      if (pW !== rtW || pH !== rtH) this.resize(pW, pH);
      const uView = new Uint32Array(mem, Number(app.mesh_uniforms_ptr(state)), 80);
      uScratch.set(uView);
      uScratch[60] = activeL2W;
      uScratch[61] = activeL2H;
      device.queue.writeBuffer(uniformBuf, 0, uScratch);
      device.queue.writeBuffer(partsBuf, 0, new Uint8Array(mem, Number(app.mesh_parts_ptr(state)), 10240));
      const gen = typeof app.mesh_generation === 'function' ? Number(app.mesh_generation(state)) : 0;
      let bgDirty = l2BgDirty;
      l2BgDirty = false;
      const vertices = typeof app.mesh_vertex_revision === 'function' ? Number(app.mesh_vertex_revision(state)) : 0;
      if (gen !== lastGen) {
        const vCount = Number(app.mesh_verts_count(state));
        const vBytes = Math.max(40, vCount * 40);
        if (vBytes > vertCap) {
          vertBuf.destroy();
          vertCap = Math.max(vBytes, vertCap * 2);
          vertBuf = device.createBuffer({ size: vertCap, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
          bgDirty = true;
        }
        if (vCount > 0) device.queue.writeBuffer(vertBuf, 0, new Uint8Array(mem, Number(app.mesh_verts_ptr(state)), vCount * 40));
        const rawOp = Number(app.mesh_opaque_count(state));
        const rawXr = Number(app.mesh_xray_count(state));
        const rawTr = Number(app.mesh_trans_count(state));
        cachedPart = readPrepartitionedRanges(uView, rawOp, rawXr, rawTr);
        const totalIdx = rawOp + rawXr + rawTr;
        const iBytes = Math.max(4, totalIdx * 4);
        if (iBytes > idxCap) {
          idxBuf.destroy();
          idxCap = Math.max(iBytes, idxCap * 2);
          idxBuf = device.createBuffer({ size: idxCap, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
        }
        if (totalIdx > 0) device.queue.writeBuffer(idxBuf, 0, new Uint32Array(mem, Number(app.mesh_indices_ptr(state)), totalIdx));
        lastGen = gen;
        lastVertices = vertices;
      } else if (vertices !== lastVertices) {
        const patch = s3dVertexPatch(app, state, mem);
        device.queue.writeBuffer(vertBuf, patch.offset, patch.data);
        lastVertices = vertices;
      }
      if (typeof app.mesh_pcb_tex_ptr === 'function' && typeof app.mesh_pcb_tex_w === 'function' && typeof app.mesh_pcb_tex_h === 'function') {
        const pw = Number(app.mesh_pcb_tex_w(state)), ph = Number(app.mesh_pcb_tex_h(state));
        const pGen = typeof app.mesh_pcb_tex_gen === 'function' ? Number(app.mesh_pcb_tex_gen(state)) : lastGen;
        const resize = pw !== pcbW || ph !== pcbH;
        if (pw > 0 && ph > 0 && (resize || !pcbUploadedOnce || pGen !== lastPcbGen)) {
          const rects = !resize && pcbUploadedOnce && s3dPcbPatch(app, state, mem, pw, ph, lastPcbGen, pGen);
          if (resize) {
            pcbTex.destroy(); pcbW = pw; pcbH = ph;
            pcbTex = device.createTexture({ size: [pcbW, pcbH], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
            bgDirty = true;
          }
          if (rects) {
            for (const r of rects) {
              device.queue.writeTexture({ texture: pcbTex, origin: [r.x, r.y] }, r.pixels,
                { bytesPerRow: r.w * 4 }, { width: r.w, height: r.h });
            }
          } else {
            device.queue.writeTexture({ texture: pcbTex }, new Uint8Array(mem, Number(app.mesh_pcb_tex_ptr(state)), pcbW * pcbH * 4),
              { bytesPerRow: pcbW * 4 }, { width: pcbW, height: pcbH });
          }
          lastPcbGen = pGen; pcbUploadedOnce = true;
        }
      }
      if (typeof app.backdrop_ptr === 'function' && typeof app.backdrop_w === 'function' && typeof app.backdrop_h === 'function') {
        const bw = Number(app.backdrop_w(state)), bh = Number(app.backdrop_h(state));
        const bGen = typeof app.backdrop_gen === 'function' ? Number(app.backdrop_gen(state)) : 0;
        if (bw > 1 && bh > 1 && bGen > 0) {
          if (bw !== backdropW || bh !== backdropH) {
            backdropTex.destroy(); backdropW = bw; backdropH = bh;
            backdropTex = device.createTexture({ size: [backdropW, backdropH], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
            bgDirty = true; lastBackdropGen = -1;
          }
          if (bGen !== lastBackdropGen) {
            device.queue.writeTexture({ texture: backdropTex }, new Uint8Array(mem, Number(app.backdrop_ptr(state)), backdropW * backdropH * 4), { bytesPerRow: backdropW * 4, rowsPerImage: backdropH }, { width: backdropW, height: backdropH });
            lastBackdropGen = bGen;
          }
        } else if (backdropW !== 1 || backdropH !== 1) {
          backdropTex.destroy(); backdropW = 1; backdropH = 1;
          backdropTex = device.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
          bgDirty = true; lastBackdropGen = 0;
        }
      }
      if (activeL2W === 0 && typeof app.gpu_screen_ptr === 'function' && typeof app.gpu_screen_len === 'function') {
        const rawLen = Number(app.gpu_screen_len(state));
        if (rawLen > 0) {
          const sw = uView[40] || 240, sh = uView[41] || 160;
          const pixCount = sw * sh;
          const uploadBytes = (pixCount > 0 && rawLen === pixCount) ? (pixCount * 2) : rawLen;
          const aligned = (uploadBytes + 3) & ~3;
          if (aligned > screenCap) {
            screenBuf.destroy(); screenCap = aligned;
            screenBuf = device.createBuffer({ size: screenCap, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
            bgDirty = true;
          }
          device.queue.writeBuffer(screenBuf, 0, new Uint8Array(mem, Number(app.gpu_screen_ptr(state)), uploadBytes));
        }
      }
      if (bgDirty) { shadowBindGroup = makeShadowBG(); bindGroup = makeBG(); }
      const xrayOn = (uView[2] & 2) !== 0;
      const shadowsOn = (uView[2] & 32) !== 0;
      const internalColor = s3dInternalColorCount(uView, cachedPart);
      const hasSolidDraw = cachedPart.solidInternalCount > 0 || (!xrayOn && cachedPart.solidShellCount > 0);
      const decalDraw = xrayOn ? cachedPart.decalInternalCount : (cachedPart.decalInternalCount + cachedPart.decalShellCount);
      const trFirst = xrayOn ? cachedPart.solidShellOff : cachedPart.glacierShellOff;
      const trDraw = xrayOn
        ? (cachedPart.solidShellCount + cachedPart.glacierShellCount + cachedPart.transOtherCount)
        : (cachedPart.glacierShellCount + cachedPart.transOtherCount);
      if (shadowsOn && hasSolidDraw) {
        const spass = encoder.beginRenderPass({
          colorAttachments: [],
          depthStencilAttachment: { view: shadowTex.createView(), depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store' }
        });
        spass.setPipeline(shadowPipeline); spass.setBindGroup(0, shadowBindGroup); spass.setIndexBuffer(idxBuf, 'uint32');
        if (cachedPart.solidInternalCount > 0) spass.drawIndexed(cachedPart.solidInternalCount, 1, cachedPart.solidInternalOff, 0, 0);
        if (!xrayOn && cachedPart.solidShellCount > 0) spass.drawIndexed(cachedPart.solidShellCount, 1, cachedPart.solidShellOff, 0, 0);
        spass.end();
      }
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: msaaTex.createView(), resolveTarget: targetTex.createView(), loadOp: 'clear', clearValue: { r: 0.051, g: 0.063, b: 0.086, a: 1.0 }, storeOp: 'discard' }],
        depthStencilAttachment: { view: depthTex.createView(), depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'discard' }
      });
      pass.setPipeline(bgPipeline); pass.setBindGroup(0, bindGroup); pass.draw(3, 1, 0, 0);
      if (hasSolidDraw) {
        pass.setPipeline(opaquePipeline); pass.setBindGroup(0, bindGroup); pass.setIndexBuffer(idxBuf, 'uint32');
        if (internalColor > 0) pass.drawIndexed(internalColor, 1, cachedPart.solidInternalOff, 0, 0);
        if (!xrayOn && cachedPart.solidShellCount > 0) pass.drawIndexed(cachedPart.solidShellCount, 1, cachedPart.solidShellOff, 0, 0);
      }
      if (decalDraw > 0) {
        pass.setPipeline(decalPipeline); pass.setBindGroup(0, bindGroup); pass.setIndexBuffer(idxBuf, 'uint32');
        pass.drawIndexed(decalDraw, 1, cachedPart.decalInternalOff, 0, 0);
      }
      if (trDraw > 0) {
        pass.setPipeline(transPipeline); pass.setBindGroup(0, bindGroup); pass.setIndexBuffer(idxBuf, 'uint32');
        pass.drawIndexed(trDraw, 1, trFirst, 0, 0);
      }
      pass.end();
    }
  };
}

function createScene3DWebGL2(gl) {
  function makeProg(vsSrc, fsSrc) {
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, vsSrc); gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) { console.error('3D VS:', gl.getShaderInfoLog(vs)); return null; }
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, fsSrc); gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) { console.error('3D FS:', gl.getShaderInfoLog(fs)); return null; }
    const p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error('3D link:', gl.getProgramInfoLog(p)); return null; }
    return p;
  }
  const vsMesh = s3dShader('sh-s3d-vs-mesh');
  const shadowProg = makeProg(s3dShader('sh-s3d-vs-shadow'), s3dShader('sh-s3d-fs-shadow'));
  const bgProg = makeProg(s3dShader('sh-s3d-vs-full'), s3dShader('sh-s3d-fs-bg'));
  const opProg = makeProg(vsMesh, s3dShader('sh-s3d-fs-opaque'));
  const trProg = makeProg(vsMesh, s3dShader('sh-s3d-fs-trans'));
  if (!shadowProg || !bgProg || !opProg || !trProg) return null;

  [shadowProg, bgProg, opProg, trProg].forEach(function (pr) {
    const ub = gl.getUniformBlockIndex(pr, 'UniformsUBO');
    if (ub !== gl.INVALID_INDEX) gl.uniformBlockBinding(pr, ub, 0);
  });
  [shadowProg, opProg, trProg].forEach(function (pr) {
    const pb = gl.getUniformBlockIndex(pr, 'PartsUBO');
    if (pb !== gl.INVALID_INDEX) gl.uniformBlockBinding(pr, pb, 1);
  });
  gl.useProgram(bgProg); gl.uniform1i(gl.getUniformLocation(bgProg, 'u_backdrop_tex'), 4);
  [opProg, trProg].forEach(function (pr) {
    gl.useProgram(pr);
    gl.uniform1i(gl.getUniformLocation(pr, 'u_lcd_tex'), 0);
    gl.uniform1i(gl.getUniformLocation(pr, 'u_pcb_tex'), 2);
    gl.uniform1i(gl.getUniformLocation(pr, 'u_shadow_tex'), 3);
  });

  const uniformBuf = gl.createBuffer();
  gl.bindBuffer(gl.UNIFORM_BUFFER, uniformBuf);
  gl.bufferData(gl.UNIFORM_BUFFER, 320, gl.DYNAMIC_DRAW);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, uniformBuf);
  const partsBuf = gl.createBuffer();
  gl.bindBuffer(gl.UNIFORM_BUFFER, partsBuf);
  gl.bufferData(gl.UNIFORM_BUFFER, 10240, gl.DYNAMIC_DRAW);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, partsBuf);

  const emptyVao = gl.createVertexArray();
  const meshVao = gl.createVertexArray();
  const vertBuf = gl.createBuffer();
  const idxBuf = gl.createBuffer();
  gl.bindVertexArray(meshVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vertBuf);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 40, 24);
  gl.enableVertexAttribArray(3); gl.vertexAttribIPointer(3, 1, gl.UNSIGNED_INT, 40, 32);
  gl.enableVertexAttribArray(4); gl.vertexAttribIPointer(4, 1, gl.UNSIGNED_INT, 40, 36);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
  gl.bindVertexArray(null);

  const lcdTex = gl.createTexture();
  let lcdW = 240, lcdH = 160;
  let lcdRgba = new Uint8Array(lcdW * lcdH * 4);
  const uScratchGl = new Uint32Array(80);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, lcdTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, lcdW, lcdH, 0, gl.RGBA, gl.UNSIGNED_BYTE, lcdRgba);
  gl.generateMipmap(gl.TEXTURE_2D);

  const pcbTex = gl.createTexture();
  let pcbW = 1, pcbH = 1;
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, pcbTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([22, 94, 61, 255]));

  const backdropTex = gl.createTexture();
  let backdropW = 1, backdropH = 1, lastBackdropGen = -1;
  gl.activeTexture(gl.TEXTURE4);
  gl.bindTexture(gl.TEXTURE_2D, backdropTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([11, 11, 33, 255]));

  const shadowTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 1024, 1024, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);

  const shadowFbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
  gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  const shadowFboOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const msaaSamples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 4);
  const msaaFbo = gl.createFramebuffer();
  const msaaColorRb = gl.createRenderbuffer();
  const msaaDepthRb = gl.createRenderbuffer();
  const fallbackDepthRb = gl.createRenderbuffer();
  let rtW = 0, rtH = 0, msaaOk = false;

  function allocTargets(w, h) {
    rtW = Math.max(1, w); rtH = Math.max(1, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, fallbackDepthRb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, rtW, rtH);
    if (msaaSamples <= 1) { msaaOk = false; return; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaaFbo);
    gl.bindRenderbuffer(gl.RENDERBUFFER, msaaColorRb);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, msaaSamples, gl.RGBA8, rtW, rtH);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, msaaColorRb);
    gl.bindRenderbuffer(gl.RENDERBUFFER, msaaDepthRb);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, msaaSamples, gl.DEPTH_COMPONENT24, rtW, rtH);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, msaaDepthRb);
    msaaOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  let lastGen = null, lastVertices = null, lastPcbGen = -1, pcbUploadedOnce = false;
  let cachedPart = readPrepartitionedRanges(uScratchGl, 0, 0, 0);

  return {
    isActive: function (app, state, mem) {
      return new Uint32Array(mem, Number(app.mesh_uniforms_ptr(state)), 1)[0] === 0x464d5348;
    },
    resize: function (w, h) { if (w !== rtW || h !== rtH) allocTargets(w, h); },
    renderTo: function (targetFbo, app, state, mem, dirtyMask, w, h) {
      if (w !== rtW || h !== rtH) allocTargets(w, h);
      const uView = new Uint32Array(mem, Number(app.mesh_uniforms_ptr(state)), 80);
      uScratchGl.set(uView);
      let rgbaPtr = 0, rgbaW = 0, rgbaH = 0;
      if (typeof app.gpu_screen_rgba_ptr === 'function' && typeof app.gpu_screen_rgba_w === 'function' && typeof app.gpu_screen_rgba_h === 'function') {
        rgbaPtr = Number(app.gpu_screen_rgba_ptr(state));
        if (rgbaPtr > 0) {
          rgbaW = Math.max(1, Number(app.gpu_screen_rgba_w(state)));
          rgbaH = Math.max(1, Number(app.gpu_screen_rgba_h(state)));
          uScratchGl[40] = rgbaW; uScratchGl[41] = rgbaH;
        }
      }
      gl.bindBuffer(gl.UNIFORM_BUFFER, uniformBuf); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, uScratchGl);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, uniformBuf);
      gl.bindBuffer(gl.UNIFORM_BUFFER, partsBuf); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, new Uint8Array(mem, Number(app.mesh_parts_ptr(state)), 10240));
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, partsBuf);

      const gen = typeof app.mesh_generation === 'function' ? Number(app.mesh_generation(state)) : 0;
      const vertices = typeof app.mesh_vertex_revision === 'function' ? Number(app.mesh_vertex_revision(state)) : 0;
      if (gen !== lastGen) {
        const vCount = Number(app.mesh_verts_count(state));
        const rawOp = Number(app.mesh_opaque_count(state));
        const rawXr = Number(app.mesh_xray_count(state));
        const rawTr = Number(app.mesh_trans_count(state));
        const totalIdx = rawOp + rawXr + rawTr;
        cachedPart = readPrepartitionedRanges(uView, rawOp, rawXr, rawTr);
        gl.bindVertexArray(meshVao);
        if (vCount > 0) {
          gl.bindBuffer(gl.ARRAY_BUFFER, vertBuf);
          gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(mem, Number(app.mesh_verts_ptr(state)), vCount * 40), gl.STATIC_DRAW);
        }
        if (totalIdx > 0) {
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(mem, Number(app.mesh_indices_ptr(state)), totalIdx), gl.STATIC_DRAW);
        }
        gl.bindVertexArray(null);
        lastGen = gen;
        lastVertices = vertices;
      } else if (vertices !== lastVertices) {
        const patch = s3dVertexPatch(app, state, mem);
        gl.bindBuffer(gl.ARRAY_BUFFER, vertBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, patch.offset, patch.data);
        lastVertices = vertices;
      }

      if (typeof app.mesh_pcb_tex_ptr === 'function' && typeof app.mesh_pcb_tex_w === 'function' && typeof app.mesh_pcb_tex_h === 'function') {
        const pw = Number(app.mesh_pcb_tex_w(state)), ph = Number(app.mesh_pcb_tex_h(state));
        const pGen = typeof app.mesh_pcb_tex_gen === 'function' ? Number(app.mesh_pcb_tex_gen(state)) : lastGen;
        const resize = pw !== pcbW || ph !== pcbH;
        if (pw > 0 && ph > 0 && (resize || !pcbUploadedOnce || pGen !== lastPcbGen)) {
          const rects = !resize && pcbUploadedOnce && s3dPcbPatch(app, state, mem, pw, ph, lastPcbGen, pGen);
          gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, pcbTex);
          if (rects) {
            for (const r of rects) {
              gl.texSubImage2D(gl.TEXTURE_2D, 0, r.x, r.y, r.w, r.h, gl.RGBA, gl.UNSIGNED_BYTE, r.pixels);
            }
          } else {
            const pcbBytes = new Uint8Array(mem, Number(app.mesh_pcb_tex_ptr(state)), pw * ph * 4);
            if (resize) {
              pcbW = pw; pcbH = ph;
              gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, pcbW, pcbH, 0, gl.RGBA, gl.UNSIGNED_BYTE, pcbBytes);
            } else {
              gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, pcbW, pcbH, gl.RGBA, gl.UNSIGNED_BYTE, pcbBytes);
            }
          }
          lastPcbGen = pGen; pcbUploadedOnce = true;
        }
      }

      if (typeof app.backdrop_ptr === 'function' && typeof app.backdrop_w === 'function' && typeof app.backdrop_h === 'function') {
        const bw = Number(app.backdrop_w(state)), bh = Number(app.backdrop_h(state));
        const bGen = typeof app.backdrop_gen === 'function' ? Number(app.backdrop_gen(state)) : 0;
        gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, backdropTex);
        if (bw > 1 && bh > 1 && bGen > 0) {
          if (bw !== backdropW || bh !== backdropH) {
            backdropW = bw; backdropH = bh;
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, backdropW, backdropH, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(mem, Number(app.backdrop_ptr(state)), backdropW * backdropH * 4));
            lastBackdropGen = bGen;
          } else if (bGen !== lastBackdropGen) {
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, backdropW, backdropH, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(mem, Number(app.backdrop_ptr(state)), backdropW * backdropH * 4));
            lastBackdropGen = bGen;
          }
        } else if (backdropW !== 1 || backdropH !== 1) {
          backdropW = 1; backdropH = 1; lastBackdropGen = 0;
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([11, 11, 33, 255]));
        }
      }

      if (rgbaPtr > 0) {
        const srcRgba = new Uint8Array(mem, rgbaPtr, rgbaW * rgbaH * 4);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, lcdTex);
        if (rgbaW !== lcdW || rgbaH !== lcdH) {
          lcdW = rgbaW; lcdH = rgbaH;
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, lcdW, lcdH, 0, gl.RGBA, gl.UNSIGNED_BYTE, srcRgba);
        } else {
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, lcdW, lcdH, gl.RGBA, gl.UNSIGNED_BYTE, srcRgba);
        }
        gl.generateMipmap(gl.TEXTURE_2D);
      } else if (typeof app.gpu_screen_ptr === 'function' && typeof app.gpu_screen_len === 'function') {
        const sw = uView[40] || 240, sh = uView[41] || 160;
        const pixCount = sw * sh;
        const rawLen = Number(app.gpu_screen_len(state));
        const uploadBytes = (pixCount > 0 && rawLen === pixCount) ? (pixCount * 2) : rawLen;
        if (pixCount > 0 && uploadBytes >= pixCount * 2) {
          if (sw !== lcdW || sh !== lcdH) {
            lcdW = sw; lcdH = sh; lcdRgba = new Uint8Array(pixCount * 4);
            gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, lcdTex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, lcdW, lcdH, 0, gl.RGBA, gl.UNSIGNED_BYTE, lcdRgba);
          }
          const src16 = new Uint16Array(mem, Number(app.gpu_screen_ptr(state)), pixCount);
          for (let i = 0, o = 0; i < pixCount; i++, o += 4) {
            const p = src16[i], r5 = p & 31, g5 = (p >> 5) & 31, b5 = (p >> 10) & 31;
            lcdRgba[o] = (r5 << 3) | (r5 >> 2); lcdRgba[o + 1] = (g5 << 3) | (g5 >> 2); lcdRgba[o + 2] = (b5 << 3) | (b5 >> 2); lcdRgba[o + 3] = 255;
          }
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, lcdTex);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, lcdW, lcdH, gl.RGBA, gl.UNSIGNED_BYTE, lcdRgba);
          gl.generateMipmap(gl.TEXTURE_2D);
        }
      }

      const xrayOn = (uView[2] & 2) !== 0;
      const shadowsOn = (uView[2] & 32) !== 0;
      const internalColor = s3dInternalColorCount(uView, cachedPart);
      const hasSolidDraw = cachedPart.solidInternalCount > 0 || (!xrayOn && cachedPart.solidShellCount > 0);
      const decalDraw = xrayOn ? cachedPart.decalInternalCount : (cachedPart.decalInternalCount + cachedPart.decalShellCount);
      const trFirst = xrayOn ? cachedPart.solidShellOff : cachedPart.glacierShellOff;
      const trDraw = xrayOn
        ? (cachedPart.solidShellCount + cachedPart.glacierShellCount + cachedPart.transOtherCount)
        : (cachedPart.glacierShellCount + cachedPart.transOtherCount);

      if (shadowFboOk && shadowsOn && hasSolidDraw) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo); gl.viewport(0, 0, 1024, 1024);
        gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
        gl.clearDepth(1.0); gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 1.0);
        gl.useProgram(shadowProg); gl.bindVertexArray(meshVao);
        if (cachedPart.solidInternalCount > 0) gl.drawElements(gl.TRIANGLES, cachedPart.solidInternalCount, gl.UNSIGNED_INT, cachedPart.solidInternalOff * 4);
        if (!xrayOn && cachedPart.solidShellCount > 0) gl.drawElements(gl.TRIANGLES, cachedPart.solidShellCount, gl.UNSIGNED_INT, cachedPart.solidShellOff * 4);
        gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindVertexArray(null);
      }

      if (msaaOk) { gl.bindFramebuffer(gl.FRAMEBUFFER, msaaFbo); }
      else { gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, fallbackDepthRb); }
      gl.viewport(0, 0, rtW, rtH); gl.disable(gl.CULL_FACE); gl.depthMask(true);
      gl.clearColor(0.051, 0.063, 0.086, 1.0); gl.clearDepth(1.0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, backdropTex);
      gl.useProgram(bgProg); gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, lcdTex);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, pcbTex);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      gl.bindVertexArray(meshVao); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      if (hasSolidDraw || decalDraw > 0) {
        gl.depthMask(true); gl.disable(gl.BLEND); gl.useProgram(opProg);
        if (hasSolidDraw) {
          gl.disable(gl.POLYGON_OFFSET_FILL);
          if (internalColor > 0) gl.drawElements(gl.TRIANGLES, internalColor, gl.UNSIGNED_INT, cachedPart.solidInternalOff * 4);
          if (!xrayOn && cachedPart.solidShellCount > 0) gl.drawElements(gl.TRIANGLES, cachedPart.solidShellCount, gl.UNSIGNED_INT, cachedPart.solidShellOff * 4);
        }
        if (decalDraw > 0) {
          gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1.5, -1.0);
          gl.drawElements(gl.TRIANGLES, decalDraw, gl.UNSIGNED_INT, cachedPart.decalInternalOff * 4);
          gl.disable(gl.POLYGON_OFFSET_FILL);
        }
      }
      if (trDraw > 0) {
        gl.depthMask(false); gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(trProg);
        gl.drawElements(gl.TRIANGLES, trDraw, gl.UNSIGNED_INT, trFirst * 4);
      }
      gl.bindVertexArray(null); gl.disable(gl.DEPTH_TEST); gl.depthMask(true);
      if (msaaOk) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaaFbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targetFbo);
        gl.blitFramebuffer(0, 0, rtW, rtH, 0, 0, rtW, rtH, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  };
}
