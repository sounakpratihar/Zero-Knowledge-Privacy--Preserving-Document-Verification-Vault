# Knowledge Privacy-Preserving Document Verification Vault

Enterprise-grade zero-knowledge document compliance and sensitive identity verification platform built with **React + Vite + Web Workers**, **Node.js + Express + RBAC**, **MongoDB + Client-Side Field Level Encryption (CSFLE)**, **Circom + snarkjs (Groth16)**, and a **SHA-256 Merkle Tree Audit Ledger**.

## Core Capabilities
- **4 Real Circom ZK-SNARK Circuits**:
  - `age_verification` (proves age >= threshold without disclosing DOB)
  - `identity_verification` (proves document & identity commitment without disclosing ID/name)
  - `accreditation_verification` (proves tier >= required & non-expired without disclosing license)
  - `eligibility_verification` (proves credit score, income, and debt ratio thresholds privately)
- **Browser Web Worker Proving**: Non-blocking Groth16 proof generation in `frontend/src/workers/zkProof.worker.js` using compiled `.wasm` and `.zkey`.
- **MongoDB CSFLE Boundary**: Explicit `AEAD_AES_256_CBC_HMAC_SHA_512` encryption of sensitive fields & files via `mongodb-client-encryption`, supporting AWS KMS, HashiCorp Vault Transit, or 96-byte local CMK.
- **Immutable Merkle Audit Ledger**: Hash-chained SHA-256 records with Merkle inclusion proofs and full tamper detection.
- **Dynamic Credential Revocation Registry**: Enforces active & non-expired status before any ZK proof is accepted.
- **Multi-Party Authorization**: M-of-N approval workflow for sensitive encrypted record updates (anti-self-approval enforced).
- **16-Page Enterprise Fintech UI**: Full React Router navigation across User, Organization, and Admin portals.

## Quick Start
```bash
# 1. Install dependencies
npm install
npm --prefix backend install
npm --prefix frontend install

# 2. Compile circuits & generate Groth16 proving/verification keys
npm run compile:circuits
npm run setup:keys

# 3. Verify cryptographic circuits & backend security suite
npm run test:circuits
npm run test:backend

# 4. Run Backend & Frontend in separate terminals
npm --prefix backend run dev
npm --prefix frontend run dev
```

## Documentation
- [Architecture Overview](docs/architecture.md)
- [API Documentation](docs/api-documentation.md)
- [Security & CSFLE Architecture](docs/security.md)
- [Setup Guide](docs/setup-guide.md)
