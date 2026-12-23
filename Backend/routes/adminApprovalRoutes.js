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

router.post(
    '/admin-management/super-admin',
    adminApprovalController.createSuperAdmin
);

module.exports = router;
