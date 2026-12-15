const path = require('path');
const crypto = require('crypto');
const dotenv = require('dotenv');

// Load backend/.env first, falling back to root .env if present
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const NODE_ENV = process.env.NODE_ENV || 'development';
const IS_PROD = NODE_ENV === 'production';

function requireOrDevFallback(key, fallbackGenerator) {
  const val = process.env[key];
  if (val && val.trim().length > 0) {
    return val.trim();
  }
  if (IS_PROD) {
    throw new Error(`Missing required production environment variable: ${key}`);
  }
  return fallbackGenerator();
}

// Deterministic per-host dev fallback only when .env is absent so restarts remain consistent in dev
const devSeed = crypto
  .createHash('sha256')
  .update(`zk-vault-dev-seed:${path.resolve(__dirname, '../..')}`)
  .digest();

const env = {
  nodeEnv: NODE_ENV,
  isProd: IS_PROD,
  port: parseInt(process.env.PORT || '5000', 10),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',

  jwtSecret: requireOrDevFallback(
    'JWT_SECRET',
    () => crypto.createHash('sha256').update(Buffer.concat([devSeed, Buffer.from('jwt')])).digest('hex')
  ),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  jwtRefreshSecret: requireOrDevFallback(
    'JWT_REFRESH_SECRET',
    () => crypto.createHash('sha256').update(Buffer.concat([devSeed, Buffer.from('refresh')])).digest('hex')
  ),
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS || '10', 10),

  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/zk_document_vault',
  mongoDbName: process.env.MONGODB_DB_NAME || 'zk_document_vault',

  kmsProvider: (process.env.KMS_PROVIDER || 'local').toLowerCase(),
  csfleKeyVaultNamespace: process.env.CSFLE_KEY_VAULT_NAMESPACE || 'encryption.__keyVault',
  csfleDataKeyAltName: process.env.CSFLE_DATA_KEY_ALT_NAME || 'vault-pii-dek',
  csfleLocalMasterKey: requireOrDevFallback('CSFLE_LOCAL_MASTER_KEY', () => {
    // 96-byte master key required by MongoDB CSFLE local KMS provider
    const k1 = crypto.createHash('sha512').update(Buffer.concat([devSeed, Buffer.from('csfle-1')])).digest();
    const k2 = crypto.createHash('sha512').update(Buffer.concat([devSeed, Buffer.from('csfle-2')])).digest();
    return Buffer.concat([k1, k2.subarray(0, 32)]).toString('base64');
  }),

  awsRegion: process.env.AWS_REGION || 'us-east-1',
  awsAccessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
  awsSecretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
  awsKmsKeyArn: process.env.AWS_KMS_KEY_ARN || '',

  vaultAddr: process.env.VAULT_ADDR || 'http://127.0.0.1:8200',
  vaultToken: process.env.VAULT_TOKEN || '',
  vaultTransitMount: process.env.VAULT_TRANSIT_MOUNT || 'transit',
  vaultTransitKey: process.env.VAULT_TRANSIT_KEY || 'zk-vault-cmk',

  maxFileSizeBytes: parseInt(process.env.MAX_FILE_SIZE_BYTES || String(5 * 1024 * 1024), 10),
  mpaDefaultRequiredApprovals: parseInt(process.env.MPA_DEFAULT_REQUIRED_APPROVALS || '2', 10),

  rateLimitWindowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || String(15 * 60 * 1000), 10),
  rateLimitMaxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '300', 10),
  authRateLimitMax: parseInt(process.env.AUTH_RATE_LIMIT_MAX || '30', 10),
};

module.exports = env;
