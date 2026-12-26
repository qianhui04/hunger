const AdminApprovalModel = require('../models/adminApprovalModel');
const supabase = require('../config/supabase');
// Convert system errors into user-friendly messages.
const getFriendlyErrorMessage = (error, fallback) => {
    const message = String(error?.message || '').toLowerCase();
    const code = error?.code;

    // Invalid account ID.
    if (message.includes('expected parameter to be uuid')) {
        return 'This account could not be verified. Please contact the system administrator.';
    }

    // Supabase Auth account does not exist.
    if (message.includes('user not found')) {
        return 'The account could not be found. It may have already been deleted.';
    }

    // Network or connection issues.
    if (
        message.includes('fetch failed') ||
        message.includes('network') ||
        message.includes('timeout')
    ) {
        return 'Unable to connect to the server. Please check your connection and try again.';
    }

    return fallback;
};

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
    if (authError) {
        console.error('Supabase getUser error:', authError);
    }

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
            error: getFriendlyErrorMessage(
                error,
                'Unable to update this application. Please refresh and try again.'
            )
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
            error: getFriendlyErrorMessage(
                error,
                'Unable to reopen this application. Please try again.'
            )
        });
    }
};

// Manually create a Super Admin and send a secure invitation.
exports.createSuperAdmin = async (req, res) => {
    let invitedUserId = null;
    let registryAddedByThisRequest = false;
    let normalizedEmail = null;

    try {
        // 1. Verify the current user is an approved Super Admin.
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

        normalizedEmail = email.toLowerCase().trim();

        if (
            !normalizedEmail.endsWith('@um.edu.my') &&
            !normalizedEmail.endsWith('@siswa.um.edu.my')
        ) {
            return res.status(400).json({
                error: 'Please use an official UM email address.'
            });
        }

        const inviteRedirectUrl = process.env.ADMIN_INVITE_REDIRECT_URL;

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

        // 5. Check whether the email is already authorised.
        const {
            data: existingRegistryEntry,
            error: registryLookupError
        } = await AdminApprovalModel.getSuperAdminRegistryByEmail(
            normalizedEmail
        );

        if (registryLookupError) throw registryLookupError;

        // 6. Add the email to the registry if it does not already exist.
        // The database trigger uses this registry to assign
        // super_admin / approved during profile insertion.
        if (!existingRegistryEntry) {
            const { error: registryInsertError } =
                await AdminApprovalModel.addSuperAdminToRegistry(
                    normalizedEmail
                );

            if (registryInsertError) throw registryInsertError;

            registryAddedByThisRequest = true;
        }

        // 7. Create the Supabase Auth account.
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
            console.error('Supabase invitation error:', inviteError);

            const error = new Error(inviteError.message);

            error.friendlyMessage =
                inviteError.code === 'over_email_send_rate_limit'
                    ? 'Email rate limit exceeded. Please try again later.'
                    : getFriendlyErrorMessage(
                        inviteError,
                        'Unable to send the invitation email. Please check the email address and try again.'
                    );

            throw error;
        }

        invitedUserId = inviteData.user.id;

        // 8. Create the approved Super Admin profile.
        // The BEFORE INSERT trigger will recognise the registry email.
        // createSuperAdminProfile returns the profile object directly.
        const profile =
            await AdminApprovalModel.createSuperAdminProfile({
                id: invitedUserId,
                email: normalizedEmail,
                name: name.trim(),
                studentId: studentId.trim()
            });

        return res.status(201).json({
            message: 'Super Admin account created. An invitation email has been sent.',
            account: profile,
            invitationSent: true
        });

    } catch (error) {
        console.error('Create Super Admin error:', error);

        // 9. Roll back only resources created by this request.
        if (invitedUserId) {
            const { error: rollbackError } =
                await supabase.auth.admin.deleteUser(invitedUserId);

            if (rollbackError) {
                console.error(
                    'Super Admin Auth rollback failed:',
                    rollbackError
                );
            }
        }

        // Never remove a registry entry that existed before this request.
        if (registryAddedByThisRequest && normalizedEmail) {
            const { error: registryRollbackError } =
                await AdminApprovalModel.removeSuperAdminFromRegistry(
                    normalizedEmail
                );

            if (registryRollbackError) {
                console.error(
                    'Super Admin registry rollback failed:',
                    registryRollbackError
                );
            }
        }

        return res.status(error.statusCode || 500).json({
            error: error.friendlyMessage ||
                getFriendlyErrorMessage(
                    error,
                    'Unable to create the Super Admin account. Please check the details and try again.'
                )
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
            error: getFriendlyErrorMessage(
                error,
                'Unable to load admin applications. Please refresh and try again.'
            )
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
            error: getFriendlyErrorMessage(
                error,
                'Unable to complete your account setup. Please try again.'
            )
        });
    }
};


// Verify the identity and eligibility of a Super Admin invitation.
exports.verifySuperAdminInvitation = async (req, res) => {
    try {
        // 1. Extract the invitation session token.
        const authorization = req.headers.authorization || '';
        const token = authorization.startsWith('Bearer ')
            ? authorization.slice(7)
            : null;

        if (!token) {
            return res.status(401).json({
                error: 'Authentication required.'
            });
        }

        // 2. Verify the Supabase Auth session.
        const { data: authData, error: authError } =
            await supabase.auth.getUser(token);

        if (authError || !authData?.user) {
            return res.status(401).json({
                error: 'Invalid or expired invitation session.'
            });
        }

        const authUser = authData.user;

        // 3. Retrieve the profile belonging to this Auth User.
        const { data: profile, error: profileError } =
            await supabase
                .from('admin_profiles')
                .select(
                    'id, email, role, status, invitation_completed_at'
                )
                .eq('id', authUser.id)
                .maybeSingle();

        if (profileError) throw profileError;

        if (!profile) {
            return res.status(404).json({
                error: 'Admin profile not found.'
            });
        }

        // 4. Verify that the Auth User matches the profile.
        if (
            profile.id !== authUser.id ||
            profile.email?.toLowerCase() !==
            authUser.email?.toLowerCase()
        ) {
            return res.status(403).json({
                error: 'The invitation session does not match this account.'
            });
        }

        // 5. Only approved Super Admins can complete invitations.
        if (
            profile.role !== 'super_admin' ||
            profile.status !== 'approved'
        ) {
            return res.status(403).json({
                error: 'This account is not eligible for Super Admin invitation setup.'
            });
        }

        // 6. Prevent accounts that have already completed setup.
        if (profile.invitation_completed_at) {
            return res.status(409).json({
                error: 'This Super Admin invitation has already been completed.'
            });
        }

        // 7. Return only the minimum identity information.
        return res.status(200).json({
            valid: true,
            user: {
                id: profile.id,
                email: profile.email
            }
        });

    } catch (error) {
        console.error('Verify Super Admin invitation error:', error);

        return res.status(500).json({
            error: getFriendlyErrorMessage(
                error,
                'Unable to verify your invitation. Please try again.'
            )
        });
    }
};

// Delete an Admin or Super Admin account.
exports.deleteAdminAccount = async (req, res) => {
    try {
        const { id } = req.params;

        if (!id) {
            return res.status(400).json({
                error: 'Invalid admin account ID.'
            });
        }

        // 1. Verify the current Super Admin.
        const auth = await verifySuperAdmin(req);

        if (auth.error) {
            return res.status(auth.status).json({
                error: auth.error
            });
        }

        // 2. Prevent deleting the currently logged-in account.
        if (id === auth.reviewer.id) {
            return res.status(400).json({
                error: 'You cannot delete your own account.'
            });
        }

        // 3. Find the target admin profile.
        const { data: target, error: targetError } =
            await AdminApprovalModel.getAdminProfileById(id);

        if (targetError) throw targetError;

        if (!target) {
            return res.status(404).json({
                error: 'Admin account not found.'
            });
        }

        // 4. Prevent deleting the last approved Super Admin.
        if (
            target.role === 'super_admin' &&
            target.status === 'approved'
        ) {
            const { count, error: countError } =
                await AdminApprovalModel.countApprovedSuperAdmins();

            if (countError) throw countError;

            if (count <= 1) {
                return res.status(409).json({
                    error: 'Cannot delete the last approved Super Admin.'
                });
            }
        }

        // 5. Check whether the ID is a valid UUID before querying Supabase Auth.
        const isUUID =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

        let authUserData = null;

        if (isUUID) {
            const { data, error: lookupError } =
                await supabase.auth.admin.getUserById(id);

            if (lookupError && lookupError.status !== 404) {
                throw lookupError;
            }

            authUserData = data;
        }
        // 6. Delete the Auth User if it still exists.
        if (authUserData?.user) {
            const { error: deleteAuthError } =
                await supabase.auth.admin.deleteUser(id);

            if (deleteAuthError) throw deleteAuthError;
        }

        // 7. Delete the Admin Profile.
        const { data: deletedProfile, error: profileError } =
            await AdminApprovalModel.deleteAdminProfile(id);

        if (profileError) throw profileError;

        if (!deletedProfile) {
            return res.status(409).json({
                error: 'Admin profile could not be deleted.'
            });
        }

        // 8. Remove Super Admin authorisation from the registry.
        if (target.role === 'super_admin') {
            const { error: registryError } =
                await AdminApprovalModel.removeSuperAdminFromRegistry(
                    target.email
                );

            if (registryError) {
                console.error(
                    'Super Admin registry deletion failed:',
                    registryError
                );

                throw registryError;
            }
        }

        return res.status(200).json({
            message: `${target.name}'s admin account has been deleted successfully.`,
            deletedId: id
        });

    } catch (error) {
        console.error('Delete admin account error:', error);

        const message = String(error?.message || '').toLowerCase();

        return res.status(500).json({
            error:
                error?.code === '23503' || message.includes('foreign key')
                    ? 'This account is linked to other records and cannot be deleted.'
                    : getFriendlyErrorMessage(
                        error,
                        'Unable to delete this account. Please check the account details and try again.'
                    )
        });
    }
};

// Resend the password setup link to an invited Super Admin.
exports.resendSuperAdminSetupLink = async (req, res) => {
    try {
        const { id } = req.params;

        if (!id) {
            return res.status(400).json({
                error: 'Invalid Super Admin account ID.'
            });
        }

        // 1. Verify the current user is an approved Super Admin.
        const auth = await verifySuperAdmin(req);

        if (auth.error) {
            return res.status(auth.status).json({
                error: auth.error
            });
        }

        // 2. Retrieve the target profile.
        const { data: target, error: targetError } =
            await AdminApprovalModel.getAdminProfileById(id);

        if (targetError) throw targetError;

        if (!target) {
            return res.status(404).json({
                error: 'Super Admin account not found.'
            });
        }

        // 3. Only approved Super Admin accounts are eligible.
        if (
            target.role !== 'super_admin' ||
            target.status !== 'approved'
        ) {
            return res.status(400).json({
                error: 'Only approved Super Admin accounts are eligible.'
            });
        }

        // 4. Prevent resending after password setup is completed.
        if (target.invitation_completed_at) {
            return res.status(409).json({
                error: 'This Super Admin has already completed account setup.'
            });
        }

        // 5. Check the invitation redirect URL.
        const redirectTo = process.env.ADMIN_INVITE_REDIRECT_URL;

        if (!redirectTo) {
            return res.status(500).json({
                error: 'Admin invitation redirect URL is not configured.'
            });
        }

        // 6. Confirm the existing Supabase Auth User still exists.
        const { data: authUserData, error: lookupError } =
            await supabase.auth.admin.getUserById(id);

        if (lookupError) {
            if (lookupError.status === 404) {
                return res.status(404).json({
                    error: 'Supabase Auth account not found.'
                });
            }

            throw lookupError;
        }

        if (!authUserData?.user) {
            return res.status(404).json({
                error: 'Supabase Auth account not found.'
            });
        }

        // 7. Generate a new recovery link for the existing account.
        const { data: linkData, error: linkError } =
            await supabase.auth.admin.generateLink({
                type: 'recovery',
                email: target.email,
                options: {
                    redirectTo
                }
            });

        if (linkError) throw linkError;

        const actionLink = linkData?.properties?.action_link;

        if (!actionLink) {
            throw new Error('Supabase did not return a recovery link.');
        }

        // 8. Escape the recipient's name before inserting it into HTML.
        const safeName = String(target.name || 'Super Admin')
            .replace(/[&<>"']/g, (char) => ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;'
            })[char]);

        // 9. Send the setup link through Resend.
        const { sendEmail } = require('../services/emailService');

        await sendEmail({
            to: target.email,
            subject: 'Set Up Your Zero Hunger UM Super Admin Account',
            html: `
                <div style="font-family: Arial, sans-serif; line-height: 1.6;">
                    <h2>Zero Hunger UM</h2>
                    <p>Hello ${safeName},</p>
                    <p>
                        You have been invited to access the
                        Zero Hunger UM Admin Dashboard as a Super Admin.
                    </p>
                    <p>
                        Please use the button below to set up your password.
                    </p>
                    <p>
                        <a href="${actionLink}"
                           style="display:inline-block;padding:12px 20px;
                           background-color:#166534;color:#ffffff;
                           text-decoration:none;border-radius:6px;">
                            Set Up Password
                        </a>
                    </p>
                    <p>
                        If you did not expect this email, you can ignore it.
                    </p>
                    <p>Zero Hunger UM Admin Team</p>
                </div>
            `,
            text: `Hello ${target.name || 'Super Admin'},

You have been invited to access the Zero Hunger UM Admin Dashboard as a Super Admin.

Use this link to set up your password:
${actionLink}

If you did not expect this email, you can ignore it.

Zero Hunger UM Admin Team`
        });

        // Do not update invitation_completed_at here.
        // It is updated only after the recipient successfully sets a password.

        return res.status(200).json({
            message: 'Password setup link has been sent successfully.',
            emailSent: true
        });

    } catch (error) {
        console.error('Resend Super Admin setup link error:', error);

        return res.status(500).json({
            error: getFriendlyErrorMessage(
                error,
                'Unable to resend the password setup link. Please try again.'
            )
        });
    }
};
