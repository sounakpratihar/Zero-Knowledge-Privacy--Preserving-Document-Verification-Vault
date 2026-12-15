const crypto = require('crypto');
const axios = require('axios');
const { Binary, ClientEncryption } = require('mongodb');
const env = require('../config/env');
const { getMongoClient } = require('../config/database');

/**
 * MongoDB Client-Side Field Level Encryption (CSFLE) Boundary
 *
 * Architecture Note:
 * MongoDB's official `mongodb-client-encryption` driver relies on `libmongocrypt` (native C/Node.js binding)
 * and therefore runs inside the trusted Node.js API encryption boundary rather than inside browser JS.
 * Sensitive PII fields are encrypted with AEAD_AES_256_CBC_HMAC_SHA_512 (BSON Binary Subtype 6)
 * BEFORE any document is persisted to MongoDB.
 */
const CSFLE_ENCRYPTION_SCHEMA = {
  users: {
    fullName: { bsonType: 'string', algorithm: 'AEAD_AES_256_CBC_HMAC_SHA_512-Random' },
    nationalIdDigest: { bsonType: 'string', algorithm: 'AEAD_AES_256_CBC_HMAC_SHA_512-Deterministic' },
  },
  documents: {
    encryptedFullName: { bsonType: 'string', algorithm: 'AEAD_AES_256_CBC_HMAC_SHA_512-Random' },
    encryptedDateOfBirth: { bsonType: 'string', algorithm: 'AEAD_AES_256_CBC_HMAC_SHA_512-Random' },
    encryptedIdentifierNumber: { bsonType: 'string', algorithm: 'AEAD_AES_256_CBC_HMAC_SHA_512-Deterministic' },
    encryptedAttributesJson: { bsonType: 'string', algorithm: 'AEAD_AES_256_CBC_HMAC_SHA_512-Random' },
    encryptedFilePayloadBase64: { bsonType: 'string', algorithm: 'AEAD_AES_256_CBC_HMAC_SHA_512-Random' },
  },
};

class CsfleService {
  constructor() {
    this.initialized = false;
    this.clientEncryption = null;
    this.dataKeyId = null;
    this.activeProvider = env.kmsProvider;
    this.lastError = null;
  }

  /**
   * Resolves KMS providers configuration based on KMS_PROVIDER (local | aws | vault).
   * For HashiCorp Vault Transit, the Transit engine wraps/unwraps a 96-byte CMK envelope
   * so MongoDB Community deployments can achieve Vault-backed key custody without Enterprise KMIP.
   */
  async resolveKmsConfig() {
    if (env.kmsProvider === 'aws') {
      if (!env.awsAccessKeyId || !env.awsSecretAccessKey || !env.awsKmsKeyArn) {
        throw new Error('AWS KMS selected but AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, or AWS_KMS_KEY_ARN is missing');
      }
      return {
        providerName: 'aws',
        kmsProviders: {
          aws: {
            accessKeyId: env.awsAccessKeyId,
            secretAccessKey: env.awsSecretAccessKey,
          },
        },
        masterKey: {
          key: env.awsKmsKeyArn,
          region: env.awsRegion,
        },
      };
    }

    if (env.kmsProvider === 'vault') {
      if (!env.vaultToken) {
        throw new Error('HashiCorp Vault selected (KMS_PROVIDER=vault) but VAULT_TOKEN is missing');
      }
      const unwrappedKey = await this.unwrapOrCreateVaultMasterKey();
      return {
        providerName: 'local', // Envelope key unwrapped dynamically from HashiCorp Vault Transit
        kmsProviders: {
          local: {
            key: unwrappedKey,
          },
        },
        masterKey: undefined,
      };
    }

    // Default: Local KMS 96-byte master key from environment variable
    const keyBuf = Buffer.from(env.csfleLocalMasterKey, 'base64');
    if (keyBuf.length !== 96) {
      throw new Error(`CSFLE_LOCAL_MASTER_KEY must decode to exactly 96 bytes (got ${keyBuf.length})`);
    }
    return {
      providerName: 'local',
      kmsProviders: {
        local: {
          key: keyBuf,
        },
      },
      masterKey: undefined,
    };
  }

  /**
   * HashiCorp Vault Transit Integration:
   * Stores a Vault-wrapped 96-byte CMK in MongoDB `encryption.__vaultMeta` and unwraps it via Vault Transit API.
   */
  async unwrapOrCreateVaultMasterKey() {
    const client = getMongoClient();
    const [kvDb, kvCol] = env.csfleKeyVaultNamespace.split('.');
    const metaCollection = client.db(kvDb).collection(`${kvCol}_vault_meta`);
    const headers = { 'X-Vault-Token': env.vaultToken };
    const baseUrl = env.vaultAddr.replace(/\/+$/, '');

    const existing = await metaCollection.findOne({ _id: 'vault-cmk-envelope' });
    if (existing && existing.ciphertext) {
      const resp = await axios.post(
        `${baseUrl}/v1/${env.vaultTransitMount}/decrypt/${env.vaultTransitKey}`,
        { ciphertext: existing.ciphertext },
        { headers, timeout: 5000 }
      );
      return Buffer.from(resp.data.data.plaintext, 'base64');
    }

    const rawMasterKey = crypto.randomBytes(96).toString('base64');
    const resp = await axios.post(
      `${baseUrl}/v1/${env.vaultTransitMount}/encrypt/${env.vaultTransitKey}`,
      { plaintext: rawMasterKey },
      { headers, timeout: 5000 }
    );
    await metaCollection.insertOne({
      _id: 'vault-cmk-envelope',
      ciphertext: resp.data.data.ciphertext,
      createdAt: new Date(),
    });
    return Buffer.from(rawMasterKey, 'base64');
  }

  async initialize() {
    if (this.initialized && this.clientEncryption && this.dataKeyId) {
      return;
    }

    const client = getMongoClient();
    const { providerName, kmsProviders, masterKey } = await this.resolveKmsConfig();

    // Ensure unique partial index on keyAltNames per MongoDB CSFLE spec
    const [kvDb, kvCol] = env.csfleKeyVaultNamespace.split('.');
    await client
      .db(kvDb)
      .collection(kvCol)
      .createIndex(
        { keyAltNames: 1 },
        { unique: true, partialFilterExpression: { keyAltNames: { $exists: true } } }
      );

    this.clientEncryption = new ClientEncryption(client, {
      keyVaultNamespace: env.csfleKeyVaultNamespace,
      kmsProviders,
    });

    const existingKey = await this.clientEncryption.getKeyByAltName(env.csfleDataKeyAltName);
    if (existingKey && existingKey._id) {
      this.dataKeyId = existingKey._id;
    } else {
      const createOpts = { keyAltNames: [env.csfleDataKeyAltName] };
      if (masterKey) {
        createOpts.masterKey = masterKey;
      }
      this.dataKeyId = await this.clientEncryption.createDataKey(providerName, createOpts);
    }

    this.initialized = true;
    this.lastError = null;
    console.log(`[CSFLE] Initialized ClientEncryption (provider=${env.kmsProvider}, keyAltName=${env.csfleDataKeyAltName})`);
  }

  async ensureReady() {
    if (!this.initialized) {
      await this.initialize();
    }
  }

  /**
   * Encrypts a primitive value using MongoDB CSFLE explicit encryption.
   * Returns a BSON Binary (Subtype 6) wrapped as base64 string for safe Mongoose storage,
   * or raw BSON Binary when rawBinary=true.
   */
  async encryptField(value, algorithm = 'AEAD_AES_256_CBC_HMAC_SHA_512-Random', rawBinary = false) {
    if (value === undefined || value === null || value === '') {
      return null;
    }
    await this.ensureReady();
    const stringVal = typeof value === 'string' ? value : JSON.stringify(value);
    const encryptedBinary = await this.clientEncryption.encrypt(stringVal, {
      keyId: this.dataKeyId,
      algorithm,
    });
    if (rawBinary) {
      return encryptedBinary;
    }
    return encryptedBinary.buffer.toString('base64');
  }

  /**
   * Decrypts a MongoDB CSFLE Subtype-6 encrypted payload back to its original UTF-8 string.
   */
  async decryptField(encryptedPayload) {
    if (!encryptedPayload) {
      return null;
    }
    await this.ensureReady();
    let binaryVal = encryptedPayload;
    if (typeof encryptedPayload === 'string') {
      binaryVal = new Binary(Buffer.from(encryptedPayload, 'base64'), 6);
    } else if (Buffer.isBuffer(encryptedPayload)) {
      binaryVal = new Binary(encryptedPayload, 6);
    }
    return this.clientEncryption.decrypt(binaryVal);
  }

  getStatus() {
    return {
      initialized: this.initialized,
      kmsProvider: env.kmsProvider,
      keyVaultNamespace: env.csfleKeyVaultNamespace,
      dataKeyAltName: env.csfleDataKeyAltName,
      dataKeyIdBase64: this.dataKeyId ? this.dataKeyId.toString('base64') : null,
      schemaMap: CSFLE_ENCRYPTION_SCHEMA,
      architectureNote:
        'MongoDB CSFLE runs inside the Node.js backend boundary via mongodb-client-encryption (libmongocrypt) because browser runtimes do not support native libmongocrypt.',
    };
  }
}

module.exports = {
  csfleService: new CsfleService(),
  CSFLE_ENCRYPTION_SCHEMA,
};
