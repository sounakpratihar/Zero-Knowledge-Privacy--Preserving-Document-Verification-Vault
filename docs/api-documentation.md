# API Documentation — Knowledge Privacy-Preserving Document Verification Vault

Base URL: `http://localhost:5000/api`  
Authentication: `Authorization: Bearer <accessToken>`

## Authentication (`/api/auth`)
- `POST /api/auth/register` — Register `User`, `Organization`, or bootstrap first `Admin`. Encrypts `fullName` and optional `nationalId` digest with CSFLE.
- `POST /api/auth/login` — Authenticate credentials and receive `{ accessToken, refreshToken, user }`.
- `POST /api/auth/refresh` — Rotate JWT access & refresh tokens.
- `POST /api/auth/logout` — Revoke server-side refresh token hash.
- `GET /api/auth/me` — Fetch authenticated profile (owner-decrypted `fullName`).
- `PATCH /api/auth/security` — Rotate account password or update registered browser `clientPublicKeyJwk`.

## Document Vault (`/api/vault`)
- `POST /api/vault/upload` — Multipart upload (`document`: PDF/PNG/JPG, max 5 MB). Validates magic bytes, computes SHA-256, encrypts sensitive fields + binary file with CSFLE.
- `GET /api/vault` — List documents scoped by role (never returns encrypted file blobs or plaintext PII).
- `GET /api/vault/:id?decrypt=true` — Document details; `decrypt=true` decrypts CSFLE metadata **only** for the owning `User`.
- `GET /api/vault/:id/download` — Owner-only decrypted original file download (`403 Forbidden` for Organizations and non-owners).
- `PATCH /api/vault/:id/verify` — (`Admin`, `Organization`) Mark document `Verified` or `Rejected`; `Verified` registers `credentialCommitment` in the Credential Registry.
- `DELETE /api/vault/:id` — Delete document (`User` owner or `Admin`).

## Zero-Knowledge Proofs (`/api/proofs`)
- `POST /api/proofs/commitment` — Compute BN128 Poseidon commitment over numeric field inputs.
- `POST /api/proofs/generate` — Generate Groth16 proof (API mode) or record non-PII browser Web Worker proof telemetry.
- `POST /api/proofs/verify` — Validate proof structure, run `snarkjs.groth16.verify`, parse public signals, and enforce Credential Revocation & Expiration Registry check before accepting (`200` if verified, `422` if invalid/revoked/expired).
- `GET /api/proofs/history` — List verification history scoped by role.
- `GET /api/proofs/:id` — Retrieve single proof verification record.

## Audit Ledger (`/api/audit`)
- `GET /api/audit` — List sanitized hash-chained audit logs and current Merkle root summary.
- `GET /api/audit/verify-integrity` — Recompute every record's SHA-256 hash, chain link, and Merkle root to detect DB tampering.
- `GET /api/audit/:id/proof` — Generate and verify a Merkle inclusion proof path for an audit record.

## Credential Revocation (`/api/revocations`)
- `GET /api/revocations` — List credential commitments and revocation/expiration history (runs dynamic expiration sweep).
- `GET /api/revocations/check/:commitment` — Check real-time active/revoked/expired status for a commitment.
- `POST /api/revocations/:id/revoke` — Revoke an active credential with reason.
- `POST /api/revocations/sweep-expired` — (`Admin`) Sweep and mark expired credentials.

## Multi-Party Authorization (`/api/approvals`)
- `GET /api/approvals` — List approval requests (never exposes encrypted update payloads).
- `POST /api/approvals` — Create an M-of-N approval request (`proposedSensitiveUpdate` is CSFLE-encrypted).
- `POST /api/approvals/:id/vote` — (`Admin`, `Organization`) Cast `approved` or `rejected` vote (self-approval and duplicate votes blocked); executes atomically upon reaching `requiredApprovals`.

## Administration (`/api/admin`)
- `GET /api/admin/metrics` — (`Admin`) System-wide metrics, proof stats, CSFLE status, and recent sanitized audit logs.
- `GET /api/admin/users` / `PATCH /api/admin/users/:id` — (`Admin`) User role & suspension management.
- `GET /api/admin/organizations` / `POST` / `PATCH /:id` — Organization directory & (`Admin`) trust/status controls.
- `GET /api/admin/csfle-status` — Inspect CSFLE schema map and KMS provider configuration (no secrets exposed).
