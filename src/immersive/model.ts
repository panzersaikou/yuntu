let source: Promise<ArrayBuffer> | undefined;
let unpacking: Promise<ArrayBuffer> | undefined;
const length = 50_579_724;

async function read() {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 40_000);
  try {
    const response = await fetch("/airport.bin", {
      signal: controller.signal,
    });
    if (!response.ok) throw Error("T2 model unavailable");
    return await response.arrayBuffer();
  } finally {
    window.clearTimeout(timeout);
  }
}

async function load() {
  // Retain only the 7 MB gzip between views. Hosts which serve it with a
  // Content-Encoding header may already have decompressed the response.
  const bytes = await (source ??= read());
  let glb = bytes;
  if (new DataView(bytes).getUint16(0) === 0x1f8b) {
    if (typeof DecompressionStream === "function") {
      const stream = new Blob([bytes])
        .stream()
        .pipeThrough(new DecompressionStream("gzip"));
      glb = await new Response(stream).arrayBuffer();
    } else {
      // Older WKWebViews lack DecompressionStream. Reuse Three's decoder.
      const { gunzipSync } = await import("three/addons/libs/fflate.module.js");
      const out = new Uint8Array(length);
      gunzipSync(new Uint8Array(bytes), { out });
      glb = out.buffer;
    }
  } else {
    source = undefined;
  }
  const header = new DataView(glb);
  if (
    glb.byteLength !== length ||
    header.getUint32(0) !== 0x676c5446 ||
    header.getUint32(4, true) !== 2 ||
    header.getUint32(8, true) !== length
  )
    throw Error("Unexpected T2 model format or version");
  return glb;
}

export function getModel() {
  return (unpacking ??= load()
    .catch((error) => {
      source = undefined;
      throw error;
    })
    .finally(() => {
      unpacking = undefined;
    }));
}
