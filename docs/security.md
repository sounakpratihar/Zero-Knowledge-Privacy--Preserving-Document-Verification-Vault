# Security Architecture & Known Limitations

## 1. Zero-PII Exposure Guarantees
- **Browser Web Worker Proving**: Private witnesses (date of birth, national ID hashes, credit score, annual income, salts) remain inside the browser and are evaluated locally inside `frontend/src/workers/zkProof.worker.js` using `snarkjs` WebAssembly. Only the Groth16 proof and public signals are transmitted to `/api/proofs/verify`.
- **Original Document Isolation**: Organizations can verify ZK proofs and inspect non-PII commitment/digest metadata, but `GET /api/vault/:id/download` strictly rejects any caller other than the document owner (`403 Forbidden`).
- **Sanitized Audit Logs**: `backend/src/utils/piiSanitizer.js` strips sensitive keys (`dateOfBirth`, `nationalId`, `passwordHash`, `privateInputs`, etc.) and asserts zero raw PII before writing any Merkle audit leaf.

## 2. MongoDB CSFLE & External KMS Architecture
- **Explicit CSFLE**: Uses `mongodb` + `mongodb-client-encryption` (`ClientEncryption`) with `AEAD_AES_256_CBC_HMAC_SHA_512-Random` and `-Deterministic`.
- **KMS Custody Options**:
  - `KMS_PROVIDER=aws`: Uses AWS KMS Customer Master Key (`AWS_KMS_KEY_ARN`) via IAM credentials in environment variables.
  - `KMS_PROVIDER=vault`: Uses HashiCorp Vault Transit Engine (`VAULT_ADDR`, `VAULT_TOKEN`, `VAULT_TRANSIT_KEY`) to wrap/unwrap the 96-byte CMK envelope stored in `encryption.__keyVault_vault_meta`.
  - `KMS_PROVIDER=local`: Uses a 96-byte `CSFLE_LOCAL_MASTER_KEY` from `.env` for local development without cloud KMS credentials.
- **Architectural Limitation (Browser vs Node.js CSFLE)**: Browser JavaScript engines cannot run MongoDB's native `libmongocrypt` C library. Therefore, browser-side CSFLE is **not** claimed; instead, the Node.js API boundary performs CSFLE encryption before data enters MongoDB, paired with client-side Web Crypto ECDSA key management and local witness storage in the browser.

## 3. API & Transport Hardening
- `helmet` security HTTP headers and strict origin `cors`.
- `express-rate-limit` global throttling + stricter auth route throttling.
- `multer.memoryStorage()` with 5 MB cap, extension/MIME checks, and file magic-byte verification (`%PDF`, PNG `\x89PNG`, JPEG `\xFF\xD8\xFF`).
- `bcryptjs` password hashing and short-lived JWT access tokens + hashed refresh token rotation.
- Multi-Party Authorization blocks self-approval (`requesterId === approverId`) and duplicate votes.

## 4. Known Development Limitations
- **Trusted Setup Ceremony**: `scripts/setup-keys.js` runs a local single-contributor BN128 Powers of Tau (`power = 12`) ceremony for self-contained execution. Production deployments should use a multi-party public ceremony (e.g., Hermez/Perpetual Powers of Tau).
- **MongoDB Community vs Enterprise**: Explicit CSFLE (`ClientEncryption`) works on MongoDB Community Edition without `mongocryptd`. Automatic queryable encryption (`autoEncryption`) requires MongoDB Enterprise / Atlas `crypt_shared`.
- **Local Dev Secret Fallbacks**: In non-production (`NODE_ENV !== 'production'`), `env.js` generates deterministic host-local dev fallbacks if `.env` is missing; in `production`, missing `JWT_SECRET`, `JWT_REFRESH_SECRET`, or KMS credentials fail fast on startup.
