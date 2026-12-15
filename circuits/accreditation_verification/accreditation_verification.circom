pragma circom 2.0.0;

include "../../node_modules/circomlib/circuits/comparators.circom";
include "../../node_modules/circomlib/circuits/poseidon.circom";

/**
 * AccreditationVerification
 * Proves holder possesses an accreditation tier >= requiredTier and
 * credential expiryDateNum >= currentDateNum without revealing tier,
 * license number hash, or expiry date.
 */
template AccreditationVerification() {
    // Private inputs
    signal input accreditationTier;
    signal input licenseNumberHash;
    signal input expiryDateNum;
    signal input accreditationSalt;

    // Public inputs
    signal input requiredTier;
    signal input currentDateNum;
    signal input credentialCommitment;

    // Public outputs
    signal output accreditationNullifier;
    signal output isAccredited;

    // Tier threshold check
    component tierCheck = GreaterEqThan(16);
    tierCheck.in[0] <== accreditationTier;
    tierCheck.in[1] <== requiredTier;
    tierCheck.out === 1;

    // Non-expiration check
    component expiryCheck = GreaterEqThan(32);
    expiryCheck.in[0] <== expiryDateNum;
    expiryCheck.in[1] <== currentDateNum;
    expiryCheck.out === 1;

    // Commitment verification
    component commitHasher = Poseidon(4);
    commitHasher.inputs[0] <== accreditationTier;
    commitHasher.inputs[1] <== licenseNumberHash;
    commitHasher.inputs[2] <== expiryDateNum;
    commitHasher.inputs[3] <== accreditationSalt;
    commitHasher.out === credentialCommitment;

    // Nullifier bound to licenseNumberHash and requiredTier
    component nullifierHasher = Poseidon(2);
    nullifierHasher.inputs[0] <== licenseNumberHash;
    nullifierHasher.inputs[1] <== requiredTier;
    accreditationNullifier <== nullifierHasher.out;

    isAccredited <== 1;
}

component main {public [requiredTier, currentDateNum, credentialCommitment]} = AccreditationVerification();
