/**
 * Cryptographic salted SHA-256 hashing for per-stall Owner & Staff PINs/passwords.
 * Never stores or compares plaintext passcodes in Firestore.
 */
export async function hashSecretPin(pin: string): Promise<string> {
  const clean = pin.trim();
  const saltBytes = new Uint8Array(8);
  crypto.getRandomValues(saltBytes);
  const salt = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const data = new TextEncoder().encode(`${salt}:${clean}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  return `${salt}:${hex}`;
}

export async function verifySecretPin(
  pin: string,
  storedHash: string
): Promise<boolean> {
  const clean = pin.trim();
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const data = new TextEncoder().encode(`${salt}:${clean}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  if (hex.length !== expectedHex.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) {
    diff |= hex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
  }
  return diff === 0;
}
