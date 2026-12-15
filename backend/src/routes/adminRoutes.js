const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const adminController = require('../controllers/adminController');

const router = express.Router();

router.use(requireAuth);

router.get('/csfle-status', adminController.getCsfleStatus);
router.get('/organizations', adminController.listOrganizations);

router.get('/metrics', requireRole('Admin'), adminController.getDashboardMetrics);
router.get('/users', requireRole('Admin'), adminController.listUsers);
router.patch('/users/:id', requireRole('Admin'), adminController.updateUser);
router.post('/organizations', requireRole('Admin'), adminController.createOrganization);
router.patch('/organizations/:id', requireRole('Admin'), adminController.updateOrganization);

module.exports = router;
