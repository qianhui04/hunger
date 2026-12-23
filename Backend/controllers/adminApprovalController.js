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

// Manually create a Super Admin and send a secure invitation.
exports.createSuperAdmin = async (req, res) => {
    let invitedUserId = null;

    try {
        // 1. Verify the person making this request.
        const auth = await verifySuperAdmin(req);

        if (auth.error) {
            return res.status(auth.status).json({
                error: auth.error
            });
        }

        // 2. Validate submitted details.
        const { name, email, studentId } = req.body;

        if (
            typeof name !== 'string' ||
            typeof email !== 'string' ||
            typeof studentId !== 'string' ||
            !name.trim() ||
            !email.trim() ||
            !studentId.trim()
        ) {
            return res.status(400).json({
                error: 'Please provide the name, UM email and student/staff ID.'
            });
        }

        const normalizedEmail = email.toLowerCase().trim();

        if (
            !normalizedEmail.endsWith('@um.edu.my') &&
            !normalizedEmail.endsWith('@siswa.um.edu.my')
        ) {
            return res.status(400).json({
                error: 'Please use an official UM email address.'
            });
        }

        // 3. Require the invitation redirect URL.
        const inviteRedirectUrl =
            process.env.ADMIN_INVITE_REDIRECT_URL;

        if (!inviteRedirectUrl) {
            return res.status(500).json({
                error: 'Admin invitation redirect URL is not configured.'
            });
        }

        // 4. Prevent duplicate admin profiles.
        const { data: existingProfile, error: lookupError } =
            await AdminApprovalModel.getAdminProfileByEmail(normalizedEmail);

        if (lookupError) throw lookupError;

        if (existingProfile) {
            return res.status(409).json({
                error: 'An admin profile already exists for this email address.'
            });
        }

        // 5. Create the Supabase Auth account and send an invitation.
        const { data: inviteData, error: inviteError } =
            await supabase.auth.admin.inviteUserByEmail(
                normalizedEmail,
                {
                    data: {
                        name: name.trim()
                    },
                    redirectTo: inviteRedirectUrl
                }
            );

        if (inviteError) {
            return res.status(400).json({
                error: inviteError.message
            });
        }

        if (!inviteData?.user) {
            return res.status(500).json({
                error: 'Unable to create the invited Auth account.'
            });
        }

        invitedUserId = inviteData.user.id;

        // 6. Create the approved Super Admin profile.
        const { data: profile, error: profileError } =
            await AdminApprovalModel.createSuperAdminProfile({
                id: invitedUserId,
                email: normalizedEmail,
                name: name.trim(),
                studentId: studentId.trim()
            });

        if (profileError) {
            throw profileError;
        }

        return res.status(201).json({
            message: 'Super Admin account created. An invitation email has been sent.',
            account: profile,
            invitationSent: true
        });

    } catch (error) {
        console.error('Create Super Admin error:', error);

        // Roll back the newly invited Auth account if profile creation failed.
        if (invitedUserId) {
            const { error: rollbackError } =
                await supabase.auth.admin.deleteUser(invitedUserId);

            if (rollbackError) {
                console.error(
                    'Super Admin creation rollback failed:',
                    rollbackError
                );
            }
        }

        return res.status(500).json({
            error: 'Unable to create the Super Admin account.'
        });
    }
};

// Retrieve all admin applications.
exports.getAdminApplications = async (req, res) => {
    try {
        const auth = await verifySuperAdmin(req);

        if (auth.error) {
            return res.status(auth.status).json({
                error: auth.error
            });
        }

        const { data, error } =
            await AdminApprovalModel.getAdminApplications();

        if (error) throw error;

        return res.status(200).json({
            applications: data ?? []
        });

    } catch (error) {
        console.error('Get admin applications error:', error);

        return res.status(500).json({
            error: 'Unable to retrieve admin applications.'
        });
    }
};

// Complete the Super Admin invitation after the password is successfully saved.
exports.completeSuperAdminInvitation = async (req, res) => {
    try {
        // 1. Verify the current Supabase Auth session.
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

        const userId = authData.user.id;

        // 2. Retrieve the matching Super Admin profile.
        const { data: profile, error: profileError } = await supabase
            .from('admin_profiles')
            .select('id, role, status, invitation_completed_at')
            .eq('id', userId)
            .maybeSingle();

        if (profileError) throw profileError;

        if (!profile) {
            return res.status(404).json({
                error: 'Admin profile not found.'
            });
        }

        if (
            profile.role !== 'super_admin' ||
            profile.status !== 'approved'
        ) {
            return res.status(403).json({
                error: 'Only an approved Super Admin can complete this invitation.'
            });
        }

        // 3. Prevent an already completed invitation from being processed again.
        if (profile.invitation_completed_at) {
            return res.status(409).json({
                error: 'This invitation has already been completed.'
            });
        }

        // 4. Mark the invitation as completed.
        const { data: updatedProfile, error: updateError } =
            await supabase
                .from('admin_profiles')
                .update({
                    invitation_completed_at: new Date().toISOString()
                })
                .eq('id', userId)
                .is('invitation_completed_at', null)
                .select('id, invitation_completed_at')
                .maybeSingle();

        if (updateError) throw updateError;

        if (!updatedProfile) {
            return res.status(409).json({
                error: 'Invitation completion could not be recorded. Please try again.'
            });
        }

        return res.status(200).json({
            message: 'Super Admin invitation completed successfully.',
            invitationCompletedAt: updatedProfile.invitation_completed_at
        });

    } catch (error) {
        console.error('Complete Super Admin invitation error:', error);

        return res.status(500).json({
            error: 'Unable to complete the Super Admin invitation.'
        });
    }
};