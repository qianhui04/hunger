
const AdminApprovalModel = require('../models/adminApprovalModel');
const supabase = require('../config/supabase');

exports.updateAdminRequestDecision = async (req, res) => {
    try {
        const { id } = req.params;
        const { decision } = req.body;

        // Validate request.
        if (!id || !['approved', 'rejected'].includes(decision)) {
            return res.status(400).json({
                error: 'Invalid request ID or decision.'
            });
        }

        // Check Power Automate configuration.
        const flowUrl = process.env.POWER_AUTOMATE_ADMIN_NOTIFICATION_URL;

        if (!flowUrl) {
            return res.status(500).json({
                error: 'Email notification service is not configured.'
            });
        }

        // Verify logged-in user.
        const authorization = req.headers.authorization || '';
        const token = authorization.startsWith('Bearer ')
            ? authorization.slice(7)
            : null;

        if (!token) {
            return res.status(401).json({
                error: 'Authentication required.'
            });
        }

        const { data: authData, error: authError } =
            await supabase.auth.getUser(token);

        if (authError || !authData?.user) {
            return res.status(401).json({
                error: 'Invalid or expired session.'
            });
        }

        // Verify that the reviewer is an approved super admin.
        const { data: reviewer, error: reviewerError } =
            await AdminApprovalModel.getReviewerById(authData.user.id);

        if (reviewerError) throw reviewerError;

        if (
            !reviewer ||
            reviewer.role !== 'super_admin' ||
            reviewer.status !== 'approved'
        ) {
            return res.status(403).json({
                error: 'Only an approved super admin can process requests.'
            });
        }

        // Retrieve applicant information.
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

        // Update applicant status.
        const { data, error: updateError } =
            await AdminApprovalModel.updateAdminRequestStatus(id, decision);

        if (updateError) throw updateError;

        if (!data || data.length === 0) {
            return res.status(409).json({
                error: 'This request has already been processed.'
            });
        }

        // Send notification through Power Automate.
        try {
            const flowResponse = await fetch(flowUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    name: applicant.name,
                    email: applicant.email,
                    decision: decision
                })
            });

            if (!flowResponse.ok) {
                console.error(
                    'Power Automate request failed:',
                    flowResponse.status
                );

                return res.status(200).json({
                    message: 'Decision saved, but notification email failed.',
                    decision,
                    decisionSaved: true,
                    emailSent: false
                });
            }

            return res.status(200).json({
                message: 'Decision saved and notification request accepted.',
                decision,
                decisionSaved: true,
                emailSent: true
            });

        } catch (emailError) {
            console.error('Power Automate notification error:', emailError);

            return res.status(200).json({
                message: 'Decision saved, but notification email failed.',
                decision,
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
