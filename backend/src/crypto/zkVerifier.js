const fs = require('fs');
const path = require('path');
const snarkjs = require('snarkjs');
const { buildPoseidon } = require('circomlibjs');

const KEYS_DIR = path.resolve(__dirname, 'keys');
const CIRCUITS_BUILD_DIR = path.resolve(__dirname, '../../../circuits/build');

const CIRCUIT_CONFIGS = {
  age_verification: {
    expectedSignalCount: 7,
    parseSignals(signals) {
      return {
        nullifierHash: signals[0],
        isEligible: signals[1] === '1',
        currentYear: Number(signals[2]),
        currentMonth: Number(signals[3]),
        currentDay: Number(signals[4]),
        minAge: Number(signals[5]),
        credentialCommitment: signals[6],
      };
    },
  },
  identity_verification: {
    expectedSignalCount: 4,
    parseSignals(signals) {
      return {
        assertionNullifier: signals[0],
        isVerified: signals[1] === '1',
        expectedOrgNonce: signals[2],
        credentialCommitment: signals[3],
      };
    },
  },
  accreditation_verification: {
    expectedSignalCount: 5,
    parseSignals(signals) {
      return {
        accreditationNullifier: signals[0],
        isAccredited: signals[1] === '1',
        requiredTier: Number(signals[2]),
        currentDateNum: Number(signals[3]),
        credentialCommitment: signals[4],
      };
    },
  },
  eligibility_verification: {
    expectedSignalCount: 6,
    parseSignals(signals) {
      return {
        eligibilityNullifier: signals[0],
        isQualified: signals[1] === '1',
        minCreditScore: Number(signals[2]),
        minAnnualIncome: Number(signals[3]),
        maxDebtRatio: Number(signals[4]),
        credentialCommitment: signals[5],
      };
    },
  },
};

const verificationKeysCache = new Map();
let poseidonInstancePromise = null;

function getVerificationKey(circuitType) {
  if (!CIRCUIT_CONFIGS[circuitType]) {
    throw new Error(`Unsupported circuit type: ${circuitType}`);
  }
  if (verificationKeysCache.has(circuitType)) {
    return verificationKeysCache.get(circuitType);
  }
  const vkeyPath = path.join(KEYS_DIR, circuitType, 'verification_key.json');
  if (!fs.existsSync(vkeyPath)) {
    throw new Error(`Verification key missing for ${circuitType}. Run "npm run setup:keys".`);
  }
  const vkey = JSON.parse(fs.readFileSync(vkeyPath, 'utf8'));
  verificationKeysCache.set(circuitType, vkey);
  return vkey;
}

function validateProofStructure(proof, publicSignals, circuitType) {
  const cfg = CIRCUIT_CONFIGS[circuitType];
  if (!cfg) {
    return { valid: false, error: `Unsupported circuitType: ${circuitType}` };
  }
  if (!proof || typeof proof !== 'object') {
    return { valid: false, error: 'Proof object is required' };
  }
  if (!Array.isArray(proof.pi_a) || proof.pi_a.length < 2) {
    return { valid: false, error: 'Malformed proof.pi_a array' };
  }
  if (!Array.isArray(proof.pi_b) || proof.pi_b.length < 2) {
    return { valid: false, error: 'Malformed proof.pi_b array' };
  }
  if (!Array.isArray(proof.pi_c) || proof.pi_c.length < 2) {
    return { valid: false, error: 'Malformed proof.pi_c array' };
  }
  if (proof.protocol && proof.protocol !== 'groth16') {
    return { valid: false, error: `Unsupported protocol ${proof.protocol}; expected groth16` };
  }
  if (!Array.isArray(publicSignals) || publicSignals.length !== cfg.expectedSignalCount) {
    return {
      valid: false,
      error: `Expected ${cfg.expectedSignalCount} publicSignals for ${circuitType}, received ${
        Array.isArray(publicSignals) ? publicSignals.length : 0
      }`,
    };
  }
  for (const sig of publicSignals) {
    if (typeof sig !== 'string' && typeof sig !== 'number') {
      return { valid: false, error: 'Each public signal must be a numeric string or number' };
    }
    if (!/^\d+$/.test(String(sig))) {
      return { valid: false, error: 'Public signals must be valid field element decimal strings' };
    }
  }
  return { valid: true };
}

async function verifyGroth16Proof(circuitType, proof, publicSignals) {
  const structure = validateProofStructure(proof, publicSignals, circuitType);
  if (!structure.valid) {
    return {
      verified: false,
      reason: structure.error,
      parsedClaims: null,
    };
  }

  const normalizedSignals = publicSignals.map((s) => String(s));
  const vKey = getVerificationKey(circuitType);
  const start = Date.now();
  let cryptographicResult = false;

  try {
    cryptographicResult = await snarkjs.groth16.verify(vKey, normalizedSignals, proof);
  } catch (err) {
    return {
      verified: false,
      reason: `Cryptographic verification error: ${err.message}`,
      parsedClaims: null,
      latencyMs: Date.now() - start,
    };
  }

  const parsedClaims = CIRCUIT_CONFIGS[circuitType].parseSignals(normalizedSignals);
  const assertionPassed =
    parsedClaims.isEligible === true ||
    parsedClaims.isVerified === true ||
    parsedClaims.isAccredited === true ||
    parsedClaims.isQualified === true;

  if (!cryptographicResult || !assertionPassed) {
    return {
      verified: false,
      reason: !cryptographicResult
        ? 'Groth16 pairing verification failed'
        : 'Circuit assertion output signal did not evaluate to 1',
      parsedClaims,
      latencyMs: Date.now() - start,
    };
  }

  return {
    verified: true,
    reason: 'Groth16 zero-knowledge proof cryptographically verified',
    parsedClaims,
    latencyMs: Date.now() - start,
  };
}

async function generateGroth16Proof(circuitType, input) {
  if (!CIRCUIT_CONFIGS[circuitType]) {
    throw new Error(`Unsupported circuitType: ${circuitType}`);
  }
  const wasmPath = path.join(CIRCUITS_BUILD_DIR, circuitType, `${circuitType}.wasm`);
  const zkeyPath = path.join(CIRCUITS_BUILD_DIR, circuitType, `${circuitType}_final.zkey`);
  if (!fs.existsSync(wasmPath) || !fs.existsSync(zkeyPath)) {
    throw new Error(`Compiled circuit artifacts not found for ${circuitType}`);
  }
  const start = Date.now();
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, wasmPath, zkeyPath);
  const parsedClaims = CIRCUIT_CONFIGS[circuitType].parseSignals(publicSignals.map(String));
  return {
    proof,
    publicSignals: publicSignals.map(String),
    parsedClaims,
    latencyMs: Date.now() - start,
  };
}

async function computePoseidonCommitment(inputs) {
  if (!poseidonInstancePromise) {
    poseidonInstancePromise = buildPoseidon();
  }
  const poseidon = await poseidonInstancePromise;
  const hash = poseidon(inputs.map((v) => BigInt(v)));
  return poseidon.F.toObject(hash).toString();
}

module.exports = {
  CIRCUIT_CONFIGS,
  verifyGroth16Proof,
  generateGroth16Proof,
  validateProofStructure,
  computePoseidonCommitment,
};
