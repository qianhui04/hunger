import React, { useState, useMemo, useEffect } from 'react';
import {
    CheckCircle,
    UserCheck,
    Search,
    Mail,
    Calendar,
    AlertCircle,
    ThumbsUp,
    X,
    Plus
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { apiRequest, getApiErrorMessage } from '../utils/apiErrorHandler';

// Define layout parameters for the mock entries
interface AdminRequest {
    id: string;
    name: string;
    email: string;
    role: 'admin' | 'super_admin';
    status: 'pending' | 'approved' | 'rejected';
    created_at: string;
    invitation_completed_at: string | null;
}

export default function AdminApproval() {
    // State initialization utilizing our hardcoded array
    const [requests, setRequests] = useState<AdminRequest[]>([]);
    const [isLoadingRequests, setIsLoadingRequests] = useState(true);
    const [processingId, setProcessingId] = useState<string | null>(null);
    const [searchTerm, setSearchTerm] = useState<string>('');
    const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
    const [activeTab, setActiveTab] = useState<'pending' | 'approved' | 'rejected'>('pending'); const [openRoleMenuId, setOpenRoleMenuId] = useState<string | null>(null);
    const [processingAction, setProcessingAction] = useState<
        'approved' | 'rejected' | 'reopened' | null
    >(null);
    const [showAddSuperAdmin, setShowAddSuperAdmin] = useState(false);

    const [superAdminForm, setSuperAdminForm] = useState({
        name: '',
        email: '',
        studentId: ''
    });

    const [creatingSuperAdmin, setCreatingSuperAdmin] = useState(false);
    const [deletingAdminId, setDeletingAdminId] = useState<string | null>(null);
    const [resendingSetupLinkId, setResendingSetupLinkId] = useState<string | null>(null); const handleDecision = async (
        id: string,
        name: string,
        decision: 'approved' | 'rejected',
        role: 'admin' | 'super_admin' = 'admin'
    ) => {
        if (processingId) return;

        if (
            decision === 'approved' &&
            role === 'super_admin' &&
            !window.confirm(
                `Are you sure you want to approve ${name} as a Super Admin?`
            )
        ) {
            return;
        }

        setProcessingId(id);
        setProcessingAction(decision);
        setNotification(null);
        setOpenRoleMenuId(null);

        try {
            const { data: sessionData, error: sessionError } =
                await supabase.auth.getSession();

            if (sessionError) throw sessionError;

            const accessToken = sessionData.session?.access_token;

            if (!accessToken) {
                throw new Error('Your session has expired. Please sign in again.');
            }

            const apiBaseUrl = (
                import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'
            ).replace(/\/$/, '');

            const response = await fetch(
                `${apiBaseUrl}/api/admin-approval/${id}/decision`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${accessToken}`
                    },
                    body: JSON.stringify({ decision, role })
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.error || 'Unable to process request. Please try again.'
                );
            }

            setRequests(prev =>
                prev.map(req =>
                    req.id === id
                        ? {
                            ...req,
                            status: decision,
                            role: decision === 'approved' ? role : 'admin'
                        }
                        : req
                )
            );

            setNotification({
                type: result.emailSent ? 'success' : 'error',
                message: result.emailSent
                    ? `${name}'s application has been ${decision} as ${role === 'super_admin' && decision === 'approved' ? 'Super Admin' : 'Admin'}. Notification email sent successfully.`
                    : `${name}'s application has been ${decision}, but the notification email could not be sent.`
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
            setProcessingAction(null);
        }
    };

    const handleReopen = async (id: string, name: string) => {
        const apiBaseUrl = (
            import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'
        ).replace(/\/$/, '');

        if (processingId) return;

        setProcessingId(id);
        setProcessingAction('reopened');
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
                `${apiBaseUrl}/api/admin-approval/${id}/reopen`,
                {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${accessToken}`
                    }
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.error || 'Unable to reopen application.');
            }

            setRequests(prev =>
                prev.map(req =>
                    req.id === id
                        ? { ...req, status: 'pending' }
                        : req
                )
            );

            setNotification({
                type: 'success',
                message: `${name}'s application has been reopened and moved back to Pending.`
            });

            setActiveTab('pending');

        } catch (error) {
            console.error('Error reopening application:', error);

            setNotification({
                type: 'error',
                message: error instanceof Error
                    ? error.message
                    : `Failed to reopen ${name}'s application.`
            });

        } finally {
            setProcessingId(null);
            setProcessingAction(null);
        }
    };

    const handleCreateSuperAdmin = async (
        e: React.FormEvent<HTMLFormElement>
    ) => {
        e.preventDefault();

        if (creatingSuperAdmin) return;

        setCreatingSuperAdmin(true);
        setNotification(null);

        try {
            const { data: sessionData, error: sessionError } =
                await supabase.auth.getSession();

            if (sessionError) throw sessionError;

            const accessToken = sessionData.session?.access_token;

            if (!accessToken) {
                throw new Error('Your session has expired. Please sign in again.');
            }

            const apiBaseUrl = (
                import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'
            ).replace(/\/$/, '');

            const response = await fetch(
                `${apiBaseUrl}/api/admin-management/super-admin`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${accessToken}`
                    },
                    body: JSON.stringify(superAdminForm)
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.error || 'Unable to create Super Admin.');
            }

            setNotification({
                type: 'success',
                message: `${superAdminForm.name} has been added as a Super Admin. An invitation email has been sent.`
            });

            setSuperAdminForm({
                name: '',
                email: '',
                studentId: ''
            });

            setShowAddSuperAdmin(false);

        } catch (error) {
            console.error('Create Super Admin error:', error);

            setNotification({
                type: 'error',
                message: error instanceof Error
                    ? error.message
                    : 'Unable to create Super Admin.'
            });

        } finally {
            setCreatingSuperAdmin(false);
        }
    };


    const handleDeleteAdmin = async (admin: AdminRequest) => {
        if (deletingAdminId || resendingSetupLinkId) return;

        const confirmed = window.confirm(
            `Are you sure you want to delete this admin account?\n\nName: ${admin.name}\nEmail: ${admin.email}\n\nThis action cannot be undone.`
        );

        if (!confirmed) return;

        setDeletingAdminId(admin.id);
        setNotification(null);

        try {
            const { data: sessionData, error: sessionError } =
                await supabase.auth.getSession();

            if (sessionError) throw sessionError;

            const accessToken = sessionData.session?.access_token;

            if (!accessToken) {
                throw new Error('Your session has expired. Please sign in again.');
            }

            const apiBaseUrl = (
                import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'
            ).replace(/\/$/, '');

            const response = await fetch(
                `${apiBaseUrl}/api/admin-management/admins/${admin.id}`,
                {
                    method: 'DELETE',
                    headers: {
                        Authorization: `Bearer ${accessToken}`
                    }
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.error || 'Unable to delete admin account.');
            }

            setRequests(prev => prev.filter(req => req.id !== admin.id));

            setNotification({
                type: 'success',
                message: `${admin.name}'s admin account has been deleted successfully.`
            });

        } catch (error) {
            console.error('Delete admin account error:', error);

            setNotification({
                type: 'error',
                message: error instanceof Error
                    ? error.message
                    : 'Unable to delete admin account.'
            });

        } finally {
            setDeletingAdminId(null);
        }
    };

    const handleResendSetupLink = async (admin: AdminRequest) => {
        if (resendingSetupLinkId || deletingAdminId) return;

        const confirmed = window.confirm(
            `Resend password setup link?\n\nName: ${admin.name}\nEmail: ${admin.email}`
        );

        if (!confirmed) return;

        setResendingSetupLinkId(admin.id);
        setNotification(null);

        try {
            const { data: sessionData, error: sessionError } =
                await supabase.auth.getSession();

            if (sessionError) throw sessionError;

            const accessToken = sessionData.session?.access_token;

            if (!accessToken) {
                throw new Error('Your session has expired. Please sign in again.');
            }

            const apiBaseUrl = (
                import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'
            ).replace(/\/$/, '');

            const response = await fetch(
                `${apiBaseUrl}/api/admin-management/super-admin/${admin.id}/resend-setup-link`,
                {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${accessToken}`
                    }
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.error || 'Unable to resend password setup link.'
                );
            }

            setNotification({
                type: 'success',
                message: `Password setup link has been sent to ${admin.email}.`
            });

        } catch (error) {
            console.error('Resend setup link error:', error);

            setNotification({
                type: 'error',
                message: error instanceof Error
                    ? error.message
                    : 'Unable to resend password setup link.'
            });

        } finally {
            setResendingSetupLinkId(null);
        }
    };

    const fetchApplications = async () => {
        setIsLoadingRequests(true);
        setNotification(null);

        try {
            const { data: sessionData, error: sessionError } =
                await supabase.auth.getSession();

            if (sessionError) throw sessionError;

            const accessToken = sessionData.session?.access_token;

            if (!accessToken) {
                throw new Error('Your session has expired. Please sign in again.');
            }

            const apiBaseUrl = (
                import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'
            ).replace(/\/$/, '');

            const result = await apiRequest<{ applications?: AdminRequest[] }>(
                `${apiBaseUrl}/api/admin-approval/applications`,
                {
                    headers: {
                        Authorization: `Bearer ${accessToken}`
                    }
                }
            );

            setRequests(result.applications ?? []);
        } catch (error) {
            console.error('Error fetching admin applications:', error);

            setNotification({
                type: 'error',
                message: getApiErrorMessage(
                    error,
                    'We couldn’t load administrator applications. Please try again.'
                )
            });
        } finally {
            setIsLoadingRequests(false);
        }
    };

    useEffect(() => {
        fetchApplications();
    }, []);

    // Client Side Filter Utility Component
    const filteredRequests = useMemo(() => {
        return requests.filter(req =>
            req.status === activeTab &&
            (
                req.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                req.email.toLowerCase().includes(searchTerm.toLowerCase())
            )
        );
    }, [requests, searchTerm, activeTab]);

    return (
        <div className="w-full p-6 max-w-6xl mx-auto space-y-6 font-sans antialiased text-gray-800">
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

            <div className="flex items-center gap-3 border-b border-gray-200">
                <button
                    onClick={() => setActiveTab('pending')}
                    className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === 'pending'
                        ? 'border-green-700 text-green-700'
                        : 'border-transparent text-gray-500 hover:text-gray-700'
                        }`}
                >
                    Pending ({requests.filter(req => req.status === 'pending').length})
                </button>

                <button
                    onClick={() => setActiveTab('approved')}
                    className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === 'approved'
                        ? 'border-green-700 text-green-700'
                        : 'border-transparent text-gray-500 hover:text-gray-700'
                        }`}
                >
                    Approved ({requests.filter(req => req.status === 'approved').length})
                </button>

                <button
                    onClick={() => setActiveTab('rejected')}
                    className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === 'rejected'
                        ? 'border-green-700 text-green-700'
                        : 'border-transparent text-gray-500 hover:text-gray-700'
                        }`}
                >
                    Rejected ({requests.filter(req => req.status === 'rejected').length})
                </button>

                <button
                    type="button"
                    onClick={() => setShowAddSuperAdmin(true)}
                    className="ml-auto inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-[#2E7D32] hover:bg-[#256629] rounded-lg transition-colors shadow-sm"
                >
                    <Plus size={15} />
                    Add Super Admin
                </button>
            </div>

            {showAddSuperAdmin && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                    <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-6">

                        <div className="flex items-start justify-between mb-5">
                            <div>
                                <h2 className="text-lg font-bold text-gray-900">
                                    Add Super Admin
                                </h2>
                                <p className="text-xs text-gray-500 mt-1">
                                    Create a new Super Admin account.
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={() => setShowAddSuperAdmin(false)}
                                disabled={creatingSuperAdmin}
                                className="text-gray-400 hover:text-gray-700"
                                aria-label="Close modal"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <form onSubmit={handleCreateSuperAdmin} className="space-y-4">

                            <div>
                                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                                    Full Name
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={superAdminForm.name}
                                    onChange={(e) =>
                                        setSuperAdminForm(prev => ({
                                            ...prev,
                                            name: e.target.value
                                        }))
                                    }
                                    placeholder="Enter full name"
                                    className="w-full px-3 py-2.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-600"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                                    UM Email
                                </label>
                                <input
                                    type="email"
                                    required
                                    value={superAdminForm.email}
                                    onChange={(e) =>
                                        setSuperAdminForm(prev => ({
                                            ...prev,
                                            email: e.target.value
                                        }))
                                    }
                                    placeholder="example@um.edu.my"
                                    className="w-full px-3 py-2.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-600"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                                    Student / Staff ID
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={superAdminForm.studentId}
                                    onChange={(e) =>
                                        setSuperAdminForm(prev => ({
                                            ...prev,
                                            studentId: e.target.value
                                        }))
                                    }
                                    placeholder="Enter student or staff ID"
                                    className="w-full px-3 py-2.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-600"
                                />
                            </div>

                            <div className="bg-green-50 border border-green-100 rounded-lg p-3">
                                <p className="text-xs text-green-800">
                                    This account will be created with the Super Admin role.
                                    An invitation email will be sent so the recipient can
                                    set their own password.
                                </p>
                            </div>

                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setShowAddSuperAdmin(false)}
                                    disabled={creatingSuperAdmin}
                                    className="px-4 py-2 text-xs font-semibold text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    disabled={creatingSuperAdmin}
                                    className="px-4 py-2 text-xs font-semibold text-white bg-[#2E7D32] hover:bg-[#256629] rounded-lg disabled:opacity-50"
                                >
                                    {creatingSuperAdmin
                                        ? 'Creating...'
                                        : 'Create Super Admin'}
                                </button>
                            </div>

                        </form>
                    </div>
                </div>
            )}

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
                    <div className="font-medium flex-1">{notification.message}</div>
                    {notification.type === 'error' && (
                        <button
                            type="button"
                            onClick={fetchApplications}
                            disabled={isLoadingRequests}
                            className="shrink-0 font-semibold underline disabled:opacity-50"
                        >
                            {isLoadingRequests ? 'Retrying...' : 'Try again'}
                        </button>
                    )}
                </div>
            )}

            {/* FR-69 Render Loop View Grid */}
            {isLoadingRequests ? (
                <div className="py-16 text-center text-sm text-gray-500">
                    Loading administrator applications...
                </div>
            ) : notification?.type === 'error' ? (
                <div className="py-16 text-center text-sm text-gray-500">
                    Administrator applications could not be displayed.
                </div>
            ) : filteredRequests.length === 0 ? (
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
                            className="bg-white border border-gray-200/80 rounded-xl p-4 shadow-sm hover:shadow-md hover:border-gray-300 transition-all flex flex-col justify-between relative min-h-[150px]"
                        >
                            <div>

                                {/* Identity & Account Status */}
                                <div className="mb-3">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <h3 className="font-bold text-gray-900 text-base tracking-tight">
                                                {req.name}
                                            </h3>

                                            <div className="flex items-center gap-1.5 text-xs text-gray-500 mt-1">
                                                <Mail size={13} className="text-gray-400 shrink-0" />
                                                <span className="truncate">{req.email}</span>
                                            </div>
                                        </div>

                                        {req.status === 'approved' && (
                                            <div className="shrink-0 flex flex-col items-end gap-1">
                                                <span className="px-2.5 py-1 rounded-full bg-green-50 text-green-700 text-[11px] font-semibold">
                                                    {req.role === 'super_admin'
                                                        ? 'Approved Super Admin'
                                                        : 'Approved Admin'}
                                                </span>

                                                {req.role === 'super_admin' && (
                                                    <span className={`text-[10px] font-semibold ${req.invitation_completed_at
                                                        ? 'text-green-700 mr-1'
                                                        : 'text-amber-700 mr-1'
                                                        }`}>
                                                        {req.invitation_completed_at
                                                            ? 'Password Setup Completed'
                                                            : 'Password Setup Pending'}
                                                    </span>
                                                )}
                                            </div>
                                        )}

                                        {req.status === 'pending' && (
                                            <span className="shrink-0 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 text-[11px] font-semibold">
                                                Pending
                                            </span>
                                        )}

                                        {req.status === 'rejected' && (
                                            <span className="shrink-0 px-2.5 py-1 rounded-full bg-red-50 text-red-700 text-[11px] font-semibold">
                                                Rejected
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Action Operations Line (FR-68 Handling Controls) */}
                            <div className="flex items-center justify-between border-t border-gray-100 pt-3 mt-2">
                                <div className="flex items-center gap-1 text-gray-400 text-xs font-medium">
                                    <Calendar size={13} />
                                    <span>{new Date(req.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                                </div>


                                <div className="flex items-center gap-2 flex-wrap justify-end">

                                    {req.status === 'pending' ? (
                                        <>
                                            <div className="relative flex items-stretch">
                                                <button
                                                    onClick={() =>
                                                        handleDecision(req.id, req.name, 'approved', 'admin')
                                                    }
                                                    disabled={processingId === req.id}
                                                    className="px-4 py-2 text-xs font-semibold text-white bg-[#2E7D32] rounded-l-lg hover:bg-[#256629] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                                >
                                                    {processingId === req.id && processingAction === 'approved'
                                                        ? 'Approving...'
                                                        : 'Approve as Admin'}
                                                </button>

                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setOpenRoleMenuId(
                                                            openRoleMenuId === req.id ? null : req.id
                                                        )
                                                    }
                                                    disabled={processingId === req.id}
                                                    className="w-8 flex items-center justify-center text-white bg-[#256629] border-l border-green-600 rounded-r-lg hover:bg-green-900 disabled:opacity-50 disabled:cursor-not-allowed"
                                                    aria-label="More approval options"
                                                >
                                                    <span className="text-[10px]">▼</span>
                                                </button>

                                                {openRoleMenuId === req.id && (
                                                    <div className="absolute right-0 top-full mt-2 z-50 w-48 bg-white border border-gray-200 rounded-lg shadow-lg">
                                                        <button
                                                            onClick={() =>
                                                                handleDecision(
                                                                    req.id,
                                                                    req.name,
                                                                    'approved',
                                                                    'super_admin'
                                                                )
                                                            }
                                                            className="w-full px-3 py-2.5 text-left text-xs font-medium text-gray-700 hover:bg-green-50 rounded-lg"
                                                        >
                                                            Approve as Super Admin
                                                        </button>
                                                    </div>
                                                )}
                                            </div>

                                            <button
                                                onClick={() => handleDecision(req.id, req.name, 'rejected')}
                                                disabled={processingId === req.id}
                                                className="px-4 py-2 text-xs font-semibold text-red-600 border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed"
                                            >
                                                {processingId === req.id && processingAction === 'rejected'
                                                    ? 'Rejecting...'
                                                    : 'Reject'}
                                            </button>
                                        </>
                                    ) : req.status === 'rejected' ? (
                                        <button
                                            onClick={() => handleReopen(req.id, req.name)}
                                            disabled={processingId === req.id}
                                            className="px-4 py-2 text-xs font-semibold text-green-700 border border-green-200 rounded-lg hover:bg-green-50 disabled:opacity-50"
                                        >
                                            {processingId === req.id && processingAction === 'reopened'
                                                ? 'Reopening...'
                                                : 'Reopen Application'}
                                        </button>
                                    ) : (
                                        <>
                                            {req.role === 'super_admin' && !req.invitation_completed_at && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleResendSetupLink(req)}
                                                    disabled={
                                                        resendingSetupLinkId !== null ||
                                                        deletingAdminId !== null ||
                                                        processingId !== null
                                                    }
                                                    className="px-4 py-2 text-xs font-semibold text-white bg-[#2E7D32] rounded-lg hover:bg-[#256629] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                                >
                                                    {resendingSetupLinkId === req.id
                                                        ? 'Sending...'
                                                        : 'Resend Setup Link'}
                                                </button>
                                            )}

                                            <button
                                                type="button"
                                                onClick={() => handleDeleteAdmin(req)}
                                                disabled={
                                                    deletingAdminId !== null ||
                                                    resendingSetupLinkId !== null ||
                                                    processingId !== null
                                                }
                                                className="px-4 py-2 text-xs font-semibold text-red-600 border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed"
                                            >
                                                {deletingAdminId === req.id
                                                    ? 'Deleting...'
                                                    : 'Delete Account'}
                                            </button>
                                        </>
                                    )}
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