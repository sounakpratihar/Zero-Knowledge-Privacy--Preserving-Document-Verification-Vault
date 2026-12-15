process.env.NODE_ENV = 'test';
process.env.MONGODB_DB_NAME = 'zk_document_vault_test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/zk_document_vault_test';

const assert = require('assert');
const mongoose = require('mongoose');
const request = require('supertest');
const { connectDatabase, disconnectDatabase } = require('../src/config/database');
const { csfleService } = require('../src/crypto/csfleService');
const { computePoseidonCommitment } = require('../src/crypto/zkVerifier');
const app = require('../src/app');

async function runTests() {
  console.log('=== Running Backend End-to-End Cryptographic & Security Test Suite ===');
  await connectDatabase();
  // Reset clean test database before running
  await mongoose.connection.dropDatabase();
  await csfleService.initialize();

  let adminToken;
  let orgToken;
  let userToken;
  let adminId;
  let orgId;
  let userId;
  let docId;
  let credId;
  let validAgeProof;
  let validAgeSignals;

  // 1. Registration & Login + RBAC Bootstrap
  {
    const resAdmin = await request(app).post('/api/auth/register').send({
      email: 'admin@zkvault.test',
      password: 'StrongPassword!123',
      fullName: 'Chief Security Officer',
      role: 'Admin',
    });
    assert.strictEqual(resAdmin.status, 201, `Admin register failed: ${JSON.stringify(resAdmin.body)}`);
    adminToken = resAdmin.body.accessToken;
    adminId = resAdmin.body.user.id;

    // Second Admin self-registration must be blocked
    const resAdmin2 = await request(app).post('/api/auth/register').send({
      email: 'rogueadmin@zkvault.test',
      password: 'StrongPassword!123',
      fullName: 'Rogue Admin',
      role: 'Admin',
    });
    assert.strictEqual(resAdmin2.status, 403, 'Second Admin self-registration must be forbidden');

    const resOrg = await request(app).post('/api/auth/register').send({
      email: 'verifier@finbank.test',
      password: 'StrongPassword!123',
      fullName: 'FinBank Compliance',
      role: 'Organization',
      organizationName: 'FinBank Trust Corp',
      organizationDomain: 'finbank.test',
    });
    assert.strictEqual(resOrg.status, 201);
    orgToken = resOrg.body.accessToken;
    orgId = resOrg.body.user.id;

    const resUser = await request(app).post('/api/auth/register').send({
      email: 'alice@citizen.test',
      password: 'StrongPassword!123',
      fullName: 'Alice Citizen',
      nationalId: 'NID-99887766',
      role: 'User',
    });
    assert.strictEqual(resUser.status, 201);
    userToken = resUser.body.accessToken;
    userId = resUser.body.user.id;

    const resLogin = await request(app).post('/api/auth/login').send({
      email: 'alice@citizen.test',
      password: 'StrongPassword!123',
    });
    assert.strictEqual(resLogin.status, 200);
    assert.strictEqual(resLogin.body.user.fullName, 'Alice Citizen');
    console.log('[PASS] 1. Registration, Login, Admin Bootstrap Protection');
  }

  // 2. RBAC & Document Upload + Magic-Byte Check + CSFLE Verification
  {
    const rbacFail = await request(app)
      .get('/api/admin/metrics')
      .set('Authorization', `Bearer ${userToken}`);
    assert.strictEqual(rbacFail.status, 403, 'User must be blocked from Admin metrics');

    // Invalid magic bytes (.pdf extension with text content) must fail
    const badUpload = await request(app)
      .post('/api/vault/upload')
      .set('Authorization', `Bearer ${userToken}`)
      .field('title', 'Fake PDF')
      .field('documentCategory', 'age_credential')
      .field('circuitType', 'age_verification')
      .field('credentialCommitment', '123456')
      .attach('document', Buffer.from('NOT_A_REAL_PDF_FILE'), {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      });
    assert.strictEqual(badUpload.status, 400, 'Fake PDF magic bytes must be rejected');

    const birthDateNum = 1995 * 10000 + 5 * 100 + 15;
    const identitySalt = '987654321012345';
    const credentialSecret = '1122334455667788';
    const commitment = await computePoseidonCommitment([birthDateNum, identitySalt, credentialSecret]);

    const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');
    const goodUpload = await request(app)
      .post('/api/vault/upload')
      .set('Authorization', `Bearer ${userToken}`)
      .field('title', 'National Passport Age Credential')
      .field('documentCategory', 'age_credential')
      .field('circuitType', 'age_verification')
      .field('credentialCommitment', commitment)
      .field('fullName', 'Alice Citizen')
      .field('dateOfBirth', '1995-05-15')
      .field('identifierNumber', 'PASS-2026-8811')
      .attach('document', pdfBytes, {
        filename: 'passport.pdf',
        contentType: 'application/pdf',
      });
    assert.strictEqual(goodUpload.status, 201, `Upload failed: ${JSON.stringify(goodUpload.body)}`);
    docId = goodUpload.body.document.id;

    // Verify raw MongoDB record NEVER contains plaintext PII
    const rawDoc = await mongoose.connection.db
      .collection('vaultdocuments')
      .findOne({ _id: new mongoose.Types.ObjectId(docId) });
    assert.ok(rawDoc.encryptedDateOfBirth, 'encryptedDateOfBirth must exist');
    assert.notStrictEqual(rawDoc.encryptedDateOfBirth, '1995-05-15', 'DOB must NOT be stored plaintext');
    assert.ok(!JSON.stringify(rawDoc).includes('1995-05-15'), 'Raw DOB must not appear anywhere in MongoDB doc');
    assert.ok(!JSON.stringify(rawDoc).includes('PASS-2026-8811'), 'Raw ID number must not appear in MongoDB doc');

    // Organization MUST NOT be able to download user's original document
    const orgDownloadAttempt = await request(app)
      .get(`/api/vault/${docId}/download`)
      .set('Authorization', `Bearer ${orgToken}`);
    assert.strictEqual(orgDownloadAttempt.status, 403, 'Organization must be forbidden from downloading original doc');

    // Owner CAN download original document decrypted via CSFLE
    const ownerDownload = await request(app)
      .get(`/api/vault/${docId}/download`)
      .set('Authorization', `Bearer ${userToken}`);
    assert.strictEqual(ownerDownload.status, 200);
    assert.strictEqual(Buffer.compare(ownerDownload.body, pdfBytes), 0, 'Decrypted file must match uploaded bytes');

    console.log('[PASS] 2. Upload Validation, CSFLE Encryption at Rest, Owner-Only Document Privacy');
  }

  // 3. Document Verification & Credential Registration + ZK Proof Generation & Verification
  {
    const verifyDocRes = await request(app)
      .patch(`/api/vault/${docId}/verify`)
      .set('Authorization', `Bearer ${orgToken}`)
      .send({ status: 'Verified' });
    assert.strictEqual(verifyDocRes.status, 200);

    const credsRes = await request(app)
      .get('/api/revocations')
      .set('Authorization', `Bearer ${userToken}`);
    assert.strictEqual(credsRes.status, 200);
    assert.strictEqual(credsRes.body.credentials.length, 1);
    credId = credsRes.body.credentials[0].id;

    const birthDateNum = 1995 * 10000 + 5 * 100 + 15;
    const identitySalt = '987654321012345';
    const credentialSecret = '1122334455667788';
    const commitment = await computePoseidonCommitment([birthDateNum, identitySalt, credentialSecret]);

    const genRes = await request(app)
      .post('/api/proofs/generate')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        circuitType: 'age_verification',
        input: {
          birthYear: 1995,
          birthMonth: 5,
          birthDay: 15,
          identitySalt,
          credentialSecret,
          currentYear: 2026,
          currentMonth: 12,
          currentDay: 15,
          minAge: 18,
          credentialCommitment: commitment,
        },
      });
    assert.strictEqual(genRes.status, 201);
    validAgeProof = genRes.body.proof;
    validAgeSignals = genRes.body.publicSignals;

    const verifyProofRes = await request(app)
      .post('/api/proofs/verify')
      .set('Authorization', `Bearer ${orgToken}`)
      .send({
        circuitType: 'age_verification',
        proof: validAgeProof,
        publicSignals: validAgeSignals,
      });
    assert.strictEqual(verifyProofRes.status, 200, `Verify failed: ${JSON.stringify(verifyProofRes.body)}`);
    assert.strictEqual(verifyProofRes.body.verified, true);

    // Invalid/tampered proof must be rejected (422)
    const tamperedSignals = [...validAgeSignals];
    tamperedSignals[5] = '25';
    const invalidProofRes = await request(app)
      .post('/api/proofs/verify')
      .set('Authorization', `Bearer ${orgToken}`)
      .send({
        circuitType: 'age_verification',
        proof: validAgeProof,
        publicSignals: tamperedSignals,
      });
    assert.strictEqual(invalidProofRes.status, 422);
    assert.strictEqual(invalidProofRes.body.verified, false);

    console.log('[PASS] 3. ZK-SNARK Proof Generation, Verification, and Tampered Proof Rejection');
  }

  // 4. Credential Revocation Blocks Subsequent Proof Verification
  {
    const revokeRes = await request(app)
      .post(`/api/revocations/${credId}/revoke`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Lost passport reported by holder' });
    assert.strictEqual(revokeRes.status, 200);

    const postRevokeVerify = await request(app)
      .post('/api/proofs/verify')
      .set('Authorization', `Bearer ${orgToken}`)
      .send({
        circuitType: 'age_verification',
        proof: validAgeProof,
        publicSignals: validAgeSignals,
      });
    assert.strictEqual(postRevokeVerify.status, 422);
    assert.strictEqual(postRevokeVerify.body.verified, false);
    assert.strictEqual(postRevokeVerify.body.revocationStatus, 'revoked');
    console.log('[PASS] 4. Dynamic Credential Revocation Blocks Proof Acceptance');
  }

  // 5. Multi-Party Authorization (MPA) Workflow
  {
    const mpaCreate = await request(app)
      .post('/api/approvals')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        requestType: 'ENCRYPTED_RECORD_UPDATE',
        targetResourceType: 'VaultDocument',
        targetResourceId: docId,
        reason: 'Update legal full name after court name change',
        proposedSensitiveUpdate: { fullName: 'Alice Citizen-Updated' },
        requiredApprovals: 2,
      });
    assert.strictEqual(mpaCreate.status, 201);
    const reqId = mpaCreate.body.request.id;

    // Requester cannot self-approve
    const selfVote = await request(app)
      .post(`/api/approvals/${reqId}/vote`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ decision: 'approved' });
    assert.strictEqual(selfVote.status, 403);

    // 1st vote (Org) -> stays pending
    const vote1 = await request(app)
      .post(`/api/approvals/${reqId}/vote`)
      .set('Authorization', `Bearer ${orgToken}`)
      .send({ decision: 'approved', comment: 'Org compliance verified' });
    assert.strictEqual(vote1.status, 200);
    assert.strictEqual(vote1.body.request.status, 'pending');

    // Duplicate vote by same Org -> 409
    const dupVote = await request(app)
      .post(`/api/approvals/${reqId}/vote`)
      .set('Authorization', `Bearer ${orgToken}`)
      .send({ decision: 'approved' });
    assert.strictEqual(dupVote.status, 409);

    // 2nd vote (Admin) -> executes encrypted update!
    const vote2 = await request(app)
      .post(`/api/approvals/${reqId}/vote`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'approved', comment: 'Admin final sign-off' });
    assert.strictEqual(vote2.status, 200);
    assert.strictEqual(vote2.body.request.status, 'executed');

    // Verify owner sees updated decrypted fullName via CSFLE
    const updatedDoc = await request(app)
      .get(`/api/vault/${docId}?decrypt=true`)
      .set('Authorization', `Bearer ${userToken}`);
    assert.strictEqual(updatedDoc.status, 200);
    assert.strictEqual(updatedDoc.body.document.decryptedMetadata.fullName, 'Alice Citizen-Updated');
    console.log('[PASS] 5. Multi-Party Authorization Workflow & Encrypted Update Execution');
  }

  // 6. Merkle Audit Ledger Integrity, Inclusion Proof, Tamper Detection & Zero PII Leakage
  {
    const auditList = await request(app)
      .get('/api/audit')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.strictEqual(auditList.status, 200);
    assert.ok(auditList.body.logs.length >= 5);

    // Verify zero PII in all audit logs
    const serializedAudit = JSON.stringify(auditList.body.logs);
    assert.ok(!serializedAudit.includes('1995-05-15'), 'Raw DOB leaked into audit logs!');
    assert.ok(!serializedAudit.includes('PASS-2026-8811'), 'Raw passport ID leaked into audit logs!');
    assert.ok(!serializedAudit.includes('StrongPassword!123'), 'Password leaked into audit logs!');

    const integrityOk = await request(app)
      .get('/api/audit/verify-integrity')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.strictEqual(integrityOk.status, 200);
    assert.strictEqual(integrityOk.body.intact, true);

    const sampleAuditId = auditList.body.logs[0].id;
    const inclusionRes = await request(app)
      .get(`/api/audit/${sampleAuditId}/proof`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.strictEqual(inclusionRes.status, 200);
    assert.strictEqual(inclusionRes.body.verified, true);

    // Simulate direct MongoDB tampering on record #2 and verify detection
    await mongoose.connection.db
      .collection('auditlogs')
      .updateOne({ sequence: 2 }, { $set: { action: 'TAMPERED_ACTION' } });

    const integrityTampered = await request(app)
      .get('/api/audit/verify-integrity')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.strictEqual(integrityTampered.status, 200);
    assert.strictEqual(integrityTampered.body.intact, false, 'Tamper detection must catch modified audit log');
    assert.ok(integrityTampered.body.tamperedCount >= 1);

    console.log('[PASS] 6. Merkle Tree Audit Ledger, Inclusion Proof, Tamper Detection & Zero-PII Check');
  }

  // 7. Admin Metrics Endpoint
  {
    const metricsRes = await request(app)
      .get('/api/admin/metrics')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.strictEqual(metricsRes.status, 200);
    assert.strictEqual(metricsRes.body.metrics.totalUsers, 3);
    assert.strictEqual(metricsRes.body.metrics.totalDocuments, 1);
    assert.strictEqual(metricsRes.body.metrics.revokedCredentials, 1);
    assert.strictEqual(metricsRes.body.metrics.totalProofs, 3);
    console.log('[PASS] 7. Admin Metrics Dashboard Aggregation');
  }

  // Clean up test DB
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
  console.log('\nALL BACKEND CRYPTOGRAPHIC & SECURITY TESTS PASSED!');
  process.exit(0);
}

runTests().catch(async (err) => {
  console.error('Test suite failed:', err);
  await disconnectDatabase().catch(() => {});
  process.exit(1);
});
