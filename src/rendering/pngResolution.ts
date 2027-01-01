const PNG_SIGNATURE_LENGTH = 8;
/** Every chunk has its length, type and checksum (4 bytes each) in addition to its data */
const CHUNK_OVERHEAD = 12;
const METERS_PER_INCH = 0.0254;

/**
 * Calculate the CRC-32 checksum, as used in PNG files
 */
export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createResolutionChunk(dpi: number): Uint8Array<ArrayBuffer> {
  const chunk = new Uint8Array(CHUNK_OVERHEAD + 9);
  const view = new DataView(chunk.buffer);
  const pixelsPerMeter = Math.round(dpi / METERS_PER_INCH);
  view.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  view.setUint32(8, pixelsPerMeter);
  view.setUint32(12, pixelsPerMeter);
  chunk[16] = 1; // the unit is meters
  view.setUint32(17, crc32(chunk.subarray(4, 17)));
  return chunk;
}

/**
 * Store the resolution in a PNG file, so that other programs show it at its physical size.
 * Replaces the resolution that the file has already, if any.
 *
 * @param png - The content of the PNG file
 * @param dpi - The resolution in pixels per inch
 */
export function setPngResolution(
  png: Uint8Array<ArrayBuffer>,
  dpi: number
): Uint8Array<ArrayBuffer> {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const parts = [png.subarray(0, PNG_SIGNATURE_LENGTH)];
  let position = PNG_SIGNATURE_LENGTH;
  while (position + CHUNK_OVERHEAD <= png.length) {
    const end = position + CHUNK_OVERHEAD + view.getUint32(position);
    const type = String.fromCharCode(...png.subarray(position + 4, position + 8));
    if (type !== "pHYs") {
      parts.push(png.subarray(position, end));
    }
    if (type === "IHDR") {
      // It has to come before the image data
      parts.push(createResolutionChunk(dpi));
    }
    position = end;
  }

  const result = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let offset = 0;
  parts.forEach((part) => {
    result.set(part, offset);
    offset += part.length;
  });
  return result;
}
