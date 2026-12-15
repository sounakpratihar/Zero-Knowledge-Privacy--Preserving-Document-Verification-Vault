const AuditLog = require('../models/AuditLog');
const {
  sha256,
  canonicalStringify,
  computeAuditRecordHash,
  buildMerkleTree,
  getInclusionProof,
  verifyInclusionProof,
} = require('../crypto/merkleTree');
const { sanitizeForAudit, assertNoRawPII } = require('../utils/piiSanitizer');

const GENESIS_PREVIOUS_HASH = '0'.repeat(64);

// Simple async mutex to serialize sequence assignment and hash-chain linking
let writeQueue = Promise.resolve();

function appendAuditEvent({
  eventType,
  actorId,
  actorRole,
  action,
  resourceType = '',
  resourceId = '',
  metadata = {},
}) {
  const job = writeQueue.then(async () => {
    const cleanMetadata = sanitizeForAudit(metadata);
    assertNoRawPII(cleanMetadata);

    const lastRecord = await AuditLog.findOne().sort({ sequence: -1 }).lean();
    const sequence = lastRecord ? lastRecord.sequence + 1 : 1;
    const previousHash = lastRecord ? lastRecord.recordHash : GENESIS_PREVIOUS_HASH;
    const timestamp = new Date();
    const metadataHash = sha256(canonicalStringify(cleanMetadata));

    const recordHash = computeAuditRecordHash({
      sequence,
      timestamp,
      eventType,
      actorId: String(actorId || 'system'),
      actorRole: String(actorRole || 'system'),
      action,
      resourceType: String(resourceType || ''),
      resourceId: String(resourceId || ''),
      metadataHash,
      previousHash,
    });

    const existingHashes = (
      await AuditLog.find({}, { recordHash: 1 }).sort({ sequence: 1 }).lean()
    ).map((r) => r.recordHash);

    const tree = buildMerkleTree([...existingHashes, recordHash]);

    const doc = await AuditLog.create({
      sequence,
      timestamp,
      eventType,
      actorId: String(actorId || 'system'),
      actorRole: String(actorRole || 'system'),
      action,
      resourceType: String(resourceType || ''),
      resourceId: String(resourceId || ''),
      metadata: cleanMetadata,
      metadataHash,
      previousHash,
      recordHash,
      merkleRootAtWrite: tree.root,
    });

    return doc;
  });

  // Ensure queue keeps running even if one write fails
  writeQueue = job.catch(() => {});
  return job;
}

async function getMerkleSummary() {
  const logs = await AuditLog.find({}, { sequence: 1, recordHash: 1, merkleRootAtWrite: 1 })
    .sort({ sequence: 1 })
    .lean();
  const hashes = logs.map((l) => l.recordHash);
  const tree = buildMerkleTree(hashes);
  return {
    totalRecords: logs.length,
    currentMerkleRoot: tree.root,
    latestStoredRoot: logs.length > 0 ? logs[logs.length - 1].merkleRootAtWrite : tree.root,
    treeDepth: tree.layers.length,
  };
}

async function getAuditInclusionProof(auditId) {
  const logs = await AuditLog.find().sort({ sequence: 1 }).lean();
  const idx = logs.findIndex((l) => String(l._id) === String(auditId));
  if (idx === -1) {
    return null;
  }

  const hashes = logs.map((l) => l.recordHash);
  const tree = buildMerkleTree(hashes);
  const proof = getInclusionProof(tree.layers, idx);
  const verified = verifyInclusionProof(logs[idx].recordHash, proof, tree.root);

  return {
    auditId: logs[idx]._id,
    sequence: logs[idx].sequence,
    leafHash: logs[idx].recordHash,
    merkleRoot: tree.root,
    leafIndex: idx,
    totalLeaves: hashes.length,
    proof,
    verified,
  };
}

/**
 * Recomputes every record's metadataHash, recordHash, hash-chain pointer, and Merkle root
 * to detect any historical record tampering in MongoDB.
 */
async function verifyLedgerIntegrity() {
  const logs = await AuditLog.find().sort({ sequence: 1 }).lean();
  const tamperedRecords = [];
  const recomputedHashes = [];

  for (let i = 0; i < logs.length; i++) {
    const rec = logs[i];
    const expectedSeq = i + 1;
    const expectedPrevHash = i === 0 ? GENESIS_PREVIOUS_HASH : logs[i - 1].recordHash;
    const expectedMetadataHash = sha256(canonicalStringify(rec.metadata || {}));
    const expectedRecordHash = computeAuditRecordHash({
      sequence: rec.sequence,
      timestamp: rec.timestamp,
      eventType: rec.eventType,
      actorId: rec.actorId,
      actorRole: rec.actorRole,
      action: rec.action,
      resourceType: rec.resourceType,
      resourceId: rec.resourceId,
      metadataHash: expectedMetadataHash,
      previousHash: rec.previousHash,
    });

    const reasons = [];
    if (rec.sequence !== expectedSeq) reasons.push(`Sequence mismatch (expected ${expectedSeq}, got ${rec.sequence})`);
    if (rec.previousHash !== expectedPrevHash) reasons.push('Broken hash-chain previousHash link');
    if (rec.metadataHash !== expectedMetadataHash) reasons.push('Metadata hash mismatch');
    if (rec.recordHash !== expectedRecordHash) reasons.push('Record SHA-256 hash mismatch');

    if (reasons.length > 0) {
      tamperedRecords.push({
        _id: rec._id,
        sequence: rec.sequence,
        reasons,
      });
    }

    recomputedHashes.push(expectedRecordHash);
    const partialTree = buildMerkleTree(recomputedHashes);
    if (partialTree.root !== rec.merkleRootAtWrite && reasons.length === 0) {
      tamperedRecords.push({
        _id: rec._id,
        sequence: rec.sequence,
        reasons: ['Merkle root snapshot mismatch'],
      });
    }
  }

  const finalTree = buildMerkleTree(recomputedHashes);
  const latestStoredRoot = logs.length > 0 ? logs[logs.length - 1].merkleRootAtWrite : finalTree.root;

  return {
    intact: tamperedRecords.length === 0 && finalTree.root === latestStoredRoot,
    totalRecordsChecked: logs.length,
    computedMerkleRoot: finalTree.root,
    latestStoredMerkleRoot: latestStoredRoot,
    tamperedCount: tamperedRecords.length,
    tamperedRecords,
    checkedAt: new Date().toISOString(),
  };
}

module.exports = {
  appendAuditEvent,
  getMerkleSummary,
  getAuditInclusionProof,
  verifyLedgerIntegrity,
};
