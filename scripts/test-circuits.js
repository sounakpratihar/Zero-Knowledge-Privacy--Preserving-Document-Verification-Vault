const assert = require('assert');
const fs = require('fs');
const path = require('path');
const snarkjs = require('snarkjs');
const { buildPoseidon } = require('circomlibjs');

const ROOT = path.resolve(__dirname, '..');
const BUILD_DIR = path.join(ROOT, 'circuits', 'build');

async function run() {
  const poseidon = await buildPoseidon();
  const F = poseidon.F;
  const pHash = (inputs) => F.toObject(poseidon(inputs.map((x) => BigInt(x)))).toString();

  console.log('=== Testing All 4 Groth16 ZK-SNARK Circuits ===');

  // 1. Age Verification
  {
    const wasm = path.join(BUILD_DIR, 'age_verification', 'age_verification.wasm');
    const zkey = path.join(BUILD_DIR, 'age_verification', 'age_verification_final.zkey');
    const vkey = JSON.parse(fs.readFileSync(path.join(BUILD_DIR, 'age_verification', 'verification_key.json'), 'utf8'));

    const birthYear = 1995;
    const birthMonth = 5;
    const birthDay = 15;
    const birthDateNum = birthYear * 10000 + birthMonth * 100 + birthDay;
    const identitySalt = '987654321012345';
    const credentialSecret = '1122334455667788';
    const commitment = pHash([birthDateNum, identitySalt, credentialSecret]);

    const { proof, publicSignals } = await snarkjs.groth16.fullProve(
      {
        birthYear,
        birthMonth,
        birthDay,
        identitySalt,
        credentialSecret,
        currentYear: 2026,
        currentMonth: 12,
        currentDay: 15,
        minAge: 18,
        credentialCommitment: commitment,
      },
      wasm,
      zkey
    );

    const verified = await snarkjs.groth16.verify(vkey, publicSignals, proof);
    assert.strictEqual(verified, true, 'Valid age proof must verify');
    assert.strictEqual(publicSignals[1], '1', 'isEligible output must be 1');

    // Tamper public signal (minAge -> 99) -> must fail verification
    const tampered = [...publicSignals];
    tampered[5] = '99';
    const tamperedVerified = await snarkjs.groth16.verify(vkey, tampered, proof);
    assert.strictEqual(tamperedVerified, false, 'Tampered age proof must fail');

    // Underage witness must fail constraint generation
    let underageFailed = false;
    try {
      const underageDate = 2015 * 10000 + 1 * 100 + 1;
      const underageCommit = pHash([underageDate, identitySalt, credentialSecret]);
      await snarkjs.groth16.fullProve(
        {
          birthYear: 2015,
          birthMonth: 1,
          birthDay: 1,
          identitySalt,
          credentialSecret,
          currentYear: 2026,
          currentMonth: 12,
          currentDay: 15,
          minAge: 18,
          credentialCommitment: underageCommit,
        },
        wasm,
        zkey
      );
    } catch {
      underageFailed = true;
    }
    assert.strictEqual(underageFailed, true, 'Underage witness must fail circuit constraints');
    console.log('[PASS] age_verification (publicSignals:', publicSignals.length, ')');
  }

  // 2. Identity Verification
  {
    const wasm = path.join(BUILD_DIR, 'identity_verification', 'identity_verification.wasm');
    const zkey = path.join(BUILD_DIR, 'identity_verification', 'identity_verification_final.zkey');
    const vkey = JSON.parse(fs.readFileSync(path.join(BUILD_DIR, 'identity_verification', 'verification_key.json'), 'utf8'));

    const idHash = '12345678901234567890';
    const nameHash = '99887766554433221100';
    const docField = '55556666777788889999';
    const salt = '4444333322221111';
    const secret = '7777888899990000';
    const commitment = pHash([idHash, nameHash, docField, salt]);

    const { proof, publicSignals } = await snarkjs.groth16.fullProve(
      {
        identityNumberHash: idHash,
        fullNameHash: nameHash,
        documentHashField: docField,
        identitySalt: salt,
        credentialSecret: secret,
        expectedOrgNonce: '424242',
        credentialCommitment: commitment,
      },
      wasm,
      zkey
    );

    const verified = await snarkjs.groth16.verify(vkey, publicSignals, proof);
    assert.strictEqual(verified, true, 'Valid identity proof must verify');
    assert.strictEqual(publicSignals[1], '1', 'isVerified output must be 1');
    console.log('[PASS] identity_verification (publicSignals:', publicSignals.length, ')');
  }

  // 3. Accreditation Verification
  {
    const wasm = path.join(BUILD_DIR, 'accreditation_verification', 'accreditation_verification.wasm');
    const zkey = path.join(BUILD_DIR, 'accreditation_verification', 'accreditation_verification_final.zkey');
    const vkey = JSON.parse(fs.readFileSync(path.join(BUILD_DIR, 'accreditation_verification', 'verification_key.json'), 'utf8'));

    const tier = 3;
    const licenseHash = '102030405060708090';
    const expiry = 20281231;
    const salt = '555444333222111';
    const commitment = pHash([tier, licenseHash, expiry, salt]);

    const { proof, publicSignals } = await snarkjs.groth16.fullProve(
      {
        accreditationTier: tier,
        licenseNumberHash: licenseHash,
        expiryDateNum: expiry,
        accreditationSalt: salt,
        requiredTier: 2,
        currentDateNum: 20261215,
        credentialCommitment: commitment,
      },
      wasm,
      zkey
    );

    const verified = await snarkjs.groth16.verify(vkey, publicSignals, proof);
    assert.strictEqual(verified, true, 'Valid accreditation proof must verify');
    assert.strictEqual(publicSignals[1], '1', 'isAccredited output must be 1');
    console.log('[PASS] accreditation_verification (publicSignals:', publicSignals.length, ')');
  }

  // 4. Eligibility Verification
  {
    const wasm = path.join(BUILD_DIR, 'eligibility_verification', 'eligibility_verification.wasm');
    const zkey = path.join(BUILD_DIR, 'eligibility_verification', 'eligibility_verification_final.zkey');
    const vkey = JSON.parse(fs.readFileSync(path.join(BUILD_DIR, 'eligibility_verification', 'verification_key.json'), 'utf8'));

    const creditScore = 760;
    const annualIncome = 120000;
    const debtRatio = 22;
    const salt = '99112233445566';
    const commitment = pHash([creditScore, annualIncome, debtRatio, salt]);

    const { proof, publicSignals } = await snarkjs.groth16.fullProve(
      {
        creditScore,
        annualIncome,
        debtRatio,
        eligibilitySalt: salt,
        minCreditScore: 700,
        minAnnualIncome: 75000,
        maxDebtRatio: 35,
        credentialCommitment: commitment,
      },
      wasm,
      zkey
    );

    const verified = await snarkjs.groth16.verify(vkey, publicSignals, proof);
    assert.strictEqual(verified, true, 'Valid eligibility proof must verify');
    assert.strictEqual(publicSignals[1], '1', 'isQualified output must be 1');
    console.log('[PASS] eligibility_verification (publicSignals:', publicSignals.length, ')');
  }

  console.log('\nAll 4 ZK-SNARK circuit tests passed!');
  process.exit(0);
}

run().catch((err) => {
  console.error('Circuit test failed:', err);
  process.exit(1);
});
