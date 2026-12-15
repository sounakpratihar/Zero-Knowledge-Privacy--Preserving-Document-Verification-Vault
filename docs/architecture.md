# System Architecture — Knowledge Privacy-Preserving Document Verification Vault

## 1. High-Level Overview

Knowledge Privacy-Preserving Document Verification Vault is built around a strict zero-PII disclosure model across four decoupled layers:

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Frontend (React 18 + Vite + Tailwind CSS + Web Crypto + Web Workers)    │
│ - ECDSA P-256 local keystore & SHA-256 document hashing                 │
│ - Non-blocking Groth16 proving via snarkjs + compiled .wasm / .zkey     │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ HTTPS / JWT Bearer (Public Signals + Proof Only)
┌───────────────────────────────▼─────────────────────────────────────────┐
│ Backend API Boundary (Node.js + Express.js + RBAC + Helmet + Zod)       │
│ - Groth16 verifier (`snarkjs.groth16.verify`)                           │
│ - Dynamic Credential Revocation & Expiration Check                      │
│ - Multi-Party Authorization Engine (M-of-N distinct reviewers)          │
│ - SHA-256 Hash-Chain + Merkle Tree Audit Service                        │
│ - MongoDB CSFLE Driver Boundary (`mongodb-client-encryption`)           │
└───────────────────┬─────────────────────────────────┬───────────────────┘
                    │ AEAD-AES-256 Ciphertext Only    │ KMS Envelope Wrapping
┌───────────────────▼──────────────┐       ┌──────────▼───────────────────┐
│ MongoDB 8.0                      │       │ External KMS                 │
│ - `encryption.__keyVault` (DEKs) │       │ - AWS KMS / HashiCorp Vault  │
│ - CSFLE-encrypted PII collections│       │ - Or 96-byte Local CMK (dev) │
└──────────────────────────────────┘       └──────────────────────────────┘
```

## 2. Cryptographic Circuits (`circuits/`)

All circuits are implemented in Circom 2.0 (`circomlib` Poseidon + comparators) and compiled to R1CS and WebAssembly (`circuits/build/`), then initialized with a BN128 Powers of Tau (2^12) Groth16 trusted setup (`scripts/setup-keys.js`):

1. `age_verification`: Proves `birthDateNum <= (currentYear - minAge) * 10000 + currentMonth * 100 + currentDay` and matches `Poseidon(3)(birthDateNum, identitySalt, credentialSecret) == credentialCommitment`.
2. `identity_verification`: Proves possession of `identityNumberHash`, `fullNameHash`, `documentHashField`, and `identitySalt` committed in `Poseidon(4)` and derives an organization-scoped nullifier `Poseidon(2)(credentialSecret, expectedOrgNonce)`.
3. `accreditation_verification`: Proves `accreditationTier >= requiredTier` and `expiryDateNum >= currentDateNum` against `Poseidon(4)(accreditationTier, licenseNumberHash, expiryDateNum, accreditationSalt)`.
4. `eligibility_verification`: Proves `creditScore >= minCreditScore`, `annualIncome >= minAnnualIncome`, and `debtRatio <= maxDebtRatio` against `Poseidon(4)(creditScore, annualIncome, debtRatio, eligibilitySalt)`.

## 3. MongoDB Client-Side Field Level Encryption (CSFLE) Boundary

MongoDB's official `mongodb-client-encryption` package uses native `libmongocrypt`, which is unsupported inside web browsers. To implement real CSFLE without faking browser drivers:
- The **Node.js API service (`backend/src/crypto/csfleService.js`)** acts as the **CSFLE Driver Boundary** using `ClientEncryption` (`mongodb` + `mongodb-client-encryption`).
- All sensitive PII fields (`encryptedFullName`, `encryptedDateOfBirth`, `encryptedIdentifierNumber`, `encryptedAttributesJson`, `encryptedFilePayloadBase64`, `encryptedNationalIdDigest`, and `proposedEncryptedPayload`) are encrypted with `AEAD_AES_256_CBC_HMAC_SHA_512` (Random or Deterministic) into BSON Binary Subtype 6 **before** hitting MongoDB.
- Browser-side keys (`ECDSA P-256` and private witness salts) remain in browser Web Crypto / local keystore so raw witness inputs never leave the client during ZK proof generation.

## 4. Immutable Merkle Audit Ledger

Every security-relevant action is sanitized by `backend/src/utils/piiSanitizer.js`, hash-chained via `previousHash -> recordHash` (`SHA-256` over canonical JSON), and inserted into a binary SHA-256 Merkle Tree (`backend/src/crypto/merkleTree.js`). Full integrity and tampering detection are exposed via `GET /api/audit/verify-integrity`.
