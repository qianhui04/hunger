
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
    render,
    screen,
    waitFor,
    fireEvent,
    cleanup,
} from '@testing-library/react';
import { AbuseSafety } from '../../pages/AbuseSafety';

const { mockUser, mockNavigate } = vi.hoisted(() => ({
    mockUser: {
        id: 'admin_001',
        role: 'admin',
    },
    mockNavigate: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
    useAuth: () => ({ user: mockUser }),
}));

vi.mock('../lib/supabaseClient', () => ({
    supabase: {
        auth: {
            getSession: vi.fn(async () => ({
                data: {
                    session: {
                        access_token: 'test-access-token',
                    },
                },
                error: null,
            })),
        },
    },
}));

vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual<any>('react-router-dom');

    return {
        ...actual,
        useNavigate: () => mockNavigate,
    };
});

const mockConfig = {
    report_frequency_weight: 20,
    report_consistency_weight: 25,
    food_safety_weight: 35,
    evidence_strength_weight: 20,
    confidence_threshold: 80,
};

const createReport = (id: string, notes: string) => ({
    id,
    listing_id: 'listing_001',
    claim_id: null,
    reporter: {
        uid: `reporter_${id}`,
        name: `Reporter ${id}`,
        email: `reporter${id}@um.edu.my`,
    },
    reported_user_uid: 'user_001',
    report_type: 'listing' as const,
    reasons: ['unfresh_food'],
    notes,
    created_at: '2026-12-01T10:00:00.000Z',
});

const createTicket = (
    id: string,
    userName: string,
    severity: number,
    reportCount: number,
    listingId: string,
    reports: ReturnType<typeof createReport>[],
) => ({
    id,
    target_object_id: listingId,
    target_type: 'listing' as const,
    reported_user_uid: 'user_001',

    report_count: reportCount,
    calculated_severity_score: severity,

    ticket_status: 'unresolved' as const,

    ai_analysis_status: 'completed' as const,
    ai_analysis_version: 1,
    ai_analysis_error: null,
    ai_insights_summary: 'Multiple reports indicate potential food quality issues.',
    ai_suggested_action: 'Review the reported food listing and verify the submitted evidence.',
    ai_behavioral_tag: 'Chronic Offender',
    ai_flagged_snippets: ['spoiled'],

    ai_report_frequency_score: 80,
    ai_report_consistency_score: 75,
    ai_food_safety_score: 90,
    ai_evidence_strength_score: 85,

    ai_confidence_score: 92,
    ai_confidence_explanation: 'Multiple consistent reports support this assessment.',
    ai_confidence_level: 'High' as const,

    created_at: '2026-12-01T10:00:00.000Z',
    updated_at: '2026-12-01T10:00:00.000Z',
    resolved_at: null,

    reportedUser: {
        uid: 'user_001',
        name: userName,
        email: 'reporteduser@um.edu.my',
    },

    listing: {
        id: listingId,
        event_name: `Food Sharing ${id}`,
        food_type: 'Cooked Food',
        short_description: 'This food may be spoiled and unsuitable for consumption.',
        image_url: null,
        pickup_location: 'FSKTM',
    },

    abuse_reports: reports,
});

const mockTickets = [
    createTicket(
        'ticket_low',
        'Low Risk User',
        35,
        1,
        'listing_low',
        [createReport('low_001', 'Food quality concern.')],
    ),
    createTicket(
        'ticket_high',
        'High Risk User',
        85,
        3,
        'listing_001',
        [
            createReport('report_001', 'I noticed spoiled food.'),
            createReport('report_002', 'The food appears spoiled.'),
            createReport('report_003', 'Possible spoiled food issue.'),
        ],
    ),
    createTicket(
        'ticket_medium',
        'Medium Risk User',
        60,
        1,
        'listing_medium',
        [createReport('medium_001', 'Food condition needs checking.')],
    ),
];

const mockStatistics = {
    totalTickets: 3,
    unresolvedTickets: 3,
    resolvedTickets: 0,
    listingReports: 5,
    claimReports: 0,
    userReports: 0,
};

function mockFetch() {
    const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
        const requestUrl = String(url);

        if (requestUrl.endsWith('/tickets/statistics')) {
            return {
                ok: true,
                json: async () => mockStatistics,
            };
        }

        if (requestUrl.endsWith('/tickets')) {
            return {
                ok: true,
                json: async () => mockTickets,
            };
        }

        if (requestUrl.endsWith('/ai-config')) {
            return {
                ok: true,
                json: async () => ({
                    success: true,
                    data: mockConfig,
                }),
            };
        }

        return {
            ok: false,
            json: async () => ({
                success: false,
                message: 'Unexpected API request',
            }),
        };
    });

    vi.stubGlobal('fetch', fetchMock);

    return fetchMock;
}

async function renderLoadedPage() {
    mockFetch();

    render(<AbuseSafety />);

    await screen.findByText('Incident Review');

    // Select the high-severity ticket for detail-panel tests.
    const highRiskUser = screen.getAllByText('High Risk User')[0];
    fireEvent.click(highRiskUser);

    await screen.findByText('Food Sharing ticket_high');

    return true;
}

describe('Abuse Reporting and Moderation Module', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockUser.role = 'admin';
        vi.stubGlobal('alert', vi.fn());
    });

    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    // UT-07-001: Review Submitted Abuse Reports
    it('UT-07-001 - should allow admins to review submitted abuse reports', async () => {
        await renderLoadedPage();

        expect(screen.getByText('Abuse Management Workspace')).toBeInTheDocument();
        expect(screen.getByText('Ticket Queue')).toBeInTheDocument();
        expect(screen.getByText('Incident Review')).toBeInTheDocument();

        expect(screen.getAllByText('High Risk User').length).toBeGreaterThan(0);
        expect(screen.getByText('reporteduser@um.edu.my')).toBeInTheDocument();

        expect(screen.getByText('Reported Listing')).toBeInTheDocument();
        expect(screen.getByText('Reported User')).toBeInTheDocument();
        expect(screen.getByText('Report Evidence')).toBeInTheDocument();

        expect(screen.getByText('Food Sharing ticket_high')).toBeInTheDocument();
        expect(screen.getByText('FSKTM')).toBeInTheDocument();
        expect(screen.getByText('I noticed spoiled food.')).toBeInTheDocument();
    });

    // UT-07-002: Sort Abuse Queue by Severity
    it('UT-07-002 - should sort abuse tickets in descending severity order', async () => {
        await renderLoadedPage();

        const pageText = document.body.textContent || '';

        const highPosition = pageText.indexOf('High Risk User');
        const mediumPosition = pageText.indexOf('Medium Risk User');
        const lowPosition = pageText.indexOf('Low Risk User');

        expect(highPosition).toBeGreaterThanOrEqual(0);
        expect(mediumPosition).toBeGreaterThan(highPosition);
        expect(lowPosition).toBeGreaterThan(mediumPosition);
    });

    // UT-07-003: Aggregate Duplicate Abuse Reports
    it('UT-07-003 - should display one aggregated ticket with its report count and evidence records', async () => {
        await renderLoadedPage();

        // Verify the aggregated report count.
        expect(screen.getByText('3 records')).toBeInTheDocument();

        // Verify the Report Evidence section is displayed.
        expect(screen.getByText('Report Evidence')).toBeInTheDocument();

        // Confirm only one queue entry is rendered for this ticket ID.
        expect(screen.getAllByText('#ticket_h')).toHaveLength(1);
    });

    // UT-07-004: Display AI-Driven Insights
    it('UT-07-004 - should display AI-generated assessment information', async () => {
        await renderLoadedPage();

        expect(screen.getByText('AI Assessment')).toBeInTheDocument();
        expect(screen.getByText('AI Insights')).toBeInTheDocument();

        expect(
            screen.getByText(
                'Multiple reports indicate potential food quality issues.'
            )
        ).toBeInTheDocument();

        expect(screen.getByText('AI Confidence Assessment')).toBeInTheDocument();
        expect(screen.getByText('High')).toBeInTheDocument();
        expect(screen.getByText('92%')).toBeInTheDocument();

        expect(
            screen.getByText(
                'Multiple consistent reports support this assessment.'
            )
        ).toBeInTheDocument();

        expect(screen.getByText('AI Severity Factor Breakdown')).toBeInTheDocument();
        expect(screen.getByText('Report Frequency')).toBeInTheDocument();
        expect(screen.getByText('Report Consistency')).toBeInTheDocument();
        expect(screen.getByText('Food Safety Concern')).toBeInTheDocument();
        expect(screen.getByText('Evidence Strength')).toBeInTheDocument();
    });

    // UT-07-005: Display AI Suggested Action
    it('UT-07-005 - should display the AI suggested action as informational text', async () => {
        await renderLoadedPage();

        expect(screen.getByText('Suggested Action')).toBeInTheDocument();

        expect(
            screen.getByText(
                'Review the reported food listing and verify the submitted evidence.'
            )
        ).toBeInTheDocument();

        expect(
            screen.queryByRole('button', { name: /AI Suggested Action/i })
        ).not.toBeInTheDocument();
    });

    // UT-07-006: Display Behavioral Insight Tag
    it('UT-07-006 - should display the reported user behavioral insight tag', async () => {
        await renderLoadedPage();

        expect(screen.getByText('Reported User')).toBeInTheDocument();
        expect(screen.getAllByText('High Risk User')).toHaveLength(2);
        expect(screen.getByText('Chronic Offender')).toBeInTheDocument();
    });

    // UT-07-007: Highlight AI-Flagged Content
    it('UT-07-007 - should highlight AI-flagged text in listing descriptions and report notes', async () => {
        await renderLoadedPage();

        const highlightedPhrases = screen.getAllByTitle('AI-flagged phrase');

        // One highlighted phrase in the listing description
        // and one in each of the three report notes.
        expect(highlightedPhrases).toHaveLength(4);

        highlightedPhrases.forEach((phrase) => {
            expect(phrase).toHaveClass('bg-red-100');
            expect(phrase).toHaveClass('underline');
        });

        expect(
            screen.queryByTitle('AI-flagged image region')
        ).not.toBeInTheDocument();
    });
});
