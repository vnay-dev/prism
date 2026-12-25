/**
 * Caps for ZIP packing and service-worker byte downloads.
 */

export const MAX_ASSET_BYTES = 8 * 1024 * 1024;
export const MAX_ZIP_TOTAL_BYTES = 32 * 1024 * 1024;
export const MAX_DOWNLOAD_BASE64_CHARS = 48_000_000;
export const ASSET_FETCH_TIMEOUT_MS = 15_000;

/**
 * Approximate decoded size of a base64 payload without allocating the bytes.
 * @param {unknown} base64
 * @returns {number}
 */
export function estimateBase64Bytes(base64) {
  if (typeof base64 !== "string" || !base64.length) return 0;
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

/**
 * @param {unknown} bytes
 * @returns {number}
 */
export function estimateDownloadPayloadBytes(bytes) {
  if (typeof bytes === "string") return estimateBase64Bytes(bytes);
  if (bytes instanceof ArrayBuffer) return bytes.byteLength;
  if (ArrayBuffer.isView(bytes)) return bytes.byteLength;
  if (Array.isArray(bytes)) return bytes.length;
  return Number.POSITIVE_INFINITY;
}
