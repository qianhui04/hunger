import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, ArrowLeft, CheckCircle } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { PasswordInput } from '@/components/PasswordInput';

export function SetPassword() {
    const navigate = useNavigate();

    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    const [checkingLink, setCheckingLink] = useState(true);
    const [validInvite, setValidInvite] = useState(false);
    const [saving, setSaving] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');
    const [success, setSuccess] = useState(false);
    const [debugInfo, setDebugInfo] = useState('Checking session...');

    useEffect(() => {
        let mounted = true;

        const checkInviteSession = async () => {
            try {
                const { data, error } = await supabase.auth.getSession();

                setDebugInfo(
                    JSON.stringify({
                        currentPath: window.location.pathname,
                        hasCode: new URLSearchParams(window.location.search).has('code'),
                        hasAccessToken: new URLSearchParams(
                            window.location.hash.replace(/^#/, '')
                        ).has('access_token'),
                        hasSession: !!data.session,
                        userEmail: data.session?.user?.email ?? null,
                        error: error?.message ?? null,
                    }, null, 2)
                );

                console.log('SESSION EXISTS:', !!data.session);
                console.log('USER EMAIL:', data.session?.user?.email);
                console.log('SESSION ERROR:', error?.message);

                if (!mounted) return;

                if (error || !data.session) {
                    setValidInvite(false);
                    setErrorMessage(
                        'Your invitation session is invalid or has expired. Please ask a Super Admin to send a new invitation.'
                    );
                    setCheckingLink(false);
                    return;
                }

                // A valid authenticated session is available.
                setValidInvite(true);
                setErrorMessage('');
                setCheckingLink(false);

            } catch (error) {
                console.error('Invitation verification error:', error);

                if (!mounted) return;

                setValidInvite(false);
                setErrorMessage(
                    'Unable to verify your invitation. Please try again.'
                );
                setCheckingLink(false);
            }
        };

        checkInviteSession();

        return () => {
            mounted = false;
        };
    }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!validInvite || saving) return;

        setErrorMessage('');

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

        setSaving(true);

        try {
            const { error } = await supabase.auth.updateUser({
                password: newPassword,
            });

            if (error) throw error;

            setSuccess(true);

            const { error: signOutError } = await supabase.auth.signOut();

            if (signOutError) {
                console.error('Sign out after password update failed:', signOutError);
            }

        } catch (error: any) {
            console.error('Set password error:', error);

            setErrorMessage(
                error.message || 'Unable to set your password. Please try again.'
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

                    <pre className="text-left text-xs bg-gray-100 p-3 rounded-lg overflow-auto">
                        {debugInfo}
                    </pre>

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

                <form onSubmit={handleSubmit} className="space-y-4">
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

                    <button
                        type="submit"
                        disabled={saving}
                        className="w-full py-3 bg-[#2E7D32] hover:bg-[#1B5E20] text-white font-medium rounded-xl text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                        {saving && (
                            <Loader2 className="animate-spin" size={16} />
                        )}
                        Create Password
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