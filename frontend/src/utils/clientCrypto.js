/**
 * Browser-side Web Crypto API utilities.
 * Keeps raw salts, credential secrets, and ECDSA signing keys strictly on the user's device.
 */

export async function sha256File(file) {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function sha256StringToField(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  // Fit comfortably within BN128 scalar field (< 2^248) by taking top 30 bytes
  const slice = new Uint8Array(digest).slice(0, 30);
  let hex = '';
  for (const b of slice) {
    hex += b.toString(16).padStart(2, '0');
  }
  return BigInt(`0x${hex || '0'}`).toString();
}

export function generateRandomFieldSalt() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let hex = '';
  for (const b of bytes) {
    hex += b.toString(16).padStart(2, '0');
  }
  return BigInt(`0x${hex}`).toString();
}

export async function generateClientKeyPair() {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'ECDSA',
      namedCurve: 'P-256',
    },
    true,
    ['sign', 'verify']
  );

  const publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const privateJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  localStorage.setItem('zkvault_client_private_jwk', JSON.stringify(privateJwk));
  localStorage.setItem('zkvault_client_public_jwk', JSON.stringify(publicJwk));
  return { publicJwk, privateJwk };
}

export function getStoredClientPublicKey() {
  try {
    const raw = localStorage.getItem('zkvault_client_public_jwk');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Persists user's private ZK witness secrets locally per commitment so raw PII/salts
 * do not need to be re-entered or transmitted during proof generation.
 */
export function saveLocalCredentialSecrets(commitment, secretBundle) {
  const existing = getLocalCredentialSecretsMap();
  existing[commitment] = {
    ...secretBundle,
    savedAt: new Date().toISOString(),
  };
  localStorage.setItem('zkvault_local_secrets', JSON.stringify(existing));
}

export function getLocalCredentialSecretsMap() {
  try {
    const raw = localStorage.getItem('zkvault_local_secrets');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}
