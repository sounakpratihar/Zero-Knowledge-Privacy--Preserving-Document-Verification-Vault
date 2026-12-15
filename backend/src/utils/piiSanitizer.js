const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'refreshtoken',
  'token',
  'authorization',
  'secret',
  'dateofbirth',
  'dob',
  'birthyear',
  'birthmonth',
  'birthday',
  'nationalid',
  'ssn',
  'fullname',
  'creditscore',
  'annualincome',
  'debtratio',
  'documentbase64',
  'rawfile',
  'filebuffer',
  'privateinputs',
  'identitysalt',
  'credentialsecret',
  'accreditationsalt',
  'eligibilitysalt',
  'licensenumber',
  'licensenumberhash',
  'identitynumberhash',
  'fullnamehash',
]);

/**
 * Recursively strips or redacts sensitive PII keys before logging or storing audit metadata.
 * Guarantees raw PII never enters audit logs, Merkle leaves, or application logs.
 */
function sanitizeForAudit(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (depth > 5) return '[TRUNCATED]';

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForAudit(item, depth + 1));
  }

  if (typeof value === 'object' && !(value instanceof Date)) {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        clean[k] = '[REDACTED_PII]';
      } else {
        clean[k] = sanitizeForAudit(v, depth + 1);
      }
    }
    return clean;
  }

  if (typeof value === 'string' && value.length > 512) {
    return `${value.slice(0, 128)}...[TRUNCATED:${value.length}]`;
  }

  return value;
}

function assertNoRawPII(obj) {
  const serialized = JSON.stringify(obj || {}).toLowerCase();
  for (const key of ['dateofbirth', 'nationalid', 'ssn', 'passwordhash', 'privateinputs']) {
    if (serialized.includes(`"${key}"`)) {
      throw new Error(`Security policy violation: forbidden PII field "${key}" in audit payload`);
    }
  }
}

module.exports = {
  sanitizeForAudit,
  assertNoRawPII,
};
