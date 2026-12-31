const express = require('express');
const router = express.Router();
const verifyApprovedAdmin = require('../middleware/verifyApprovedAdmin');
const abuseSafetyController = require('../controllers/abuseSafetyController');
const {
    validateTicketId,
    validateTicketStatus
} = require('../middleware/abuseSafetyValidation');

router.get('/tickets', verifyApprovedAdmin, abuseSafetyController.getAllTickets);
router.get('/tickets/statistics', verifyApprovedAdmin, abuseSafetyController.getTicketStatistics);
router.get('/tickets/:id', verifyApprovedAdmin, validateTicketId, abuseSafetyController.getTicketDetails);
router.get('/tickets/reports/:id', verifyApprovedAdmin, validateTicketId, abuseSafetyController.getReportsByMasterTicketId);

router.put(
    '/tickets/:id/status',
    verifyApprovedAdmin,
    validateTicketId,
    validateTicketStatus,
    abuseSafetyController.updateTicketStatus
);

module.exports = router;