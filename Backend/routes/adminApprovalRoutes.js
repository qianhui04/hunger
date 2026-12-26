const express = require('express');
const router = express.Router();

const adminApprovalController =
    require('../controllers/adminApprovalController');

router.get(
    '/admin-approval/applications',
    adminApprovalController.getAdminApplications
);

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

router.get(
    '/admin-management/super-admin/verify-invitation',
    adminApprovalController.verifySuperAdminInvitation
);

router.post(
    '/admin-management/super-admin/complete-invitation',
    adminApprovalController.completeSuperAdminInvitation
);

router.post(
    '/admin-management/super-admin/complete-invitation',
    adminApprovalController.completeSuperAdminInvitation
);

router.delete(
    '/admin-management/admins/:id',
    adminApprovalController.deleteAdminAccount
);

router.post(
    '/admin-management/super-admin/:id/resend-setup-link',
    adminApprovalController.resendSuperAdminSetupLink
);

module.exports = router;
