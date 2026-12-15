const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const snarkjs = require('snarkjs');

const ROOT = path.resolve(__dirname, '..');
const BUILD_DIR = path.join(ROOT, 'circuits', 'build');
const PTAU_DIR = path.join(BUILD_DIR, 'ptau');
const FRONTEND_ZK_DIR = path.join(ROOT, 'frontend', 'public', 'zk');
const BACKEND_KEYS_DIR = path.join(ROOT, 'backend', 'src', 'crypto', 'keys');

const CIRCUITS = [
  'age_verification',
  'identity_verification',
  'accreditation_verification',
  'eligibility_verification',
];

// Power 12 supports up to 2^12 = 4096 R1CS constraints per circuit
const PTAU_POWER = 12;

async function ensurePowersOfTau() {
  fs.mkdirSync(PTAU_DIR, { recursive: true });
  const ptau0 = path.join(PTAU_DIR, `pot${PTAU_POWER}_0000.ptau`);
  const ptau1 = path.join(PTAU_DIR, `pot${PTAU_POWER}_0001.ptau`);
  const ptauFinal = path.join(PTAU_DIR, `pot${PTAU_POWER}_final.ptau`);

  if (fs.existsSync(ptauFinal)) {
    console.log(`[PTAU] Reusing existing ${ptauFinal}`);
    return ptauFinal;
  }

  console.log(`[PTAU] Generating BN128 Powers of Tau (2^${PTAU_POWER} constraints)...`);
  const bn128 = await snarkjs.curves.getCurveFromName('bn128');
  await snarkjs.powersOfTau.newAccumulator(bn128, PTAU_POWER, ptau0);

  const entropy1 = crypto.randomBytes(32).toString('hex');
  await snarkjs.powersOfTau.contribute(
    ptau0,
    ptau1,
    'Knowledge-ZK-Vault-Phase1-Contribution',
    entropy1
  );

  await snarkjs.powersOfTau.preparePhase2(ptau1, ptauFinal);

  // Clean intermediate ptau files to keep repository light
  if (fs.existsSync(ptau0)) fs.unlinkSync(ptau0);
  if (fs.existsSync(ptau1)) fs.unlinkSync(ptau1);

  console.log(`[PTAU] Phase 2 PTAU ready: ${ptauFinal}`);
  return ptauFinal;
}

async function setupCircuitKeys(circuitName, ptauFinal) {
  const circuitBuild = path.join(BUILD_DIR, circuitName);
  const r1csPath = path.join(circuitBuild, `${circuitName}.r1cs`);
  const wasmPath = path.join(circuitBuild, `${circuitName}.wasm`);

  if (!fs.existsSync(r1csPath) || !fs.existsSync(wasmPath)) {
    throw new Error(`Missing compiled R1CS/WASM for ${circuitName}. Run "npm run compile:circuits" first.`);
  }

  const zkey0 = path.join(circuitBuild, `${circuitName}_0000.zkey`);
  const zkeyFinal = path.join(circuitBuild, `${circuitName}_final.zkey`);
  const vkeyPath = path.join(circuitBuild, 'verification_key.json');

  console.log(`\n[Setup] Generating Groth16 keys for ${circuitName}...`);
  await snarkjs.zKey.newZKey(r1csPath, ptauFinal, zkey0);

  const phase2Entropy = crypto.randomBytes(32).toString('hex');
  await snarkjs.zKey.contribute(
    zkey0,
    zkeyFinal,
    `Knowledge-ZK-Vault-${circuitName}-Phase2`,
    phase2Entropy
  );

  if (fs.existsSync(zkey0)) fs.unlinkSync(zkey0);

  const vKey = await snarkjs.zKey.exportVerificationKey(zkeyFinal);
  fs.writeFileSync(vkeyPath, JSON.stringify(vKey, null, 2));

  const validSetup = await snarkjs.zKey.verifyFromR1cs(r1csPath, ptauFinal, zkeyFinal);
  if (!validSetup) {
    throw new Error(`Trusted setup verification failed for ${circuitName}`);
  }

  // Publish browser-ready WASM + final zkey to frontend/public/zk/<circuit>/
  const feDir = path.join(FRONTEND_ZK_DIR, circuitName);
  fs.mkdirSync(feDir, { recursive: true });
  fs.copyFileSync(wasmPath, path.join(feDir, `${circuitName}.wasm`));
  fs.copyFileSync(zkeyFinal, path.join(feDir, `${circuitName}_final.zkey`));
  fs.copyFileSync(vkeyPath, path.join(feDir, 'verification_key.json'));

  // Publish backend verification key to backend/src/crypto/keys/<circuit>/
  const beDir = path.join(BACKEND_KEYS_DIR, circuitName);
  fs.mkdirSync(beDir, { recursive: true });
  fs.copyFileSync(vkeyPath, path.join(beDir, 'verification_key.json'));

  console.log(`[OK] ${circuitName} keys verified & published to frontend/public/zk & backend/src/crypto/keys`);
}

async function main() {
  console.log('=== Groth16 Trusted Setup & Key Generation ===');
  const ptauFinal = await ensurePowersOfTau();
  for (const name of CIRCUITS) {
    await setupCircuitKeys(name, ptauFinal);
  }
  console.log('\nAll proving and verification keys generated and verified.');
  process.exit(0);
}

main().catch((err) => {
  console.error('Setup failed:', err);
  process.exit(1);
});
