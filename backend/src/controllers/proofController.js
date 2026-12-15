const { z } = require('zod');
const ProofRecord = require('../models/ProofRecord');
const {
  verifyGroth16Proof,
  generateGroth16Proof,
  computePoseidonCommitment,
} = require('../crypto/zkVerifier');
const { checkCredentialStatus } = require('../services/revocationService');
const { appendAuditEvent } = require('../services/auditService');

const verifySchema = z.object({
  circuitType: z.enum([
    'age_verification',
    'identity_verification',
    'accreditation_verification',
    'eligibility_verification',
  ]),
  proof: z.object({
    pi_a: z.array(z.any()),
    pi_b: z.array(z.any()),
    pi_c: z.array(z.any()),
    protocol: z.string().optional(),
    curve: z.string().optional(),
  }),
  publicSignals: z.array(z.union([z.string(), z.number()])),
  verifierOrgId: z.string().optional().nullable(),
  generationMode: z.enum(['browser_web_worker', 'server_api']).optional(),
});

const generateSchema = z.object({
  circuitType: z.enum([
    'age_verification',
    'identity_verification',
    'accreditation_verification',
    'eligibility_verification',
  ]),
  input: z.record(z.any()).optional(),
  // Also supports recording metadata when proof was already generated client-side in Web Worker
  credentialCommitment: z.string().optional(),
  nullifierHash: z.string().optional(),
  generationMode: z.enum(['browser_web_worker', 'server_api']).optional(),
});

/**
 * POST /api/proofs/generate
 * Either executes server-side Groth16 proof generation for API consumers
 * or records an audit event for client-side Web Worker proof generation (without PII).
 */
async function generateProof(req, res, next) {
  try {
    const parsed = generateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0].message });
    }

    const { circuitType, input, credentialCommitment, nullifierHash, generationMode } = parsed.data;

    if (input) {
      // Server-side generation path (e.g., automated API tests); private inputs are NEVER logged or stored
      const result = await generateGroth16Proof(circuitType, input);
      await appendAuditEvent({
        eventType: 'PROOF_GENERATION',
        actorId: req.user.id,
        actorRole: req.user.role,
        action: 'ZK_PROOF_GENERATED',
        resourceType: 'ProofGeneration',
        resourceId: result.parsedClaims.credentialCommitment,
        metadata: {
          circuitType,
          generationMode: generationMode || 'server_api',
          latencyMs: result.latencyMs,
        },
      });
      return res.status(201).json({
        circuitType,
        proof: result.proof,
        publicSignals: result.publicSignals,
        parsedClaims: result.parsedClaims,
        latencyMs: result.latencyMs,
      });
    }

    // Telemetry/audit log for browser Web Worker proof generation (zero PII leaves browser)
    await appendAuditEvent({
      eventType: 'PROOF_GENERATION',
      actorId: req.user.id,
      actorRole: req.user.role,
      action: 'ZK_PROOF_GENERATED_IN_BROWSER',
      resourceType: 'ProofGeneration',
      resourceId: credentialCommitment || 'anonymous',
      metadata: {
        circuitType,
        generationMode: 'browser_web_worker',
        nullifierPrefix: nullifierHash ? `${String(nullifierHash).slice(0, 12)}...` : null,
      },
    });

    return res.status(201).json({
      recorded: true,
      circuitType,
      generationMode: 'browser_web_worker',
    });
  } catch (err) {
    if (err.message && err.message.includes('Assert Failed')) {
      return res.status(400).json({
        error: 'Private inputs do not satisfy the zero-knowledge circuit constraints',
      });
    }
    return next(err);
  }
}

/**
 * POST /api/proofs/verify
 * Verifies Groth16 proof cryptographically using snarkjs, validates public signals,
 * and checks the Credential Revocation Registry BEFORE accepting.
 * Never decrypts or accesses private document data.
 */
async function verifyProof(req, res, next) {
  try {
    const parsed = verifySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0].message });
    }

    const { circuitType, proof, publicSignals, verifierOrgId, generationMode } = parsed.data;
    const cryptoResult = await verifyGroth16Proof(circuitType, proof, publicSignals);

    const credentialCommitment =
      (cryptoResult.parsedClaims && cryptoResult.parsedClaims.credentialCommitment) ||
      String(publicSignals[publicSignals.length - 1] || 'unknown');

    const nullifierHash = String(publicSignals[0] || 'unknown');

    let revocationCheck = { allowed: false, status: 'unregistered', reason: 'Proof invalid' };
    if (cryptoResult.verified) {
      revocationCheck = await checkCredentialStatus(credentialCommitment);
    } else {
      // Still inspect revocation status for accurate telemetry if commitment exists
      revocationCheck = await checkCredentialStatus(credentialCommitment);
    }

    const finalVerified = Boolean(cryptoResult.verified && revocationCheck.allowed);
    const rejectionReason = !cryptoResult.verified
      ? cryptoResult.reason
      : !revocationCheck.allowed
      ? revocationCheck.reason
      : null;

    const record = await ProofRecord.create({
      submittedBy: req.user.id,
      verifierOrgId: verifierOrgId || req.user.organizationId || null,
      circuitType,
      credentialCommitment,
      nullifierHash,
      proof,
      publicSignals: publicSignals.map(String),
      parsedClaims: cryptoResult.parsedClaims,
      verified: finalVerified,
      revocationStatusChecked: revocationCheck.status,
      rejectionReason,
      verificationLatencyMs: cryptoResult.latencyMs || 0,
      generationMode: generationMode || 'browser_web_worker',
    });

    await appendAuditEvent({
      eventType: 'PROOF_VERIFICATION',
      actorId: req.user.id,
      actorRole: req.user.role,
      action: finalVerified ? 'ZK_PROOF_VERIFIED' : 'ZK_PROOF_REJECTED',
      resourceType: 'ProofRecord',
      resourceId: record._id,
      metadata: {
        circuitType,
        verified: finalVerified,
        revocationStatus: revocationCheck.status,
        rejectionReason,
        latencyMs: record.verificationLatencyMs,
      },
    });

    return res.status(finalVerified ? 200 : 422).json({
      verified: finalVerified,
      proofId: String(record._id),
      circuitType,
      revocationStatus: revocationCheck.status,
      reason: finalVerified ? 'Proof cryptographically verified and credential active' : rejectionReason,
      parsedClaims: cryptoResult.parsedClaims,
      verificationLatencyMs: record.verificationLatencyMs,
      createdAt: record.createdAt,
    });
  } catch (err) {
    return next(err);
  }
}

async function getProofById(req, res, next) {
  try {
    const record = await ProofRecord.findById(req.params.id).lean();
    if (!record) {
      return res.status(404).json({ error: 'Proof record not found' });
    }
    if (
      req.user.role === 'User' &&
      String(record.submittedBy) !== req.user.id
    ) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    return res.json({
      proofRecord: {
        ...record,
        id: String(record._id),
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getProofHistory(req, res, next) {
  try {
    const query = req.user.role === 'User' ? { submittedBy: req.user.id } : {};
    const records = await ProofRecord.find(query)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return res.json({
      history: records.map((r) => ({ ...r, id: String(r._id) })),
    });
  } catch (err) {
    return next(err);
  }
}

async function computeCommitmentEndpoint(req, res, next) {
  try {
    const { inputs } = req.body || {};
    if (!Array.isArray(inputs) || inputs.length === 0 || inputs.length > 8) {
      return res.status(400).json({ error: 'inputs must be an array of 1 to 8 field values' });
    }
    const commitment = await computePoseidonCommitment(inputs);
    return res.json({ commitment });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  generateProof,
  verifyProof,
  getProofById,
  getProofHistory,
  computeCommitmentEndpoint,
};
