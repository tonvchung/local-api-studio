import { clone } from './utils.js';

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export async function serializeResponse(response) {
  if (!response) return null;
  const stored = clone({ ...response, blob: undefined, previewUrl: undefined });
  if (!response.isText && response.blob) {
    stored.binaryBase64 = bytesToBase64(new Uint8Array(await response.blob.arrayBuffer()));
  }
  return stored;
}

export function deserializeResponse(stored) {
  if (!stored) return null;
  const response = clone(stored);
  if (response.binaryBase64) {
    response.blob = new Blob([base64ToBytes(response.binaryBase64)], { type: response.contentType || 'application/octet-stream' });
    delete response.binaryBase64;
  } else {
    response.blob = new Blob([response.body || ''], { type: response.contentType || 'text/plain' });
  }
  return response;
}
