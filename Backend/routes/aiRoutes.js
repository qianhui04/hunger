const express = require('express');
const router = express.Router();

const aiController = require('../controllers/aiController');
const verifyApprovedAdmin = require('../middleware/verifyApprovedAdmin');

router.post(
    '/ai/analyze-report',
    aiController.handleNewAbuseReport
);

router.post(
    '/tickets/:ticketId/analyze',
    verifyApprovedAdmin,
    aiController.handleManualAnalysis
);

module.exports = router;