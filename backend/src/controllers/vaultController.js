const crypto = require('crypto');
const { z } = require('zod');
const VaultDocument = require('../models/VaultDocument');
const CredentialRecord = require('../models/CredentialRecord');
const { validateMagicBytes } = require('../middleware/upload');
const { csfleService } = require('../crypto/csfleService');
const { appendAuditEvent } = require('../services/auditService');
const { registerCredential } = require('../services/revocationService');

const uploadSchema = z.object({
  title: z.string().min(2).max(140),
  documentCategory: z.enum(['identity', 'age_credential', 'accreditation', 'financial_eligibility']),
  circuitType: z.enum([
    'age_verification',
    'identity_verification',
    'accreditation_verification',
    'eligibility_verification',
  ]),
  credentialCommitment: z.string().regex(/^\d+$/, 'credentialCommitment must be a Poseidon field decimal string'),
  expiresAt: z.string().optional(),
  fullName: z.string().max(120).optional(),
  dateOfBirth: z.string().max(32).optional(),
  identifierNumber: z.string().max(64).optional(),
  attributesJson: z.string().max(2048).optional(),
});

async function uploadDocument(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'A PDF, PNG, or JPG document file is required' });
    }

    if (!validateMagicBytes(req.file.buffer, req.file.mimetype)) {
      return res.status(400).json({
        error: 'File content failed magic-byte signature validation for its declared MIME type',
      });
    }

    const parsed = uploadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0].message });
    }

    const {
      title,
      documentCategory,
      circuitType,
      credentialCommitment,
      expiresAt,
      fullName,
      dateOfBirth,
      identifierNumber,
      attributesJson,
    } = parsed.data;

    // 1. Compute SHA-256 digest of the original file buffer
    const sha256Hash = crypto.createHash('sha256').update(req.file.buffer).digest('hex');

    // 2. Encrypt ALL sensitive fields + raw binary payload via MongoDB CSFLE BEFORE storing
    const [
      encryptedFullName,
      encryptedDateOfBirth,
      encryptedIdentifierNumber,
      encryptedAttributesJson,
      encryptedFilePayloadBase64,
    ] = await Promise.all([
      csfleService.encryptField(fullName || null, 'AEAD_AES_256_CBC_HMAC_SHA_512-Random'),
      csfleService.encryptField(dateOfBirth || null, 'AEAD_AES_256_CBC_HMAC_SHA_512-Random'),
      csfleService.encryptField(identifierNumber || null, 'AEAD_AES_256_CBC_HMAC_SHA_512-Deterministic'),
      csfleService.encryptField(attributesJson || null, 'AEAD_AES_256_CBC_HMAC_SHA_512-Random'),
      csfleService.encryptField(
        req.file.buffer.toString('base64'),
        'AEAD_AES_256_CBC_HMAC_SHA_512-Random'
      ),
    ]);

    const expiryDate = expiresAt
      ? new Date(expiresAt)
      : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);

    const doc = await VaultDocument.create({
      ownerId: req.user.id,
      documentCategory,
      title,
      fileName: req.file.originalname,
      mimeType: req.file.mimetype,
      fileSizeBytes: req.file.size,
      sha256Hash,
      status: 'Pending',
      credentialCommitment,
      circuitType,
      expiresAt: expiryDate,
      encryptedFullName,
      encryptedDateOfBirth,
      encryptedIdentifierNumber,
      encryptedAttributesJson,
      encryptedFilePayloadBase64,
      csfleProtected: true,
    });

    await appendAuditEvent({
      eventType: 'DOCUMENT_UPLOAD',
      actorId: req.user.id,
      actorRole: req.user.role,
      action: 'VAULT_DOCUMENT_UPLOADED',
      resourceType: 'VaultDocument',
      resourceId: doc._id,
      metadata: {
        documentCategory,
        circuitType,
        mimeType: req.file.mimetype,
        fileSizeBytes: req.file.size,
        sha256Hash,
        csfleProtected: true,
      },
    });

    return res.status(201).json({
      document: {
        id: String(doc._id),
        title: doc.title,
        documentCategory: doc.documentCategory,
        circuitType: doc.circuitType,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        fileSizeBytes: doc.fileSizeBytes,
        sha256Hash: doc.sha256Hash,
        status: doc.status,
        credentialCommitment: doc.credentialCommitment,
        expiresAt: doc.expiresAt,
        csfleProtected: doc.csfleProtected,
        createdAt: doc.createdAt,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function listDocuments(req, res, next) {
  try {
    const query = req.user.role === 'User' ? { ownerId: req.user.id } : {};
    const docs = await VaultDocument.find(query, {
      // Never project encryptedFilePayloadBase64 or encrypted PII in list queries
      encryptedFilePayloadBase64: 0,
      encryptedFullName: 0,
      encryptedDateOfBirth: 0,
      encryptedIdentifierNumber: 0,
      encryptedAttributesJson: 0,
    })
      .sort({ createdAt: -1 })
      .lean();

    // Auto-flag expired documents dynamically
    const now = new Date();
    const formatted = docs.map((d) => ({
      ...d,
      id: String(d._id),
      status: d.status !== 'Rejected' && d.expiresAt && new Date(d.expiresAt) <= now ? 'Expired' : d.status,
    }));

    return res.json({ documents: formatted });
  } catch (err) {
    return next(err);
  }
}

async function getDocumentDetails(req, res, next) {
  try {
    const doc = await VaultDocument.findById(req.params.id).lean();
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const isOwner = String(doc.ownerId) === req.user.id;
    const isAdmin = req.user.role === 'Admin';
    const isOrg = req.user.role === 'Organization';

    if (!isOwner && !isAdmin && !isOrg) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Organizations NEVER receive original documents or decrypted PII
    const response = {
      id: String(doc._id),
      ownerId: String(doc.ownerId),
      title: doc.title,
      documentCategory: doc.documentCategory,
      circuitType: doc.circuitType,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      fileSizeBytes: doc.fileSizeBytes,
      sha256Hash: doc.sha256Hash,
      status: doc.status,
      credentialCommitment: doc.credentialCommitment,
      expiresAt: doc.expiresAt,
      csfleProtected: doc.csfleProtected,
      verifiedAt: doc.verifiedAt,
      rejectionReason: doc.rejectionReason,
      createdAt: doc.createdAt,
    };

    // Only the owning User can decrypt their own PII metadata
    if (isOwner && req.query.decrypt === 'true') {
      response.decryptedMetadata = {
        fullName: await csfleService.decryptField(doc.encryptedFullName),
        dateOfBirth: await csfleService.decryptField(doc.encryptedDateOfBirth),
        identifierNumber: await csfleService.decryptField(doc.encryptedIdentifierNumber),
        attributesJson: await csfleService.decryptField(doc.encryptedAttributesJson),
      };
    }

    return res.json({ document: response });
  } catch (err) {
    return next(err);
  }
}

async function downloadOriginalDocument(req, res, next) {
  try {
    const doc = await VaultDocument.findById(req.params.id);
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    // Strict privacy rule: never expose original documents to organizations
    if (String(doc.ownerId) !== req.user.id) {
      await appendAuditEvent({
        eventType: 'AUTHORIZATION',
        actorId: req.user.id,
        actorRole: req.user.role,
        action: 'UNAUTHORIZED_DOCUMENT_ACCESS_BLOCKED',
        resourceType: 'VaultDocument',
        resourceId: doc._id,
        metadata: { reason: 'Only document owner may download original file' },
      });
      return res.status(403).json({
        error: 'Forbidden: original documents are strictly private to the owning user',
      });
    }

    const base64Plain = await csfleService.decryptField(doc.encryptedFilePayloadBase64);
    const fileBuffer = Buffer.from(base64Plain, 'base64');

    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${doc.fileName.replace(/"/g, '')}"`);
    return res.send(fileBuffer);
  } catch (err) {
    return next(err);
  }
}

async function verifyDocument(req, res, next) {
  try {
    const { status, rejectionReason } = req.body || {};
    if (!['Verified', 'Rejected'].includes(status)) {
      return res.status(400).json({ error: 'status must be Verified or Rejected' });
    }

    const doc = await VaultDocument.findById(req.params.id);
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    doc.status = status;
    doc.verifiedBy = req.user.id;
    doc.verifiedAt = new Date();
    doc.rejectionReason = status === 'Rejected' ? rejectionReason || 'Compliance review rejected' : null;
    await doc.save();

    if (status === 'Verified' && doc.credentialCommitment) {
      await registerCredential({
        userId: doc.ownerId,
        documentId: doc._id,
        circuitType: doc.circuitType,
        credentialCommitment: doc.credentialCommitment,
        expiresAt: doc.expiresAt,
        actorId: req.user.id,
        actorRole: req.user.role,
      });
    } else if (status === 'Rejected' && doc.credentialCommitment) {
      await CredentialRecord.updateMany(
        { documentId: doc._id },
        { $set: { status: 'revoked', revokedAt: new Date(), revokedBy: req.user.id, revocationReason: doc.rejectionReason } }
      );
    }

    await appendAuditEvent({
      eventType: 'DOCUMENT_VERIFICATION',
      actorId: req.user.id,
      actorRole: req.user.role,
      action: `DOCUMENT_${status.toUpperCase()}`,
      resourceType: 'VaultDocument',
      resourceId: doc._id,
      metadata: {
        status,
        sha256Hash: doc.sha256Hash,
        circuitType: doc.circuitType,
      },
    });

    return res.json({
      message: `Document marked as ${status}`,
      document: {
        id: String(doc._id),
        status: doc.status,
        verifiedAt: doc.verifiedAt,
        credentialCommitment: doc.credentialCommitment,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteDocument(req, res, next) {
  try {
    const doc = await VaultDocument.findById(req.params.id);
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    if (String(doc.ownerId) !== req.user.id && req.user.role !== 'Admin') {
      return res.status(403).json({ error: 'Forbidden' });
    }

    await CredentialRecord.deleteMany({ documentId: doc._id });
    await VaultDocument.deleteOne({ _id: doc._id });

    await appendAuditEvent({
      eventType: 'DOCUMENT_UPLOAD',
      actorId: req.user.id,
      actorRole: req.user.role,
      action: 'VAULT_DOCUMENT_DELETED',
      resourceType: 'VaultDocument',
      resourceId: doc._id,
      metadata: { sha256Hash: doc.sha256Hash },
    });

    return res.json({ message: 'Document deleted from vault' });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  uploadDocument,
  listDocuments,
  getDocumentDetails,
  downloadOriginalDocument,
  verifyDocument,
  deleteDocument,
};
