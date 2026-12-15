pragma circom 2.0.0;

include "../../node_modules/circomlib/circuits/comparators.circom";
include "../../node_modules/circomlib/circuits/poseidon.circom";

/**
 * AgeVerification
 * Proves that a holder's private birth date satisfies age >= minAge
 * relative to currentYear/currentMonth/currentDay without revealing DOB.
 * Also binds the DOB to a public Poseidon commitment and outputs a scoped nullifier.
 */
template AgeVerification() {
    // Private inputs
    signal input birthYear;
    signal input birthMonth;
    signal input birthDay;
    signal input identitySalt;
    signal input credentialSecret;

    // Public inputs
    signal input currentYear;
    signal input currentMonth;
    signal input currentDay;
    signal input minAge;
    signal input credentialCommitment;

    // Public outputs
    signal output nullifierHash;
    signal output isEligible;

    // Sanity bounds on birth date components
    component yearMin = GreaterEqThan(16);
    yearMin.in[0] <== birthYear;
    yearMin.in[1] <== 1900;
    yearMin.out === 1;

    component monthMin = GreaterEqThan(8);
    monthMin.in[0] <== birthMonth;
    monthMin.in[1] <== 1;
    monthMin.out === 1;

    component monthMax = LessEqThan(8);
    monthMax.in[0] <== birthMonth;
    monthMax.in[1] <== 12;
    monthMax.out === 1;

    component dayMin = GreaterEqThan(8);
    dayMin.in[0] <== birthDay;
    dayMin.in[1] <== 1;
    dayMin.out === 1;

    component dayMax = LessEqThan(8);
    dayMax.in[0] <== birthDay;
    dayMax.in[1] <== 31;
    dayMax.out === 1;

    // Exact YYYYMMDD comparison: birthDateNum <= (currentYear - minAge) * 10000 + currentMonth * 100 + currentDay
    signal birthDateNum;
    birthDateNum <== birthYear * 10000 + birthMonth * 100 + birthDay;

    signal cutoffYear;
    cutoffYear <== currentYear - minAge;

    signal cutoffDateNum;
    cutoffDateNum <== cutoffYear * 10000 + currentMonth * 100 + currentDay;

    component ageCheck = LessEqThan(32);
    ageCheck.in[0] <== birthDateNum;
    ageCheck.in[1] <== cutoffDateNum;
    ageCheck.out === 1;

    // Verify Poseidon commitment matches the private credential
    component commitHasher = Poseidon(3);
    commitHasher.inputs[0] <== birthDateNum;
    commitHasher.inputs[1] <== identitySalt;
    commitHasher.inputs[2] <== credentialSecret;
    commitHasher.out === credentialCommitment;

    // Deterministic nullifier scoped to minAge
    component nullifierHasher = Poseidon(2);
    nullifierHasher.inputs[0] <== credentialSecret;
    nullifierHasher.inputs[1] <== minAge;
    nullifierHash <== nullifierHasher.out;

    isEligible <== 1;
}

component main {public [currentYear, currentMonth, currentDay, minAge, credentialCommitment]} = AgeVerification();
