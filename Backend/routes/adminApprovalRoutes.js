const express = require('express');
const router = express.Router();

const adminApprovalController =
    require('../controllers/adminApprovalController');

router.post(
    '/admin-approval/:id/decision',
    adminApprovalController.updateAdminRequestDecision
);

router.post(
    '/admin-approval/:id/reopen',
    adminApprovalController.reopenAdminRequest
);

module.exports = router;
