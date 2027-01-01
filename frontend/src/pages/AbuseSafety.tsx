import Pagination from '../components/Pagination';
import { useRecordPage } from '../lib/useRecordPage';
import { authFetch } from '../lib/authFetch';
import { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
    AlertTriangle, MessageSquare, Settings, Sparkles,
    Sliders, Search, Eye, Filter, Info
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabaseClient';

interface AbuseTicket {
    id: string;
    target_object_id: string;
    target_type: 'listing';
    reported_user_uid: string;

    report_count: number;
    calculated_severity_score: number;

    ticket_status: 'unresolved' | 'resolved';

    ai_analysis_status: 'pending' | 'processing' | 'completed' | 'failed';
    ai_analysis_version: number;
    ai_analysis_error: string | null;
    ai_insights_summary: string | null;
    ai_suggested_action: string | null;
    ai_behavioral_tag: string | null;
    ai_flagged_snippets: string[] | null;

    ai_report_frequency_score: number | null;
    ai_report_consistency_score: number | null;
    ai_food_safety_score: number | null;
    ai_evidence_strength_score: number | null;

    ai_confidence_score: number | null;
    ai_confidence_explanation: string | null;
    ai_confidence_level:
    | 'Very Low'
    | 'Low'
    | 'Moderate'
    | 'High'
    | 'Very High'
    | null;

    created_at: string;
    updated_at: string;
    resolved_at: string | null;

    reportedUser: {
        uid: string;
        name: string | null;
        email: string | null;
    } | null;

    listing: {
        id: string;
        event_name: string | null;
        food_type: string | null;
        short_description: string | null;
        image_url: string | null;
        pickup_location: string | null;
    } | null;

    abuse_reports: AbuseReport[];
}

interface AbuseReport {
    id: string;
    listing_id: string | null;
    claim_id: string | null;
    reporter: {
        uid: string;
        name: string | null;
        email: string | null;
    } | null;
    reported_user_uid: string | null;
    report_type: 'listing' | null;
    reasons: string[];
    notes: string | null;
    created_at: string;
}

interface TicketStatistics {
    totalTickets: number;
    unresolvedTickets: number;
    resolvedTickets: number;
    listingReports: number;
    claimReports: number;
    userReports: number;
}

const apiBaseUrl = (
    import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'
).replace(/\/$/, '');

// Short-lived, in-memory snapshot for returning from listing details.
let returnSnapshot: { owner: string; tickets: AbuseTicket[]; statistics: TicketStatistics; at: number } | undefined;

export function AbuseSafety() {
    const location = useLocation();
    const { user } = useAuth();
    const [snapshot] = useState(() => location.state?.ticketQueue && user?.id && returnSnapshot?.owner === user.id && Date.now() - returnSnapshot.at < 300000 ? returnSnapshot : undefined);
    const workspaceRef = useRef<HTMLDivElement>(null);
    const [panelHeight, setPanelHeight] = useState(600);
    const restored = location.state?.ticketQueue;
    const queueRef = useRef<HTMLDivElement>(null);
    const detailRef = useRef<HTMLDivElement>(null);
    const restoredScroll = useRef(false);
    const [queueLoaded, setQueueLoaded] = useState(Boolean(snapshot));
    // Core Operational States
    const [tickets, setTickets] = useState<AbuseTicket[]>(snapshot?.tickets ?? []);
    const [ticketStatistics, setTicketStatistics] = useState<TicketStatistics>(snapshot?.statistics ?? {
        totalTickets: 0,
        unresolvedTickets: 0,
        resolvedTickets: 0,
        listingReports: 0,
        claimReports: 0,
        userReports: 0
    });
    const [selectedTicketId, setSelectedTicketId] = useState<string | null>(restored?.selectedTicketId ?? null);
    const [searchTerm, setSearchTerm] = useState<string>(restored?.searchTerm ?? '');
    const [statusFilter, setStatusFilter] = useState<string>(restored?.statusFilter ?? 'All Tickets');
    const [aiConfig, setAiConfig] = useState({
        report_frequency_weight: 20,
        report_consistency_weight: 25,
        food_safety_weight: 35,
        evidence_strength_weight: 20,
        confidence_threshold: 80
    });

    const [isConfigLoading, setIsConfigLoading] = useState(true);
    const [isConfigSaving, setIsConfigSaving] = useState(false);
    const [configError, setConfigError] = useState('');
    const [configSuccess, setConfigSuccess] = useState('');

    const [isTicketsLoading, setIsTicketsLoading] = useState(false);
    const [isStatisticsLoading, setIsStatisticsLoading] = useState(false);
    const [isResolvingTicket, setIsResolvingTicket] = useState(false);

    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const [analyzingTicketId, setAnalyzingTicketId] = useState<string | null>(null);
    const [analysisElapsedSeconds, setAnalysisElapsedSeconds] = useState(0);
    const [aiActionMessage, setAiActionMessage] = useState('');

    useEffect(() => { returnSnapshot = undefined; }, []);
    useEffect(() => {
        const resize = () => {
            const top = workspaceRef.current?.getBoundingClientRect().top;
            if (top !== undefined) setPanelHeight(Math.max(600, Math.floor(window.innerHeight - top - 32)));
        };
        resize();
        window.addEventListener('resize', resize);
        const observer = new ResizeObserver(resize);
        if (workspaceRef.current?.parentElement) observer.observe(workspaceRef.current.parentElement);
        return () => { window.removeEventListener('resize', resize); observer.disconnect(); };
    }, []);

    const processedQueue = useMemo(() => {
        const query = searchTerm.toLowerCase().trim();

        return tickets
            .filter(ticket => {
                const userName = ticket.reportedUser?.name || '';
                const ticketId = ticket.id || '';
                const objectId = ticket.target_object_id || '';
                const eventName = ticket.listing?.event_name || '';
                const foodType = ticket.listing?.food_type || '';
                const pickupLocation = ticket.listing?.pickup_location || '';

                const reportContent = ticket.abuse_reports
                    ?.map(report => {
                        const reasons = (report.reasons || []).join(' ');
                        const notes = report.notes || '';
                        return `${reasons} ${notes}`;
                    })
                    .join(' ') || '';

                const matchesSearch =
                    !query ||
                    userName.toLowerCase().includes(query) ||
                    ticketId.toLowerCase().includes(query) ||
                    objectId.toLowerCase().includes(query) ||
                    eventName.toLowerCase().includes(query) ||
                    foodType.toLowerCase().includes(query) ||
                    pickupLocation.toLowerCase().includes(query) ||
                    reportContent.toLowerCase().includes(query);

                const matchesStatus =
                    statusFilter === 'All Tickets' ||
                    ticket.ticket_status === (
                        statusFilter === 'Unresolved' ? 'unresolved' : 'resolved'
                    );

                return matchesSearch && matchesStatus;
            })
            .sort((a, b) =>
                b.calculated_severity_score - a.calculated_severity_score
            );
    }, [tickets, searchTerm, statusFilter]);

    const queuePage = useRecordPage(processedQueue, restored?.page ?? 1, `${searchTerm}:${statusFilter}`, queueLoaded);
    useEffect(() => {
        if (!queueLoaded || restoredScroll.current) return;
        const frame = requestAnimationFrame(() => {
            restoredScroll.current = true;
            if (queueRef.current) queueRef.current.scrollTop = restored?.queueScroll ?? 0;
            if (detailRef.current) detailRef.current.scrollTop = restored?.detailScroll ?? 0;
        });
        return () => cancelAnimationFrame(frame);
    }, [queueLoaded, restored]);
    const currentTicket = useMemo(() => {
        return processedQueue.find(t => t.id === selectedTicketId) || queuePage.items[0];
    }, [processedQueue, queuePage.items, selectedTicketId]);
    const evidencePage = useRecordPage(currentTicket?.abuse_reports || [], 1, currentTicket?.id ?? '');

    const getBehaviorTagStyles = (tag: string) => {
        switch (tag) {
            case 'Chronic Offender': return 'bg-[#FFEBEE] text-[#C62828] border-[#FFCDD2]';
            case 'Suspicious Spike': return 'bg-[#FFF3E0] text-[#EF6C00] border-[#FFE0B2]';
            case 'First Time Flag': return 'bg-[#FFFDE7] text-[#F57F17] border-[#FFF9C4]';
            case 'Food Safety Concern': return 'bg-[#FFF3E0] text-[#C62828] border-[#FFE0B2]';
            default: return 'bg-gray-100 text-gray-700 border-gray-200';
        }
    };


    const fetchTickets = async (background = false) => {
        if (!background) { setIsTicketsLoading(true); setErrorMessage(null); }

        try {
            const response = await authFetch(`${apiBaseUrl}/api/tickets`);
            const result = await response.json();

            if (!response.ok) {
                if (response.status === 401 || response.status === 403) { setTickets([]); returnSnapshot = undefined; }
                throw new Error(
                    getAdminErrorMessage(result.code, response.status)
                );
            }

            setTickets(result);
            setQueueLoaded(true);
            return true;
        } catch (error) {
            if (!background) setErrorMessage(
                error instanceof Error
                    ? error.message
                    : 'Unable to retrieve abuse reports. Please try again.'
            );
            return false;
        } finally {
            if (!background) setIsTicketsLoading(false);
        }
    };

    // Keep the selected ticket's AI status and result in sync while analysis runs.
    useEffect(() => {
        if (!analyzingTicketId) return;

        const startedAt = Date.now();
        let pollingStopped = false;
        let requestInProgress = false;

        const updateElapsedTime = () => {
            setAnalysisElapsedSeconds(
                Math.floor((Date.now() - startedAt) / 1000)
            );
        };

        const refreshAnalysisStatus = async () => {
            if (pollingStopped || requestInProgress) return;

            requestInProgress = true;

            try {
                const response = await authFetch(`${apiBaseUrl}/api/tickets`);

                if (!response.ok) return;

                const latestTickets: AbuseTicket[] = await response.json();
                setTickets(latestTickets);

                const latestTicket = latestTickets.find(
                    ticket => ticket.id === analyzingTicketId
                );

                if (
                    latestTicket?.ai_analysis_status === 'completed' ||
                    latestTicket?.ai_analysis_status === 'failed'
                ) {
                    pollingStopped = true;
                    window.clearInterval(pollingInterval);
                }
            } catch (error) {
                console.warn('Unable to refresh AI analysis status:', error);
            } finally {
                requestInProgress = false;
            }
        };

        updateElapsedTime();
        const elapsedInterval = window.setInterval(updateElapsedTime, 1000);
        const pollingInterval = window.setInterval(refreshAnalysisStatus, 2500);
        refreshAnalysisStatus();

        return () => {
            window.clearInterval(elapsedInterval);
            window.clearInterval(pollingInterval);
        };
    }, [analyzingTicketId]);

    const getAdminErrorMessage = (
        code?: string,
        status?: number
    ): string => {
        const errorMessages: Record<string, string> = {
            // Authentication and authorisation
            SESSION_EXPIRED:
                'Your session has expired. Please sign in again.',
            FORBIDDEN:
                'You do not have permission to perform this action.',
            AUTH_VERIFICATION_FAILED:
                'Unable to verify your access permissions. Please try again.',

            // AI analysis
            AI_SERVICE_BUSY:
                'The AI service is currently experiencing high demand. Please try again shortly.',
            AI_PROVIDERS_UNAVAILABLE:
                'Both AI providers are temporarily unavailable. Please try again later.',
            AI_CONFIGURATION_ERROR:
                'The AI service is not configured correctly. Please contact the system administrator.',
            AI_ANALYSIS_FAILED:
                'The AI analysis could not be completed. Please try again.',
            AI_INVALID_RESPONSE:
                'The AI service returned an invalid response. Please try again.',
            ANALYSIS_OUTDATED:
                'New reports were received during the analysis. Please run the analysis again.',

            // Ticket management
            TICKET_NOT_FOUND:
                'This abuse ticket could not be found. It may have already been removed.',
            TICKETS_LOAD_FAILED:
                'Unable to retrieve abuse reports. Please refresh the page and try again.',
            TICKET_DETAILS_LOAD_FAILED:
                'Unable to retrieve the abuse ticket details. Please try again.',
            TICKET_REPORTS_LOAD_FAILED:
                'Unable to retrieve the reports associated with this ticket. Please try again.',
            STATISTICS_LOAD_FAILED:
                'Unable to retrieve abuse report statistics. Please try again.',
            TICKET_UPDATE_FAILED:
                'Unable to update the abuse ticket status. Please try again.',

            // AI configuration
            CONFIG_LOAD_FAILED:
                'Unable to load AI configuration. Please try again.',
            CONFIG_SAVE_FAILED:
                'Unable to save AI configuration. Please try again.',
            INVALID_CONFIG_VALUES:
                'The AI configuration contains invalid values.',
            INVALID_WEIGHT_RANGE:
                'Each AI severity weight must be between 0 and 100.',
            INVALID_WEIGHT_TOTAL:
                'The AI severity weights must add up to 100%.',
            INVALID_CONFIDENCE_THRESHOLD:
                'The confidence threshold must be between 0 and 100.',

            // Validation
            INVALID_TICKET_ID:
                'The ticket reference is invalid. Please refresh and try again.',
            INVALID_TICKET_STATUS:
                'The selected ticket status is invalid.'
        };

        if (code && errorMessages[code]) {
            return errorMessages[code];
        }

        switch (status) {
            case 400:
                return 'The request is invalid. Please check the information and try again.';
            case 401:
                return 'Your session has expired. Please sign in again.';
            case 403:
                return 'You do not have permission to perform this action.';
            case 404:
                return 'The requested information could not be found.';
            case 409:
                return 'This action conflicts with the current record status. Please refresh and try again.';
            case 429:
                return 'Too many requests have been submitted. Please wait before trying again.';
            case 500:
                return 'An unexpected server error occurred. Please try again.';
            case 502:
            case 503:
            case 504:
                return 'The service is temporarily unavailable. Please try again shortly.';
            default:
                return 'An unexpected error occurred. Please try again.';
        }
    };

    const handleManualAIAnalysis = async (ticketId: string) => {
        try {
            setAnalyzingTicketId(ticketId);
            setAnalysisElapsedSeconds(0);
            setAiActionMessage('');

            const { data: { session }, error: sessionError } =
                await supabase.auth.getSession();

            if (sessionError || !session?.access_token) {
                setAiActionMessage(
                    getAdminErrorMessage('SESSION_EXPIRED')
                );
                return;
            }

            const response = await fetch(
                `${apiBaseUrl}/api/tickets/${ticketId}/analyze`,
                {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${session.access_token}`,
                        'Content-Type': 'application/json'
                    }
                }
            );

            const result = await response.json();

            if (!response.ok || !result.success) {
                console.error('AI analysis failed:', {
                    status: response.status,
                    response: result
                });

                setAiActionMessage(
                    getAdminErrorMessage(result.code, response.status)
                );
                return;
            }

            const refreshed = await fetchTickets();

            setAiActionMessage(
                refreshed
                    ? 'AI analysis completed successfully.'
                    : 'AI analysis completed, but the ticket information could not be refreshed. Please refresh the page.'
            );
        } catch (error) {
            console.error('Manual AI Analysis Error:', error);

            setAiActionMessage(
                error instanceof TypeError
                    ? 'Unable to connect to the server. Please check your connection.'
                    : 'An unexpected error occurred. Please try again.'
            );

        } finally {
            setAnalyzingTicketId(null);
        }
    };


    const handleTicketStatistics = async (background = false) => {
        if (!background) { setIsStatisticsLoading(true); setErrorMessage(null); }

        try {
            const response = await authFetch(`${apiBaseUrl}/api/tickets/statistics`);
            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    getAdminErrorMessage(result.code, response.status)
                );
            }

            setTicketStatistics(result);
        } catch (error) {
            if (!background) setErrorMessage(
                error instanceof Error
                    ? error.message
                    : 'Unable to retrieve abuse report statistics. Please try again.'
            );
        } finally {
            if (!background) setIsStatisticsLoading(false);
        }
    };

    const navigate = useNavigate();

    const handleDismissTicket = async (ticketId: string) => {
        try {
            setIsResolvingTicket(true);
            setErrorMessage(null);

            const response = await authFetch(`${apiBaseUrl}/api/tickets/${ticketId}/status`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    status: 'resolved'
                })
            });

            if (!response.ok) {
                const result = await response.json();

                throw new Error(
                    getAdminErrorMessage(result.code, response.status)
                );
            }
            const data = await response.json();

            setTickets(prev =>
                prev.map(ticket =>
                    ticket.id === ticketId ? data : ticket
                )
            );

            alert('Ticket successfully resolved.');
        } catch (error) {
            console.error('Error resolving ticket:', error);

            setErrorMessage(
                error instanceof Error
                    ? error.message
                    : 'An unexpected error occurred. Please try again.'
            );
        } finally {
            setIsResolvingTicket(false);
        }
    };

    useEffect(() => {
        fetchTickets();
        handleTicketStatistics();
    }, []);

    useEffect(() => {
        if (analyzingTicketId || isResolvingTicket) return;
        let running = false;
        let stopped = false;
        const refresh = async () => {
            if (stopped || running || document.visibilityState !== 'visible') return;
            running = true;
            try { await Promise.all([fetchTickets(true), handleTicketStatistics(true)]); }
            finally { running = false; }
        };
        const timer = window.setInterval(refresh, 5000);
        window.addEventListener('focus', refresh);
        return () => { stopped = true; window.clearInterval(timer); window.removeEventListener('focus', refresh); };
    }, [analyzingTicketId, isResolvingTicket]);

    useEffect(() => {
        const fetchAIConfig = async () => {
            try {
                setIsConfigLoading(true);
                setConfigError('');

                // Get current Supabase access token
                const { data: { session }, error: sessionError } =
                    await supabase.auth.getSession();

                if (sessionError || !session?.access_token) {
                    throw new Error('Authentication session not found.');
                }

                // Fetch configuration from backend
                const response = await fetch(`${apiBaseUrl}/api/ai-config`, {
                    method: 'GET',
                    headers: {
                        'Authorization': `Bearer ${session.access_token}`,
                        'Content-Type': 'application/json'
                    }
                });

                const result = await response.json();

                if (!response.ok || !result.success) {
                    throw new Error(
                        getAdminErrorMessage(result.code, response.status)
                    );
                }

                // Update frontend state using database values
                setAiConfig({
                    report_frequency_weight: Number(result.data.report_frequency_weight),
                    report_consistency_weight: Number(result.data.report_consistency_weight),
                    food_safety_weight: Number(result.data.food_safety_weight),
                    evidence_strength_weight: Number(result.data.evidence_strength_weight),
                    confidence_threshold: Number(result.data.confidence_threshold)
                });

            } catch (error) {
                console.error('Fetch AI Configuration Error:', error);

                setConfigError(
                    error instanceof Error
                        ? error.message
                        : 'Failed to load AI configuration.'
                );

            } finally {
                setIsConfigLoading(false);
            }
        };

        if (user?.id) {
            fetchAIConfig();
        }
    }, [user?.id]);

    // FR-67: Save Global AI Configuration
    const handleSaveAIConfig = async () => {
        try {
            setIsConfigSaving(true);
            setConfigError('');
            setConfigSuccess('');

            const { data: { session }, error: sessionError } =
                await supabase.auth.getSession();

            if (sessionError || !session?.access_token) {
                throw new Error(getAdminErrorMessage('SESSION_EXPIRED'));
            }

            const response = await fetch(`${apiBaseUrl}/api/ai-config`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${session.access_token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(aiConfig)
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(
                    getAdminErrorMessage(result.code, response.status)
                );
            }

            // Sync frontend state with saved database values
            setAiConfig({
                report_frequency_weight: Number(result.data.report_frequency_weight),
                report_consistency_weight: Number(result.data.report_consistency_weight),
                food_safety_weight: Number(result.data.food_safety_weight),
                evidence_strength_weight: Number(result.data.evidence_strength_weight),
                confidence_threshold: Number(result.data.confidence_threshold)
            });

            setConfigSuccess('AI configuration saved successfully.');

        } catch (error) {
            console.error('Save AI Configuration Error:', error);

            setConfigError(
                error instanceof Error
                    ? error.message
                    : 'Failed to save AI configuration. Please try again.'
            );

        } finally {
            setIsConfigSaving(false);
        }
    };

    // Content NLP Substring Highlight System (FR: Highlight Toxic Phrases Instantly)
    const renderHighlightedContent = (
        content: string,
        phrases: string[] | null
    ) => {
        const validPhrases = (phrases || [])
            .map(p => p.trim())
            .filter(Boolean)
            .sort((a, b) => b.length - a.length);

        if (!content) return null;

        if (validPhrases.length === 0) {
            return <span>{content}</span>;
        }

        const escaped = validPhrases.map(p =>
            p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        );

        const regex = new RegExp(`(${escaped.join('|')})`, 'gi');

        return (
            <>
                {content.split(regex).map((part, i) => {
                    const isFlagged = validPhrases.some(
                        phrase => phrase.toLowerCase() === part.toLowerCase()
                    );

                    return isFlagged ? (
                        <span
                            key={i}
                            className="bg-red-100 text-red-700 underline decoration-red-500 decoration-2 font-semibold px-0.5 rounded-sm"
                            title="AI-flagged phrase"
                        >
                            {part}
                        </span>
                    ) : (
                        <span key={i}>{part}</span>
                    );
                })}
            </>
        );
    };

    return (
        <div className="space-y-6">

            {/* Module Title Section */}
            <div>
                <h1 className="text-2xl font-semibold text-[#212121]">Abuse Management Workspace</h1>
                <p className="text-[#9E9E9E] mt-1">Review AI evaluations, verify aggregated content anomalies, and confirm recommendations</p>
            </div>

            {/* Overview Statistics */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">

                {/* Total Tickets */}
                <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-sm">
                    <div className="flex items-center justify-between">
                        <p className="text-sm font-medium text-gray-500">
                            Total Tickets
                        </p>
                        <MessageSquare size={20} className="text-gray-400" />
                    </div>

                    <p className="text-3xl font-semibold text-gray-900 mt-3">
                        {ticketStatistics.totalTickets}
                    </p>

                    <p className="text-xs text-gray-400 mt-1">
                        All aggregated abuse tickets
                    </p>
                </div>

                {/* Unresolved Tickets */}
                <div className="bg-white rounded-xl p-5 border border-amber-200 shadow-sm">
                    <div className="flex items-center justify-between">
                        <p className="text-sm font-medium text-amber-700">
                            Unresolved Tickets
                        </p>
                        <AlertTriangle size={20} className="text-amber-500" />
                    </div>

                    <p className="text-3xl font-semibold text-amber-700 mt-3">
                        {ticketStatistics.unresolvedTickets}
                    </p>

                    <p className="text-xs text-gray-400 mt-1">
                        Waiting for admin review
                    </p>
                </div>

                {/* Resolved Tickets */}
                <div className="bg-white rounded-xl p-5 border border-green-200 shadow-sm">
                    <div className="flex items-center justify-between">
                        <p className="text-sm font-medium text-green-700">
                            Resolved Tickets
                        </p>
                        <Eye size={20} className="text-green-600" />
                    </div>

                    <p className="text-3xl font-semibold text-green-700 mt-3">
                        {ticketStatistics.resolvedTickets}
                    </p>

                    <p className="text-xs text-gray-400 mt-1">
                        Tickets reviewed and resolved
                    </p>
                </div>

            </div>

            {/* Primary Workspace Dual Columns Split (FR: Review Submitted Abuse Reports View) */}
            <div ref={workspaceRef} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start" style={{ "--ticket-panel-height": `${panelHeight}px` } as import('react').CSSProperties}>

                {/* Left Pane: Ticket Queue */}
                <div className="lg:col-span-5 bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden flex flex-col h-[600px] lg:h-[var(--ticket-panel-height)]">

                    {/* Header */}
                    <div className="px-5 py-3 border-b border-gray-100 space-y-2 shrink-0">
                        <div>
                            <h2 className="text-lg font-semibold text-gray-900">
                                Ticket Queue
                            </h2>
                            <p className="text-sm text-gray-500 mt-1">
                                Review and manage submitted abuse reports
                            </p>
                        </div>

                        {/* Search */}
                        <div className="relative">
                            <Search
                                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                                size={18}
                            />
                            <input
                                type="text"
                                placeholder="Search user, listing, food type, location or report..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="w-full text-sm pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2E7D32] bg-white"
                            />
                        </div>

                        {/* Status Filter */}
                        <div className="flex flex-wrap gap-2">
                            {['All Tickets', 'Unresolved', 'Resolved'].map(status => (
                                <button
                                    key={status}
                                    onClick={() => setStatusFilter(status)}
                                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${statusFilter === status
                                        ? 'bg-[#2E7D32] text-white'
                                        : 'bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100'
                                        }`}
                                >
                                    {status}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Ticket List */}
                    <div ref={queueRef} className="flex-1 min-h-0 overflow-y-auto divide-y divide-gray-100">
                        {processedQueue.length > 0 ? (
                            queuePage.items.map((ticket) => {
                                const firstReport = ticket.abuse_reports?.[0];

                                const reportReasons = [
                                    ...new Set(
                                        ticket.abuse_reports?.flatMap(report => report.reasons || []) || []
                                    )
                                ];

                                const reportNotes = ticket.abuse_reports
                                    ?.map(report => report.notes)
                                    .filter(Boolean) || [];

                                const isSelected = currentTicket?.id === ticket.id;

                                return (
                                    <div
                                        key={ticket.id}
                                        onClick={() => setSelectedTicketId(ticket.id)}
                                        className={`px-4 py-4 cursor-pointer transition-all border-l-[3px] ${isSelected
                                            ? 'bg-[#F1F8E9] border-l-[#2E7D32]'
                                            : 'border-l-transparent hover:bg-gray-50'
                                            }`}
                                    >
                                        {/* User + Risk Score */}
                                        <div className="flex items-center justify-between gap-3">
                                            <div className="min-w-0">
                                                <h3 className="text-sm font-semibold text-gray-900 truncate">
                                                    {ticket.reportedUser?.name || 'Unknown User'}
                                                </h3>

                                                <p className="text-[11px] text-gray-400 mt-0.5 font-mono">
                                                    #{ticket.id.slice(0, 8)}
                                                </p>
                                            </div>

                                            <div className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold ${ticket.calculated_severity_score >= 70
                                                ? 'bg-red-50 text-red-700'
                                                : ticket.calculated_severity_score >= 40
                                                    ? 'bg-amber-50 text-amber-700'
                                                    : 'bg-green-50 text-green-700'
                                                }`}>
                                                <span className={`w-1.5 h-1.5 rounded-full ${ticket.calculated_severity_score >= 70
                                                    ? 'bg-red-500'
                                                    : ticket.calculated_severity_score >= 40
                                                        ? 'bg-amber-500'
                                                        : 'bg-green-500'
                                                    }`} />
                                                {ticket.calculated_severity_score}/100
                                            </div>
                                        </div>

                                        {/* Report Reasons */}
                                        <div className="flex flex-wrap items-center gap-1.5 mt-3">
                                            {reportReasons.length > 0 ? (
                                                reportReasons.map(reason => {
                                                    const reasonStyle =
                                                        reason === 'unfresh_food'
                                                            ? 'bg-amber-50 text-amber-700 border-amber-100'
                                                            : reason === 'irrelevant_image'
                                                                ? 'bg-blue-50 text-blue-700 border-blue-100'
                                                                : 'bg-gray-50 text-gray-600 border-gray-200';

                                                    const reasonLabel = {
                                                        unfresh_food: 'Unfresh Food',
                                                        irrelevant_image: 'Irrelevant Image',
                                                        other: 'Other'
                                                    }[reason] || reason.replace(/_/g, ' ');

                                                    return (
                                                        <span
                                                            key={reason}
                                                            className={`px-2 py-1 rounded-md border text-[11px] font-medium ${reasonStyle}`}
                                                        >
                                                            {reasonLabel}
                                                        </span>
                                                    );
                                                })
                                            ) : (
                                                <span className="text-[11px] text-gray-400">
                                                    No report reason available
                                                </span>
                                            )}
                                        </div>

                                        {/* Report Note Preview */}
                                        {reportNotes.length > 0 && (
                                            <div className="mt-3 px-3 py-2.5 bg-gray-50 border border-gray-100 rounded-lg">
                                                <div className="flex items-center gap-1.5 mb-1.5">
                                                    <MessageSquare
                                                        size={12}
                                                        className="text-gray-400"
                                                    />
                                                    <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">
                                                        Additional Notes
                                                    </span>
                                                </div>

                                                <p className="text-xs text-gray-600 leading-relaxed line-clamp-2">
                                                    {reportNotes[0]}
                                                </p>

                                                {reportNotes.length > 1 && (
                                                    <p className="text-[10px] text-gray-400 mt-1">
                                                        +{reportNotes.length - 1} more notes
                                                    </p>
                                                )}
                                            </div>
                                        )}

                                        {/* Footer */}
                                        <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-100">
                                            <div className="flex items-center gap-3">
                                                <div className="flex items-center gap-1.5 text-gray-500">
                                                    <MessageSquare size={12} />
                                                    <span className="text-[11px] font-medium">
                                                        {ticket.report_count} Reports
                                                    </span>
                                                </div>

                                                <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px] font-semibold ${ticket.ticket_status === 'resolved'
                                                    ? 'bg-green-50 text-green-700'
                                                    : 'bg-amber-50 text-amber-700'
                                                    }`}>
                                                    <span className={`w-1.5 h-1.5 rounded-full ${ticket.ticket_status === 'resolved'
                                                        ? 'bg-green-500'
                                                        : 'bg-amber-500'
                                                        }`} />
                                                    {ticket.ticket_status === 'resolved' ? 'Resolved' : 'Unresolved'}
                                                </span>
                                            </div>

                                            <span className="text-[10px] text-gray-400">
                                                {new Date(ticket.created_at).toLocaleDateString('en-GB', {
                                                    day: '2-digit',
                                                    month: 'short',
                                                    year: 'numeric'
                                                })}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })
                        ) : (
                            <div className="py-16 text-center px-4">
                                <MessageSquare
                                    size={32}
                                    className="mx-auto text-gray-300 mb-3"
                                />
                                <p className="text-sm font-medium text-gray-600">
                                    No tickets found
                                </p>
                                <p className="text-xs text-gray-400 mt-1">
                                    Try changing your search or filter.
                                </p>
                            </div>
                        )}
                    </div>
<div className="shrink-0 border-t border-gray-100 bg-white px-3 py-3"><Pagination currentPage={queuePage.page} totalItems={queuePage.total} pageSize={10} onPageChange={queuePage.setPage} itemLabel="tickets" /></div>
                </div>

                {/* Right Panel: Compact Incident Review Workspace */}
                {currentTicket && (
                    <div className="lg:col-span-7 bg-white border border-gray-200 rounded-2xl shadow-sm h-[600px] lg:h-[var(--ticket-panel-height)] flex flex-col overflow-hidden">

                        {/* Scrollable Content */}
                        <div ref={detailRef} className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">

                            {/* 1. Header */}
                            <div className="flex items-center justify-between">
                                <div>
                                    <h2 className="text-lg font-bold text-gray-900">
                                        Incident Review
                                    </h2>
                                    <p className="text-xs text-gray-400 mt-1 font-mono">
                                        #{currentTicket.id}
                                    </p>
                                </div>

                                <span className={`text-xs font-semibold px-3 py-1.5 rounded-full ${currentTicket.ticket_status === 'unresolved'
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-green-50 text-green-700'
                                    }`}>
                                    {currentTicket.ticket_status === 'unresolved'
                                        ? 'Unresolved'
                                        : 'Resolved'}
                                </span>
                            </div>

                            {/* 2. Quick Statistics */}
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">

                                <div className="bg-gray-50 rounded-xl p-3">
                                    <p className="text-xs text-gray-500">
                                        Severity Score
                                    </p>
                                    <div className="flex items-end gap-1 mt-1">
                                        <span className="text-2xl font-bold text-gray-900">
                                            {currentTicket.calculated_severity_score}
                                        </span>
                                        <span className="text-xs text-gray-400 mb-1">
                                            / 100
                                        </span>
                                    </div>
                                </div>

                                <div className="bg-gray-50 rounded-xl p-3">
                                    <p className="text-xs text-gray-500">
                                        Total Reports
                                    </p>
                                    <p className="text-2xl font-bold text-gray-900 mt-1">
                                        {currentTicket.report_count}
                                    </p>
                                </div>

                                <div className="bg-gray-50 rounded-xl p-3 col-span-2 sm:col-span-1">
                                    <p className="text-xs text-gray-500">
                                        AI Analysis
                                    </p>
                                    <p className={`text-sm font-semibold mt-2 ${currentTicket.ai_analysis_status === 'completed'
                                        ? 'text-green-700'
                                        : currentTicket.ai_analysis_status === 'failed'
                                            ? 'text-red-600'
                                            : 'text-amber-600'
                                        }`}>
                                        {currentTicket.ai_analysis_status === 'completed'
                                            ? 'Completed'
                                            : currentTicket.ai_analysis_status === 'failed'
                                                ? 'Failed'
                                                : currentTicket.ai_analysis_status === 'processing'
                                                    ? 'Processing'
                                                    : 'Pending'}
                                    </p>
                                </div>
                            </div>

                            {/* 3. Listing and Reported User */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

                                {/* Reported Listing */}
                                <div className="border border-gray-100 rounded-xl p-3">
                                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">
                                        Reported Listing
                                    </p>

                                    <div className="flex gap-3 items-center">
                                        {currentTicket.listing?.image_url ? (
                                            <img
                                                src={currentTicket.listing.image_url}
                                                alt="Food listing"
                                                className="w-16 h-16 rounded-lg object-cover shrink-0"
                                            />
                                        ) : (
                                            <div className="w-16 h-16 rounded-lg bg-gray-100 flex items-center justify-center shrink-0">
                                                <Eye size={20} className="text-gray-400" />
                                            </div>
                                        )}

                                        <div className="min-w-0">
                                            <p className="text-sm font-semibold text-gray-900 truncate">
                                                {currentTicket.listing?.event_name || 'Unknown Listing'}
                                            </p>
                                            <p className="text-xs text-gray-500 mt-1">
                                                {currentTicket.listing?.food_type || 'Unknown Food Type'}
                                            </p>
                                        </div>
                                    </div>

                                    <p className="text-xs text-gray-500 mt-3 line-clamp-2">
                                        {currentTicket.listing?.short_description
                                            ? renderHighlightedContent(
                                                currentTicket.listing.short_description,
                                                currentTicket.ai_flagged_snippets
                                            )
                                            : 'No description available.'}
                                    </p>

                                    <p className="text-xs text-gray-400 mt-2">
                                        {currentTicket.listing?.pickup_location || 'No location available'}
                                    </p>

                                    <div className="mt-4">
                                        <button
                                            onClick={() => {
                                                if (user?.id) returnSnapshot = { owner: user.id, tickets, statistics: ticketStatistics, at: Date.now() };
                                                navigate(`/food-listings/${currentTicket.target_object_id}`, {
                                                    state: { from: '/abuse-safety', ticketQueue: { selectedTicketId: currentTicket.id, searchTerm, statusFilter, page: queuePage.page, queueScroll: queueRef.current?.scrollTop ?? 0, detailScroll: detailRef.current?.scrollTop ?? 0 } }
                                                });
                                            }}
                                            disabled={!currentTicket.target_object_id}
                                            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#2E7D32] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#256428] disabled:opacity-50 transition-colors"
                                        >
                                            <Eye size={16} />
                                            View Listing Details
                                        </button>
                                    </div>
                                </div>

                                {/* Reported User */}
                                <div className="border border-gray-100 rounded-xl p-3">
                                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">
                                        Reported User
                                    </p>

                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-full bg-green-50 text-green-700 flex items-center justify-center font-bold shrink-0">
                                            {(currentTicket.reportedUser?.name || 'U').charAt(0)}
                                        </div>

                                        <div className="min-w-0">
                                            <p className="text-sm font-semibold text-gray-900 truncate">
                                                {currentTicket.reportedUser?.name || 'Unknown User'}
                                            </p>
                                            <p className="text-xs text-gray-500 truncate">
                                                {currentTicket.reportedUser?.email || 'No Email'}
                                            </p>
                                        </div>
                                    </div>

                                    {currentTicket.ai_behavioral_tag && (
                                        <div className="mt-3">
                                            <span className={`inline-block text-xs font-medium px-2.5 py-1 rounded-full border ${getBehaviorTagStyles(currentTicket.ai_behavioral_tag)}`}>
                                                {currentTicket.ai_behavioral_tag}
                                            </span>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* 4. Report Evidence */}
                            <section>
                                <div className="flex items-center justify-between mb-3">
                                    <h3 className="text-sm font-bold text-gray-900">
                                        Report Evidence
                                    </h3>
                                    <span className="text-xs text-gray-400">
                                        {currentTicket.abuse_reports?.length || 0} records
                                    </span>
                                </div>

                                <div className="space-y-2">
                                    {currentTicket.abuse_reports?.length ? (
                                        evidencePage.items.map((report, index) => (
                                            <div
                                                key={report.id}
                                                className="bg-gray-50 rounded-xl p-3"
                                            >
                                                <div className="flex items-center justify-between gap-2 mb-2">
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {report.reasons?.length ? (
                                                            report.reasons.map(reason => (
                                                                <span
                                                                    key={reason}
                                                                    className="text-xs font-medium bg-red-50 text-red-700 px-2 py-1 rounded-md"
                                                                >
                                                                    {reason.replace(/_/g, ' ')}
                                                                </span>
                                                            ))
                                                        ) : (
                                                            <span className="text-xs text-gray-400">
                                                                No reason provided
                                                            </span>
                                                        )}
                                                    </div>

                                                    <span className="text-[11px] text-gray-400 shrink-0">
                                                        {new Date(report.created_at).toLocaleDateString()}
                                                    </span>
                                                </div>

                                                <p className="text-sm text-gray-700 leading-relaxed">
                                                    {report.notes
                                                        ? renderHighlightedContent(
                                                            report.notes,
                                                            currentTicket.ai_flagged_snippets
                                                        )
                                                        : 'No additional notes provided.'}
                                                </p>
                                            </div>
                                        ))
                                    ) : (
                                        <p className="text-sm text-gray-400">
                                            No report records available.
                                        </p>
                                    )}
                                </div>
                            </section>

<div className="px-3 py-3"><Pagination currentPage={evidencePage.page} totalItems={evidencePage.total} pageSize={10} onPageChange={evidencePage.setPage} itemLabel="reports" /></div>
                            {/* 5. AI Assessment */}
                            <section className="space-y-3">
                                <h3 className="text-sm font-bold text-gray-900">
                                    AI Assessment
                                </h3>

                                {/* Severity Progress */}
                                <div>
                                    <div className="flex justify-between text-xs mb-1.5">
                                        <span className="text-gray-500">
                                            Risk Level
                                        </span>
                                        <span className="font-semibold text-gray-700">
                                            {Math.min(100, Math.max(0, currentTicket.calculated_severity_score))} / 100
                                        </span>
                                    </div>

                                    <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                                        <div
                                            className="h-full bg-amber-500 rounded-full transition-all"
                                            style={{
                                                width: `${Math.min(100, Math.max(0, currentTicket.calculated_severity_score))}%`
                                            }}
                                        />
                                    </div>
                                </div>

                                {/* AI Insights */}
                                <div className="border border-gray-100 rounded-xl p-3">
                                    <p className="text-xs font-semibold text-gray-500 mb-1.5">
                                        AI Insights
                                    </p>
                                    <p className="text-sm text-gray-700 leading-relaxed">
                                        {currentTicket.ai_insights_summary || 'AI insights are not available yet.'}
                                    </p>
                                </div>

                                {/* AI Confidence Assessment */}
                                <div className="border border-gray-100 rounded-xl p-3 space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <p className="text-xs font-semibold text-gray-500">
                                            AI Confidence Assessment
                                        </p>

                                        <span
                                            className={`text-xs font-semibold px-2 py-1 rounded-full ${currentTicket.ai_confidence_level === 'High' || currentTicket.ai_confidence_level === 'Very High'
                                                ? 'bg-green-50 text-green-700'
                                                : currentTicket.ai_confidence_level === 'Moderate'
                                                    ? 'bg-amber-50 text-amber-700'
                                                    : currentTicket.ai_confidence_level === 'Low' || currentTicket.ai_confidence_level === 'Very Low'
                                                        ? 'bg-red-50 text-red-700'
                                                        : 'bg-gray-100 text-gray-500'
                                                }`}
                                        >
                                            {currentTicket.ai_confidence_level === 'Very High' ? 'High' : currentTicket.ai_confidence_level === 'Very Low' ? 'Low' : currentTicket.ai_confidence_level || 'Not Available'}
                                        </span>
                                    </div>

                                    <div>
                                        <div className="flex justify-between text-xs mb-1.5">
                                            <span className="text-gray-500">Confidence Score</span>
                                            <span className="font-semibold text-gray-700">
                                                {currentTicket.ai_confidence_score !== null
                                                    ? `${currentTicket.ai_confidence_score}%`
                                                    : 'N/A'}
                                            </span>
                                        </div>

                                        <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                                            <div
                                                className="h-full bg-blue-500 rounded-full transition-all"
                                                style={{
                                                    width: `${Math.min(100, Math.max(0, currentTicket.ai_confidence_score ?? 0))}%`
                                                }}
                                            />
                                        </div>
                                    </div>

                                    <div className="bg-gray-50 rounded-lg p-2.5">
                                        <p className="text-xs font-medium text-gray-500 mb-1">
                                            Confidence Explanation
                                        </p>
                                        <p className="text-xs text-gray-700 leading-relaxed">
                                            {currentTicket.ai_confidence_explanation ||
                                                'Confidence explanation is not available yet.'}
                                        </p>
                                    </div>

                                    <p className="text-[11px] text-gray-400">
                                        Confidence indicates the reliability of the AI assessment, not the final moderation decision.
                                        All reports require administrator review.
                                    </p>
                                </div>

                                {/* AI Severity Factor Breakdown */}
                                <div className="border border-gray-100 rounded-xl p-3 space-y-3">
                                    <div>
                                        <p className="text-xs font-semibold text-gray-500">
                                            AI Severity Factor Breakdown
                                        </p>
                                        <p className="text-[11px] text-gray-400 mt-0.5">
                                            Individual factor scores contributing to the overall severity score
                                        </p>
                                    </div>

                                    {[
                                        {
                                            label: 'Report Frequency',
                                            score: currentTicket.ai_report_frequency_score
                                        },
                                        {
                                            label: 'Report Consistency',
                                            score: currentTicket.ai_report_consistency_score
                                        },
                                        {
                                            label: 'Food Safety Concern',
                                            score: currentTicket.ai_food_safety_score
                                        },
                                        {
                                            label: 'Evidence Strength',
                                            score: currentTicket.ai_evidence_strength_score
                                        }
                                    ].map((factor) => (
                                        <div key={factor.label}>
                                            <div className="flex justify-between items-center mb-1.5">
                                                <span className="text-xs text-gray-600">
                                                    {factor.label}
                                                </span>
                                                <span className="text-xs font-semibold text-gray-700">
                                                    {factor.score !== null ? `${factor.score}/100` : 'N/A'}
                                                </span>
                                            </div>

                                            <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                                                <div
                                                    className="h-full bg-indigo-500 rounded-full transition-all"
                                                    style={{
                                                        width: `${Math.min(100, Math.max(0, factor.score ?? 0))}%`
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                {/* Manual AI Analysis */}
                                <div className="flex flex-col items-end gap-2 pt-2">
                                    {aiActionMessage && (
                                        <p className={`text-xs ${aiActionMessage.includes('successfully')
                                            ? 'text-green-700'
                                            : 'text-red-600'
                                            }`}>
                                            {aiActionMessage}
                                        </p>
                                    )}

                                    {analyzingTicketId === currentTicket.id && (
                                        <div className="w-full sm:w-[320px] rounded-xl border border-green-100 bg-green-50/70 p-3">
                                            <div className="flex items-center gap-2 text-sm font-semibold text-green-800">
                                                <span className="h-4 w-4 rounded-full border-2 border-green-700 border-t-transparent animate-spin" />
                                                AI is analysing the reports...
                                            </div>
                                            <p className="mt-1.5 text-xs text-gray-600">
                                                Evaluating report consistency, food safety risk and evidence strength.
                                            </p>
                                            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-green-100">
                                                <div className="h-full w-full rounded-full bg-green-600 animate-pulse opacity-70" />
                                            </div>
                                            <p className="mt-2 text-right text-[11px] text-gray-500 tabular-nums">
                                                Elapsed time: {analysisElapsedSeconds}s
                                            </p>
                                        </div>
                                    )}

                                    <button
                                        onClick={() => handleManualAIAnalysis(currentTicket.id)}
                                        disabled={
                                            analyzingTicketId === currentTicket.id ||
                                            currentTicket.ai_analysis_status === 'processing'
                                        }
                                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#256428] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                    >
                                        <Sparkles size={15} />

                                        {analyzingTicketId === currentTicket.id ||
                                            currentTicket.ai_analysis_status === 'processing'
                                            ? 'Analysing...'
                                            : currentTicket.ai_analysis_status === 'completed'
                                                ? 'Re-analyse AI'
                                                : currentTicket.ai_analysis_status === 'failed'
                                                    ? 'Retry AI Analysis'
                                                    : 'Run AI Analysis'}
                                    </button>
                                </div>

                                {/* Suggested Action */}
                                <div className="bg-green-50/70 border border-green-100 rounded-xl p-3">
                                    <div className="flex items-center gap-2 mb-2">
                                        <Sparkles size={15} className="text-green-700" />
                                        <p className="text-sm font-semibold text-green-800">
                                            Suggested Action
                                        </p>
                                    </div>

                                    <p className="text-sm text-gray-700 leading-relaxed">
                                        {currentTicket.ai_suggested_action || 'No AI suggestion available yet.'}
                                    </p>

                                    <p className="text-[11px] text-gray-400 mt-2">
                                        AI-generated recommendation. Administrator review is required.
                                    </p>
                                </div>
                            </section>

                        </div>

                        {/* Fixed Bottom Actions */}
                        <div className="shrink-0 border-t border-gray-100 bg-white px-5 py-3 flex items-center justify-between gap-3">

                            <p className="hidden sm:block text-xs text-gray-400">
                                Review the evidence before making a decision.
                            </p>

                            <button
                                onClick={() => handleDismissTicket(currentTicket.id)}
                                disabled={
                                    currentTicket.ticket_status === 'resolved' ||
                                    isResolvingTicket
                                }
                                className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold text-gray-600 border border-gray-200 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors"
                            >
                                Resolve Ticket
                            </button>
                        </div>

                    </div>
                )}

            </div>
        </div >
    );
}