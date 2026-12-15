const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const approvalController = require('../controllers/approvalController');

const router = express.Router();

router.use(requireAuth);

router.get('/', approvalController.listApprovalRequests);
router.post('/', approvalController.createRequest);
router.post('/:id/vote', requireRole('Admin', 'Organization'), approvalController.voteOnRequest);

module.exports = router;
