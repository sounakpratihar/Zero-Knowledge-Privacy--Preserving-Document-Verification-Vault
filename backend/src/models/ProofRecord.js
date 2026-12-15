const mongoose = require('mongoose');

const proofRecordSchema = new mongoose.Schema(
  {
    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    verifierOrgId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
    },
    circuitType: {
      type: String,
      enum: [
        'age_verification',
        'identity_verification',
        'accreditation_verification',
        'eligibility_verification',
      ],
      required: true,
      index: true,
    },
    credentialCommitment: {
      type: String,
      required: true,
      index: true,
    },
    nullifierHash: {
      type: String,
      required: true,
      index: true,
    },
    proof: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    publicSignals: {
      type: [String],
      required: true,
    },
    parsedClaims: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    verified: {
      type: Boolean,
      required: true,
      index: true,
    },
    revocationStatusChecked: {
      type: String,
      enum: ['active', 'revoked', 'expired', 'unregistered'],
      required: true,
    },
    rejectionReason: {
      type: String,
      default: null,
    },
    verificationLatencyMs: {
      type: Number,
      default: 0,
    },
    generationMode: {
      type: String,
      enum: ['browser_web_worker', 'server_api'],
      default: 'browser_web_worker',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ProofRecord', proofRecordSchema);
