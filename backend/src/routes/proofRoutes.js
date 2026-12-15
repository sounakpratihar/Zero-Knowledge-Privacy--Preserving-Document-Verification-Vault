const express = require('express');
const { requireAuth } = require('../middleware/auth');
const proofController = require('../controllers/proofController');

const router = express.Router();

router.use(requireAuth);

router.post('/commitment', proofController.computeCommitmentEndpoint);
router.post('/generate', proofController.generateProof);
router.post('/verify', proofController.verifyProof);
router.get('/history', proofController.getProofHistory);
router.get('/:id', proofController.getProofById);

module.exports = router;
