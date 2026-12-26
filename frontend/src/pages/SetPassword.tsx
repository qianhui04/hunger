import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { invitationSupabase } from '../lib/supabaseClient';
import { Loader2, ArrowLeft, CheckCircle } from 'lucide-react';
import { PasswordInput } from '@/components/PasswordInput';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

const INVITATION_FINGERPRINT_KEY =
    'zero-hunger-um-invitation-fingerprint';

const getTokenFingerprint = async (token: string) => {
    const encodedToken = new TextEncoder().encode(token);

    const hashBuffer = await crypto.subtle.digest(
        'SHA-256',
        encodedToken
    );

    return Array.from(new Uint8Array(hashBuffer))
        .map(byte => byte.toString(16).padStart(2, '0'))
        .join('');
};

export function SetPassword() {
    const navigate = useNavigate();

    const [searchParams] = useSearchParams();

    const tokenHash = searchParams.get('token_hash');
    const invitationType = searchParams.get('type');

    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    const [checkingLink, setCheckingLink] = useState(true);
    const [validInvite, setValidInvite] = useState(false);
    const [saving, setSaving] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');
    const [success, setSuccess] = useState(false);

    // Prevent updating the password again if it was already updated
    // but the backend invitation-completion request failed.
    const [passwordUpdated, setPasswordUpdated] = useState(false);

    const invitationCheckPromise = useRef<{
        key: string;
        promise: Promise<{ valid: boolean; error: string }>;
    } | null>(null);

    useEffect(() => {
        let mounted = true;

        const checkInviteSession = async (): Promise<{
            valid: boolean;
            error: string;
        }> => {
            try {
                let session = null;

                // Case 1: The URL contains an invitation token.
                if (tokenHash) {
                    if (
                        !['invite', 'recovery'].includes(
                            invitationType || ''
                        )
                    ) {
                        throw new Error(
                            'This invitation link is invalid.'
                        );
                    }

                    const fingerprint =
                        await getTokenFingerprint(tokenHash);

                    const savedFingerprint = localStorage.getItem(
                        INVITATION_FINGERPRINT_KEY
                    );

                    const {
                        data: { session: existingSession },
                        error: sessionError,
                    } = await invitationSupabase.auth.getSession();

                    if (sessionError) throw sessionError;

                    if (
                        existingSession &&
                        savedFingerprint === fingerprint
                    ) {
                        // Reuse the existing invitation session.
                        session = existingSession;

                    } else {
                        // Clear the previous invitation session.
                        await invitationSupabase.auth.signOut({
                            scope: 'local',
                        });

                        localStorage.removeItem(
                            INVITATION_FINGERPRINT_KEY
                        );

                        // Verify the new invitation token.
                        const { data, error: verifyError } =
                            await invitationSupabase.auth.verifyOtp({
                                token_hash: tokenHash,
                                type: invitationType as
                                    'invite' | 'recovery',
                            });

                        if (verifyError) throw verifyError;

                        session = data.session;

                        if (!session) {
                            throw new Error(
                                'Unable to establish your invitation session.'
                            );
                        }

                        localStorage.setItem(
                            INVITATION_FINGERPRINT_KEY,
                            fingerprint
                        );
                    }

                } else {
                    // Case 2: Restore the existing invitation session.
                    const {
                        data: { session: existingSession },
                        error: sessionError,
                    } = await invitationSupabase.auth.getSession();

                    if (sessionError) throw sessionError;

                    session = existingSession;
                }

                if (!session) {
                    throw new Error(
                        'Your invitation session is invalid or has expired. Please ask a Super Admin to send a new invitation.'
                    );
                }


                // Verify the authenticated user and invitation session.
                const {
                    data: { user: authUser },
                    error: userError,
                } = await invitationSupabase.auth.getUser();

                if (userError || !authUser) {
                    throw new Error(
                        'Unable to verify your invitation account.'
                    );
                }

                // Retrieve the current invitation session.
                const {
                    data: { session: currentSession },
                    error: currentSessionError,
                } = await invitationSupabase.auth.getSession();

                if (currentSessionError) throw currentSessionError;

                if (!currentSession?.access_token) {
                    throw new Error(
                        'Your invitation session has expired. Please request a new invitation.'
                    );
                }

                if (!API_BASE_URL) {
                    throw new Error(
                        'Backend API URL is not configured. Please contact the administrator.'
                    );
                }

                // Verify the Super Admin invitation through the Backend.
                const response = await fetch(
                    `${API_BASE_URL}/api/admin-management/super-admin/verify-invitation`,
                    {
                        method: 'GET',
                        headers: {
                            Authorization: `Bearer ${currentSession.access_token}`,
                        },
                    }
                );

                const result = await response.json().catch(() => ({}));

                if (!response.ok || !result.valid) {
                    throw new Error(
                        result.error ||
                        'This invitation is invalid or has already been completed. Please contact a Super Admin.'
                    );
                }

                // Ensure the verified Backend identity matches the Auth User.
                if (result.user?.id !== authUser.id) {
                    throw new Error(
                        'The invitation session does not match this account.'
                    );
                }

                return {
                    valid: true,
                    error: '',
                };

            } catch (error: any) {
                console.error(
                    'Invitation verification error:',
                    error
                );

                return {
                    valid: false,
                    error:
                        error.message ||
                        'Unable to verify your invitation. Please request a new invitation.',
                };
            }
        };

        const key = `${tokenHash || ''}:${invitationType || ''}`;

        // Reuse the same Promise if React Strict Mode runs the effect again.
        if (
            !invitationCheckPromise.current ||
            invitationCheckPromise.current.key !== key
        ) {
            invitationCheckPromise.current = {
                key,
                promise: checkInviteSession(),
            };
        }

        invitationCheckPromise.current.promise.then(result => {
            if (!mounted) return;

            setValidInvite(result.valid);
            setErrorMessage(result.error);
            setCheckingLink(false);
        });

        return () => {
            mounted = false;
        };
    }, [tokenHash, invitationType]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!validInvite || saving) return;

        setErrorMessage('');

        if (!passwordUpdated) {
            if (newPassword !== confirmPassword) {
                setErrorMessage('The passwords do not match.');
                return;
            }

            const passwordRegex =
                /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

            if (!passwordRegex.test(newPassword)) {
                setErrorMessage(
                    'Password must contain at least 8 characters, including an uppercase letter, a lowercase letter and a number.'
                );
                return;
            }
        }

        setSaving(true);

        try {
            // Step 1: Update the password.
            if (!passwordUpdated) {
                const { error: passwordError } =
                    await invitationSupabase.auth.updateUser({
                        password: newPassword,
                    });

                if (passwordError) throw passwordError;

                setPasswordUpdated(true);
            }

            // Step 2: Retrieve the latest invitation session.
            const {
                data: { session },
                error: sessionError,
            } = await invitationSupabase.auth.getSession();

            if (sessionError) throw sessionError;

            if (!session?.access_token) {
                throw new Error(
                    'Your invitation session has expired. Please request a new invitation.'
                );
            }

            if (!API_BASE_URL) {
                throw new Error(
                    'Backend API URL is not configured. Please contact the administrator.'
                );
            }

            // Step 3: Complete the invitation in the backend.
            const response = await fetch(
                `${API_BASE_URL}/api/admin-management/super-admin/complete-invitation`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${session.access_token}`,
                    },
                }
            );

            const result = await response.json().catch(() => ({}));

            const responseMessage =
                result.message || result.error || '';

            const alreadyCompleted =
                response.status === 409 &&
                responseMessage.toLowerCase().includes('already completed');

            if (!response.ok && !alreadyCompleted) {
                throw new Error(
                    responseMessage ||
                    'Unable to complete your invitation. Please try again.'
                );
            }

            // Step 4: Clear the invitation session.
            try {
                const { error: signOutError } =
                    await invitationSupabase.auth.signOut({
                        scope: 'local',
                    });

                if (signOutError) {
                    console.error(
                        'Invitation session cleanup failed:',
                        signOutError
                    );
                }
            } finally {
                localStorage.removeItem(
                    INVITATION_FINGERPRINT_KEY
                );
            }

            // Step 5: Remove invitation token from the URL.
            window.history.replaceState(
                {},
                document.title,
                '/set-password'
            );

            // Step 6: Display success.
            setSuccess(true);

        } catch (error: any) {
            console.error('Set password error:', error);

            setErrorMessage(
                error.message ||
                'Unable to complete your invitation. Please try again.'
            );
        } finally {
            setSaving(false);
        }
    };

    if (checkingLink) {
        return (
            <div className="min-h-screen bg-[#F5FAF5] flex items-center justify-center p-4">
                <div className="text-center space-y-3">
                    <Loader2
                        className="animate-spin text-[#2E7D32] mx-auto"
                        size={36}
                    />
                    <p className="text-sm text-gray-500 font-medium">
                        Verifying your invitation...
                    </p>
                </div>
            </div>
        );
    }

    if (success) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-[#E8F5E9] to-[#F5FAF5] flex items-center justify-center p-4">
                <div className="max-w-md w-full bg-white rounded-2xl shadow-xl p-8 border border-gray-100 text-center space-y-5">
                    <CheckCircle
                        className="mx-auto text-[#2E7D32]"
                        size={52}
                    />

                    <h2 className="text-xl font-bold text-gray-900">
                        Password Created Successfully
                    </h2>

                    <p className="text-sm text-gray-500">
                        Your Super Admin account is ready. You can now sign in
                        using your UM email address and your new password.
                    </p>

                    <button
                        type="button"
                        onClick={() => navigate('/login')}
                        className="w-full bg-[#2E7D32] hover:bg-[#1B5E20] text-white py-2.5 rounded-xl text-sm font-medium transition-colors"
                    >
                        Go to Sign In
                    </button>
                </div>
            </div>
        );
    }

    if (!validInvite) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-[#E8F5E9] to-[#F5FAF5] flex items-center justify-center p-4">
                <div className="max-w-md w-full bg-white rounded-2xl shadow-xl p-8 border border-gray-100 text-center space-y-5">
                    <div className="text-red-600 text-3xl">⚠️</div>

                    <h2 className="text-xl font-bold text-gray-900">
                        Invitation Link Invalid
                    </h2>

                    <p className="text-sm text-gray-500">
                        {errorMessage}
                    </p>

                    <button
                        type="button"
                        onClick={() => navigate('/login')}
                        className="w-full bg-[#2E7D32] hover:bg-[#1B5E20] text-white py-2.5 rounded-xl text-sm font-medium"
                    >
                        Return to Sign In
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gradient-to-br from-[#E8F5E9] via-[#F1F8E9] to-[#F5FAF5] flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-8 border border-gray-100 space-y-6">
                <div>
                    <h2 className="text-2xl font-bold text-gray-900">
                        Set Your Password
                    </h2>

                    <p className="text-sm text-gray-500 mt-2">
                        Welcome to Zero Hunger UM. Create a password for your
                        Super Admin account to complete your registration.
                    </p>
                </div>

                {errorMessage && (
                    <div className="p-3 text-xs font-medium text-red-700 bg-red-50 border border-red-100 rounded-lg">
                        {errorMessage}
                    </div>
                )}

                {passwordUpdated && (
                    <div className="p-3 text-xs font-medium text-green-700 bg-green-50 border border-green-100 rounded-lg">
                        Your password has been saved. Please retry to complete your invitation.
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                    {!passwordUpdated && (
                        <>
                            <PasswordInput
                                label="New Password"
                                value={newPassword}
                                onChange={setNewPassword}
                                visible={showPassword}
                                onToggle={() => setShowPassword(!showPassword)}
                                disabled={saving}
                                placeholder="Enter your password"
                                inputClassName="w-full pl-10 pr-10 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#2E7D32] bg-[#F5FAF5]"
                                labelClassName="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2"
                                iconSize={18}
                                toggleClassName="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#2E7D32]"
                            />

                            <PasswordInput
                                label="Confirm Password"
                                value={confirmPassword}
                                onChange={setConfirmPassword}
                                visible={showConfirmPassword}
                                onToggle={() =>
                                    setShowConfirmPassword(!showConfirmPassword)
                                }
                                disabled={saving}
                                placeholder="Re-enter your password"
                                inputClassName="w-full pl-10 pr-10 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#2E7D32] bg-[#F5FAF5]"
                                labelClassName="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2"
                                iconSize={18}
                            />
                        </>
                    )}

                    <button
                        type="submit"
                        disabled={saving}
                        className="w-full py-3 bg-[#2E7D32] hover:bg-[#1B5E20] text-white font-medium rounded-xl text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                        {saving && (
                            <Loader2 className="animate-spin" size={16} />
                        )}
                        {passwordUpdated
                            ? 'Retry Invitation Completion'
                            : 'Create Password'}
                    </button>
                </form>

                <div className="text-center pt-2">
                    <button
                        type="button"
                        onClick={() => navigate('/login')}
                        className="inline-flex items-center gap-1.5 text-xs text-gray-400 hover:text-gray-700"
                    >
                        <ArrowLeft size={14} />
                        Back to Sign In
                    </button>
                </div>
            </div>
        </div>
    );
}
