const crypto = require('crypto');

function sha256(input) {
  const data = typeof input === 'string' ? input : JSON.stringify(input);
  return crypto.createHash('sha256').update(data).digest('hex');
}

function canonicalStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(value[k])}`).join(',')}}`;
}

/**
 * Computes the deterministic SHA-256 leaf hash for an immutable audit record.
 * Links each record to the previous record hash (hash chain) and excludes raw PII.
 */
function computeAuditRecordHash({
  sequence,
  timestamp,
  eventType,
  actorId,
  actorRole,
  action,
  resourceType,
  resourceId,
  metadataHash,
  previousHash,
}) {
  const canonicalPayload = canonicalStringify({
    sequence,
    timestamp: new Date(timestamp).toISOString(),
    eventType,
    actorId: String(actorId || 'system'),
    actorRole: String(actorRole || 'system'),
    action,
    resourceType: String(resourceType || ''),
    resourceId: String(resourceId || ''),
    metadataHash,
    previousHash,
  });
  return sha256(canonicalPayload);
}

/**
 * Constructs a binary SHA-256 Merkle tree from ordered leaf hashes.
 * When a layer has an odd number of nodes, the last node is duplicated (standard Bitcoin/CT convention).
 */
function buildMerkleTree(leafHashes) {
  if (!Array.isArray(leafHashes) || leafHashes.length === 0) {
    const emptyRoot = sha256('EMPTY_MERKLE_TREE');
    return {
      root: emptyRoot,
      layers: [[emptyRoot]],
      leafCount: 0,
    };
  }

  const layers = [leafHashes.slice()];
  let currentLayer = layers[0];

  while (currentLayer.length > 1) {
    const nextLayer = [];
    for (let i = 0; i < currentLayer.length; i += 2) {
      const left = currentLayer[i];
      const right = i + 1 < currentLayer.length ? currentLayer[i + 1] : left;
      nextLayer.push(sha256(`${left}:${right}`));
    }
    layers.push(nextLayer);
    currentLayer = nextLayer;
  }

  return {
    root: currentLayer[0],
    layers,
    leafCount: leafHashes.length,
  };
}

/**
 * Generates a Merkle inclusion proof (sibling path from leaf to root) for leaf at `index`.
 */
function getInclusionProof(layers, index) {
  if (!layers || layers.length === 0 || index < 0 || index >= layers[0].length) {
    throw new Error('Invalid leaf index for Merkle inclusion proof');
  }

  const proof = [];
  let currentIndex = index;

  for (let level = 0; level < layers.length - 1; level++) {
    const layer = layers[level];
    const isRightNode = currentIndex % 2 === 1;
    const siblingIndex = isRightNode ? currentIndex - 1 : currentIndex + 1;
    const siblingHash = siblingIndex < layer.length ? layer[siblingIndex] : layer[currentIndex];

    proof.push({
      position: isRightNode ? 'left' : 'right',
      hash: siblingHash,
    });

    currentIndex = Math.floor(currentIndex / 2);
  }

  return proof;
}

/**
 * Verifies a Merkle inclusion proof against an expected root hash.
 */
function verifyInclusionProof(leafHash, proof, expectedRoot) {
  if (!leafHash || !expectedRoot || !Array.isArray(proof)) {
    return false;
  }

  let computedHash = leafHash;
  for (const step of proof) {
    if (!step || !step.hash || (step.position !== 'left' && step.position !== 'right')) {
      return false;
    }
    computedHash =
      step.position === 'left'
        ? sha256(`${step.hash}:${computedHash}`)
        : sha256(`${computedHash}:${step.hash}`);
  }

  return computedHash === expectedRoot;
}

module.exports = {
  sha256,
  canonicalStringify,
  computeAuditRecordHash,
  buildMerkleTree,
  getInclusionProof,
  verifyInclusionProof,
};
