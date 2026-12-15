pragma circom 2.0.0;

include "../../node_modules/circomlib/circuits/comparators.circom";
include "../../node_modules/circomlib/circuits/poseidon.circom";

/**
 * IdentityVerification
 * Proves ownership of a committed identity document and secret without revealing
 * national ID hash, full name hash, document hash field, or salt.
 */
template IdentityVerification() {
    // Private inputs
    signal input identityNumberHash;
    signal input fullNameHash;
    signal input documentHashField;
    signal input identitySalt;
    signal input credentialSecret;

    // Public inputs
    signal input expectedOrgNonce;
    signal input credentialCommitment;

    // Public outputs
    signal output assertionNullifier;
    signal output isVerified;

    // Ensure credentialSecret is non-zero
    component secretNonZero = IsZero();
    secretNonZero.in <== credentialSecret;
    secretNonZero.out === 0;

    // Bind identity attributes + document hash + salt to credentialCommitment
    component commitHasher = Poseidon(4);
    commitHasher.inputs[0] <== identityNumberHash;
    commitHasher.inputs[1] <== fullNameHash;
    commitHasher.inputs[2] <== documentHashField;
    commitHasher.inputs[3] <== identitySalt;
    commitHasher.out === credentialCommitment;

    // Scoped nullifier bound to verifying organization nonce
    component nullifierHasher = Poseidon(2);
    nullifierHasher.inputs[0] <== credentialSecret;
    nullifierHasher.inputs[1] <== expectedOrgNonce;
    assertionNullifier <== nullifierHasher.out;

    isVerified <== 1;
}

component main {public [expectedOrgNonce, credentialCommitment]} = IdentityVerification();
