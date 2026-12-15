pragma circom 2.0.0;

include "../../node_modules/circomlib/circuits/comparators.circom";
include "../../node_modules/circomlib/circuits/poseidon.circom";

/**
 * EligibilityVerification
 * Proves numeric credit & financial eligibility:
 *   creditScore >= minCreditScore
 *   annualIncome >= minAnnualIncome
 *   debtRatio <= maxDebtRatio
 * without disclosing exact credit score, income, or debt-to-income ratio.
 */
template EligibilityVerification() {
    // Private inputs
    signal input creditScore;
    signal input annualIncome;
    signal input debtRatio;
    signal input eligibilitySalt;

    // Public inputs
    signal input minCreditScore;
    signal input minAnnualIncome;
    signal input maxDebtRatio;
    signal input credentialCommitment;

    // Public outputs
    signal output eligibilityNullifier;
    signal output isQualified;

    component scoreCheck = GreaterEqThan(32);
    scoreCheck.in[0] <== creditScore;
    scoreCheck.in[1] <== minCreditScore;
    scoreCheck.out === 1;

    component incomeCheck = GreaterEqThan(32);
    incomeCheck.in[0] <== annualIncome;
    incomeCheck.in[1] <== minAnnualIncome;
    incomeCheck.out === 1;

    component debtCheck = LessEqThan(16);
    debtCheck.in[0] <== debtRatio;
    debtCheck.in[1] <== maxDebtRatio;
    debtCheck.out === 1;

    component commitHasher = Poseidon(4);
    commitHasher.inputs[0] <== creditScore;
    commitHasher.inputs[1] <== annualIncome;
    commitHasher.inputs[2] <== debtRatio;
    commitHasher.inputs[3] <== eligibilitySalt;
    commitHasher.out === credentialCommitment;

    component nullifierHasher = Poseidon(2);
    nullifierHasher.inputs[0] <== eligibilitySalt;
    nullifierHasher.inputs[1] <== minCreditScore;
    eligibilityNullifier <== nullifierHasher.out;

    isQualified <== 1;
}

component main {public [minCreditScore, minAnnualIncome, maxDebtRatio, credentialCommitment]} = EligibilityVerification();
