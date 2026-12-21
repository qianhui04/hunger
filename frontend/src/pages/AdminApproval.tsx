import React, { useState, useMemo, useEffect } from 'react';
import {
    CheckCircle,
    UserCheck,
    Search,
    Mail,
    Calendar,
    AlertCircle,
    ThumbsUp,
    X
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';

// Define layout parameters for the mock entries
interface AdminRequest {
    id: string;
    name: string;
    email: string;
    role: 'admin';
    created_at: string;
}

export default function AdminApproval() {
    // State initialization utilizing our hardcoded array
    const [requests, setRequests] = useState<AdminRequest[]>([]);
    const [processingId, setProcessingId] = useState<string | null>(null);
    const [processingDecision, setProcessingDecision] = useState<
        'approved' | 'rejected' | null
    >(null);
    const [searchTerm, setSearchTerm] = useState<string>('');
    const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    const handleDecision = async (
        id: string,
        name: string,
        decision: 'approved' | 'rejected'
    ) => {
        if (processingId) return;

        setProcessingId(id);
        setProcessingDecision(decision);
        setNotification(null);

        try {
            const { data: sessionData, error: sessionError } =
                await supabase.auth.getSession();

            if (sessionError) throw sessionError;

            const accessToken = sessionData.session?.access_token;

            if (!accessToken) {
                throw new Error('Your session has expired. Please sign in again.');
            }

            const response = await fetch(
                `${import.meta.env.VITE_API_BASE_URL}/admin-approval/${id}/decision`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${accessToken}`
                    },
                    body: JSON.stringify({ decision })
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.error || 'Unable to process request. Please try again.');
            }

            // The decision was saved, even if email delivery failed.
            setRequests(prev => prev.filter(req => req.id !== id));

            setNotification({
                type: result.emailSent ? 'success' : 'error',
                message: result.emailSent
                    ? `${name}'s request has been ${decision}. Notification email sent successfully.`
                    : `${name}'s request has been ${decision}, but the notification email could not be sent.`
            });

        } catch (error) {
            console.error('Error processing admin approval:', error);

            setNotification({
                type: 'error',
                message: error instanceof Error
                    ? error.message
                    : `Failed to ${decision} ${name}.`
            });

        } finally {
            setProcessingId(null);
            setProcessingDecision(null);
        }
    };

    useEffect(() => {
        const pendingApproval = async () => {
            const { data, error } = await supabase
                .from('admin_profiles')
                .select('*')
                .eq('status', 'pending');

            if (error) {
                console.error("Error fetching pending approvals:", error);
                return;
            }

            console.log(data);
            setRequests(data ?? []);
        };

        pendingApproval();

    }, []);

    // Client Side Filter Utility Component
    const filteredRequests = useMemo(() => {
        return requests.filter(req =>
            req.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            req.email.toLowerCase().includes(searchTerm.toLowerCase())
        );
    }, [requests, searchTerm]);

    return (
        <div className="p-6 max-w-6xl mx-auto space-y-6 font-sans antialiased text-gray-800">

            {/* Module Heading Header Context Block */}
            <div className="flex flex-col md:flex-row md:items-center md:justify-between border-b border-gray-100 pb-6 gap-4">
                <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[#2E7D32] bg-[#E8F5E9] px-2.5 py-1 rounded-md w-fit mb-2 border border-[#C8E6C9]">
                        <UserCheck size={14} /> ADMIN APPLICATIONS
                    </div>
                    <h1 className="text-2xl font-bold text-gray-900">Admin Registration Requests</h1>
                    <p className="text-sm text-gray-500 mt-0.5">
                        Review applications and approve or reject requests to become an administrator.
                    </p>
                </div>

                {/* Search Layout Controller Element */}
                <div className="relative w-full md:w-80">
                    <Search
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                        size={18}
                    />

                    <input
                        type="text"
                        placeholder="Search applicants by name/email"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full pl-10 pr-10 py-2 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#2E7D32] focus:border-transparent transition-all shadow-sm"
                    />

                    {searchTerm && (
                        <button
                            type="button"
                            onClick={() => setSearchTerm('')}
                            aria-label="Clear search"
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 transition-colors"
                        >
                            <X size={16} />
                        </button>
                    )}
                </div>
            </div>

            {/* FR-70 Notification Display Banner */}
            {notification && (
                <div className={`p-4 rounded-xl border flex items-start gap-3 text-sm transition-all animate-fade-in ${notification.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}>
                    {notification.type === 'success' ? (
                        <CheckCircle className="shrink-0 text-emerald-600 mt-0.5" size={18} />
                    ) : (
                        <AlertCircle className="shrink-0 text-rose-600 mt-0.5" size={18} />
                    )}
                    <div className="font-medium">{notification.message}</div>
                </div>
            )}

            {/* FR-69 Render Loop View Grid */}
            {filteredRequests.length === 0 ? (
                <div className="border border-dashed border-gray-200 bg-gray-50/50 rounded-2xl p-16 text-center max-w-md mx-auto mt-6">
                    <div className="w-12 h-12 bg-white rounded-xl shadow-sm border border-gray-100 flex items-center justify-center text-[#2E7D32] mx-auto mb-4">
                        <ThumbsUp size={22} />
                    </div>
                    <h3 className="text-sm font-semibold text-gray-900">Manifest Clear</h3>
                    <p className="text-xs text-gray-500 mt-1">There are no pending administrator access authorizations matching the query.</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    {filteredRequests.map((req) => (
                        <div
                            key={req.id}
                            className="bg-white border border-gray-200/80 rounded-2xl p-5 shadow-sm hover:shadow-md hover:border-gray-300 transition-all flex flex-col justify-between relative overflow-hidden"
                        >
                            <div>
                                {/* Upper Badge & Identity Rows */}
                                <div className="flex items-start justify-between gap-3 mb-3">
                                    <div>
                                        <h3 className="font-bold text-gray-900 text-base tracking-tight">{req.name}</h3>
                                        <div className="flex items-center gap-1.5 text-xs text-gray-500 mt-0.5 font-medium">
                                            <Mail size={13} className="text-gray-400" />
                                            <span>{req.email}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Action Operations Line (FR-68 Handling Controls) */}
                            <div className="flex items-center justify-between border-t border-gray-50 pt-4 mt-2">
                                <div className="flex items-center gap-1 text-gray-400 text-xs font-medium">
                                    <Calendar size={13} />
                                    <span>{new Date(req.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                                </div>

                                <div className="flex items-center gap-2">
                                    {/* Reject Request Action Button Element */}
                                    <button
                                        onClick={() => handleDecision(req.id, req.name, 'rejected')}
                                        disabled={processingId === req.id}
                                        className="flex items-center gap-1.5 text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 disabled:opacity-40 px-3.5 py-2 rounded-xl transition-all cursor-pointer border border-rose-100 active:scale-95"
                                    >
                                        {processingId === req.id && processingDecision === 'rejected'
                                            ? 'Rejecting...'
                                            : 'Reject'}
                                    </button>

                                    {/* Approve Request Action Button Element */}
                                    <button
                                        onClick={() => handleDecision(req.id, req.name, 'approved')}
                                        disabled={processingId === req.id}
                                        className="flex items-center gap-1.5 text-xs font-bold text-white bg-[#2E7D32] hover:bg-[#1B5E20] disabled:bg-gray-400 px-4 py-2 rounded-xl transition-all shadow-sm shadow-emerald-700/10 cursor-pointer active:scale-95"
                                    >
                                        {processingId === req.id && processingDecision === 'approved'
                                            ? 'Approving...'
                                            : 'Approve'}
                                    </button>
                                </div>
                            </div>

                        </div>
                    ))}
                </div>
            )
            }

        </div >
    );
}