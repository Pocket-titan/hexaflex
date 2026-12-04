/**
 * Light obfuscation for values that must ship in the public bundle (TURN credentials).
 *
 * This is NOT security: anyone running the page can recover the values (DevTools,
 * chrome://webrtc-internals). It only keeps them from sitting in the JS as plain text, where naive
 * scrapers that grep bundles for "turn:" URLs and credentials would find them. The key is random per
 * build, so the blob changes on every build.
 *
 * Format: base64(key) + "." + base64(utf8(json) XOR key)
 */

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (b64: string) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));

const xor = (data: Uint8Array, key: Uint8Array) => data.map((b, i) => b ^ (key[i % key.length] ?? 0));

export function obfuscate(value: unknown): string {
  const key = crypto.getRandomValues(new Uint8Array(16));
  const data = new TextEncoder().encode(JSON.stringify(value));
  return `${toBase64(key)}.${toBase64(xor(data, key))}`;
}

export function deobfuscate<T>(blob: string): T | undefined {
  try {
    const [k, d] = blob.split('.');
    if (!k || !d) return undefined;
    return JSON.parse(new TextDecoder().decode(xor(fromBase64(d), fromBase64(k)))) as T;
  } catch {
    return undefined;
  }
}
