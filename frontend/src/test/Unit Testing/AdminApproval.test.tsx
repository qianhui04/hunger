import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AdminApproval from '../../pages/AdminApproval';
import { supabase } from '@/lib/supabaseClient';

vi.mock('@/lib/supabaseClient', () => ({
    supabase: {
        from: vi.fn(),
        auth: {
            getSession: vi.fn(),
        },
    },
}));

const mockRequests = [
    {
        id: 'admin-001',
        name: 'Alice Tan',
        email: 'alice@um.edu.my',
        role: 'admin',
        status: 'pending',
        created_at: '2026-12-01T10:00:00Z',
    },
    {
        id: 'admin-002',
        name: 'Charlie Lim',
        email: 'charlie@um.edu.my',
        role: 'admin',
        status: 'pending',
        created_at: '2026-12-02T10:00:00Z',
    },
];

const setupSupabaseMock = (requests = mockRequests) => {
    const selectBuilder = {
        eq: vi.fn().mockResolvedValue({
            data: requests,
            error: null,
        }),
    };

    vi.mocked(supabase.from).mockReturnValue({
        select: vi.fn().mockReturnValue(selectBuilder),
    } as any);

    vi.mocked(supabase.auth.getSession).mockResolvedValue({
        data: {
            session: {
                access_token: 'test-access-token',
            },
        },
        error: null,
    } as any);

    return { selectBuilder };
};

describe('Admin Approval Module', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.unstubAllGlobals();
        setupSupabaseMock();
    });

    // UT-08-001: Approve Admin Registration Request

    it('UT-08-001 - should allow the super admin to approve a pending admin registration request', async () => {
        const user = userEvent.setup();

        setupSupabaseMock([mockRequests[0]]);

        const mockFetch = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ emailSent: true }),
        });

        vi.stubGlobal('fetch', mockFetch);

        render(<AdminApproval />);

        const approveButton = await screen.findByRole('button', {
            name: /approve/i,
        });

        await user.click(approveButton);

        expect(mockFetch).toHaveBeenCalledWith(
            expect.stringContaining('/admin-approval/admin-001/decision'),
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({ decision: 'approved' }),
            })
        );

        expect(
            await screen.findByText(
                "Alice Tan's request has been approved. Notification email sent successfully."
            )
        ).toBeInTheDocument();

        expect(screen.queryByText('alice@um.edu.my')).not.toBeInTheDocument();
    });

    // UT-08-002: Reject Admin Registration Request

    it('UT-08-002 - should allow the super admin to reject a pending admin registration request', async () => {
        const user = userEvent.setup();

        setupSupabaseMock([mockRequests[0]]);

        const mockFetch = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ emailSent: true }),
        });

        vi.stubGlobal('fetch', mockFetch);

        render(<AdminApproval />);

        const rejectButton = await screen.findByRole('button', {
            name: /reject/i,
        });

        await user.click(rejectButton);

        expect(mockFetch).toHaveBeenCalledWith(
            expect.stringContaining('/admin-approval/admin-001/decision'),
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({ decision: 'rejected' }),
            })
        );

        expect(
            await screen.findByText(
                "Alice Tan's request has been rejected. Notification email sent successfully."
            )
        ).toBeInTheDocument();

        expect(screen.queryByText('alice@um.edu.my')).not.toBeInTheDocument();
    });

    // UT-08-003: View Pending Admin Registration Requests
    it('UT-08-003 - should display only pending admin registration requests with applicant details', async () => {
        const { selectBuilder } = setupSupabaseMock();

        render(<AdminApproval />);

        expect(await screen.findAllByText('Alice Tan')).toHaveLength(1);
        expect(screen.getByText('alice@um.edu.my')).toBeInTheDocument();

        expect(screen.getByText('Charlie Lim')).toBeInTheDocument();
        expect(screen.getByText('charlie@um.edu.my')).toBeInTheDocument();

        expect(selectBuilder.eq).toHaveBeenCalledWith('status', 'pending');
    });

    // UT-08-004: Notify Applicant of Approval or Rejection

    it('UT-08-004 - should display a notification after an admin registration request is approved', async () => {
        const user = userEvent.setup();

        setupSupabaseMock([
            {
                id: 'admin-001',
                name: 'Alice Tan',
                email: 'alice@um.edu.my',
                role: 'admin',
                status: 'pending',
                created_at: '2026-12-01T10:00:00Z',
            },
        ]);

        const mockFetch = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                emailSent: true,
            }),
        });

        vi.stubGlobal('fetch', mockFetch);

        render(<AdminApproval />);

        const approveButton = await screen.findByRole('button', {
            name: /approve/i,
        });

        await user.click(approveButton);

        expect(mockFetch).toHaveBeenCalledWith(
            expect.stringContaining('/admin-approval/admin-001/decision'),
            expect.objectContaining({
                method: 'POST',
                headers: expect.objectContaining({
                    Authorization: 'Bearer test-access-token',
                }),
                body: JSON.stringify({
                    decision: 'approved',
                }),
            })
        );

        expect(
            await screen.findByText(
                "Alice Tan's request has been approved. Notification email sent successfully."
            )
        ).toBeInTheDocument();
    });
});
