const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const vaultController = require('../controllers/vaultController');

const router = express.Router();

router.use(requireAuth);

router.get('/', vaultController.listDocuments);
router.post('/upload', upload.single('document'), vaultController.uploadDocument);
router.get('/:id', vaultController.getDocumentDetails);
router.get('/:id/download', vaultController.downloadOriginalDocument);
router.patch('/:id/verify', requireRole('Admin', 'Organization'), vaultController.verifyDocument);
router.delete('/:id', vaultController.deleteDocument);

module.exports = router;
