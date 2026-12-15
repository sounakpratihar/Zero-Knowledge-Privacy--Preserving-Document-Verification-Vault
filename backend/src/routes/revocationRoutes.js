const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const revocationController = require('../controllers/revocationController');

const router = express.Router();

router.use(requireAuth);

router.get('/', revocationController.listCredentials);
router.get('/check/:commitment', revocationController.checkCommitment);
router.post('/sweep-expired', requireRole('Admin'), revocationController.sweepExpired);
router.post('/:id/revoke', revocationController.revokeById);

module.exports = router;
