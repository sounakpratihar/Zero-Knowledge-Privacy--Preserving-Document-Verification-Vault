const mongoose = require('mongoose');

const vaultDocumentSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    documentCategory: {
      type: String,
      enum: ['identity', 'age_credential', 'accreditation', 'financial_eligibility'],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    fileName: {
      type: String,
      required: true,
    },
    mimeType: {
      type: String,
      enum: ['application/pdf', 'image/png', 'image/jpeg'],
      required: true,
    },
    fileSizeBytes: {
      type: Number,
      required: true,
    },
    sha256Hash: {
      type: String,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['Pending', 'Verified', 'Rejected', 'Expired'],
      default: 'Pending',
      index: true,
    },
    credentialCommitment: {
      type: String,
      default: null,
      index: true,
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
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      default: null,
    },
    // MongoDB CSFLE encrypted sensitive fields (AEAD_AES_256_CBC_HMAC_SHA_512)
    encryptedFullName: {
      type: String,
      default: null,
    },
    encryptedDateOfBirth: {
      type: String,
      default: null,
    },
    encryptedIdentifierNumber: {
      type: String,
      default: null,
    },
    encryptedAttributesJson: {
      type: String,
      default: null,
    },
    encryptedFilePayloadBase64: {
      type: String,
      required: true,
    },
    csfleProtected: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('VaultDocument', vaultDocumentSchema);
