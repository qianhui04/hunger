const AdminApprovalModel = require('../models/adminApprovalModel');
const supabase = require('../config/supabase');

// Verify that the current user is an approved Super Admin.
const verifySuperAdmin = async (req) => {
    const authorization = req.headers.authorization || '';
    const token = authorization.startsWith('Bearer ')
        ? authorization.slice(7)
        : null;

    if (!token) {
        return { error: 'Authentication required.', status: 401 };
    }

    const { data: authData, error: authError } =
        await supabase.auth.getUser(token);

    if (authError || !authData?.user) {
        return { error: 'Invalid or expired session.', status: 401 };
    }

    const { data: reviewer, error: reviewerError } =
        await AdminApprovalModel.getReviewerById(authData.user.id);

    if (reviewerError) throw reviewerError;

    if (
        !reviewer ||
        reviewer.role !== 'super_admin' ||
        reviewer.status !== 'approved'
    ) {
        return {
            error: 'Only an approved Super Admin can manage applications.',
            status: 403
        };
    }

    return { reviewer };
};

// Approve or reject an application.
exports.updateAdminRequestDecision = async (req, res) => {
    try {
        const { id } = req.params;
        const { decision, role = 'admin' } = req.body;

        if (
            !id ||
            !['approved', 'rejected'].includes(decision) ||
            !['admin', 'super_admin'].includes(role)
        ) {
            return res.status(400).json({
                error: 'Invalid request ID, decision or role.'
            });
        }

        // Role selection is relevant only when approving.
        const assignedRole = decision === 'approved' ? role : 'admin';

        const auth = await verifySuperAdmin(req);

        if (auth.error) {
            return res.status(auth.status).json({
                error: auth.error
            });
        }

        const { data: applicant, error: applicantError } =
            await AdminApprovalModel.getAdminRequestById(id);

        if (applicantError) throw applicantError;

        if (!applicant) {
            return res.status(404).json({
                error: 'Applicant not found.'
            });
        }

        if (applicant.status !== 'pending') {
            return res.status(409).json({
                error: 'This request has already been processed.'
            });
        }

        const { data: updatedApplicant, error: updateError } =
            await AdminApprovalModel.updateAdminRequestDecision(
                id,
                decision,
                assignedRole
            );

        if (updateError) throw updateError;

        if (!updatedApplicant) {
            return res.status(409).json({
                error: 'This request has already been processed.'
            });
        }

        // Send notification through Power Automate.
        const flowUrl = process.env.POWER_AUTOMATE_ADMIN_NOTIFICATION_URL;

        if (!flowUrl) {
            console.error('Power Automate URL is not configured.');

            return res.status(200).json({
                message: 'Decision saved, but notification email is not configured.',
                decision,
                role: assignedRole,
                decisionSaved: true,
                emailSent: false
            });
        }

        try {
            const flowResponse = await fetch(flowUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    name: applicant.name,
                    email: applicant.email,
                    decision,
                    role: assignedRole
                })
            });

            return res.status(200).json({
                message: 'Application decision saved.',
                decision,
                role: assignedRole,
                decisionSaved: true,
                emailSent: flowResponse.ok
            });

        } catch (emailError) {
            console.error('Power Automate notification error:', emailError);

            return res.status(200).json({
                message: 'Decision saved, but notification email failed.',
                decision,
                role: assignedRole,
                decisionSaved: true,
                emailSent: false
            });
        }

    } catch (error) {
        console.error('Admin approval error:', error);

        return res.status(500).json({
            error: 'Unable to process admin request.'
        });
    }
};

// Reopen a rejected application.
exports.reopenAdminRequest = async (req, res) => {
    try {
        const { id } = req.params;

        if (!id) {
            return res.status(400).json({
                error: 'Invalid application ID.'
            });
        }

        const auth = await verifySuperAdmin(req);

        if (auth.error) {
            return res.status(auth.status).json({
                error: auth.error
            });
        }

        const { data: applicant, error: applicantError } =
            await AdminApprovalModel.getAdminRequestById(id);

        if (applicantError) throw applicantError;

        if (!applicant) {
            return res.status(404).json({
                error: 'Applicant not found.'
            });
        }

        if (applicant.status !== 'rejected') {
            return res.status(409).json({
                error: 'Only rejected applications can be reopened.'
            });
        }

        const { data, error } =
            await AdminApprovalModel.reopenAdminRequest(id);

        if (error) throw error;

        if (!data) {
            return res.status(409).json({
                error: 'Unable to reopen this application.'
            });
        }

        return res.status(200).json({
            message: 'Application reopened successfully.',
            applicant: data
        });

    } catch (error) {
        console.error('Reopen application error:', error);

        return res.status(500).json({
            error: 'Unable to reopen application.'
        });
    }
};
