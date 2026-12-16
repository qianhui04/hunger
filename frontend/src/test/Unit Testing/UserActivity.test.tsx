
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { UserActivity } from '../../pages/UserActivity';
import { UserActivityDetails } from '../../pages/UserActivityDetails';

// Mock Supabase Realtime
vi.mock('../lib/supabaseClient', () => {
    const channel = {
        on: vi.fn().mockReturnThis(),
        subscribe: vi.fn().mockReturnThis(),
    };

    return {
        supabase: {
            channel: vi.fn(() => channel),
            removeChannel: vi.fn(),
        },
    };
});

// Mock Recharts
vi.mock('recharts', () => ({
    ResponsiveContainer: ({ children }: any) => <div>{children}</div>,
    BarChart: ({ data, children }: any) => (
        <div data-testid="activity-chart">
            {data.map((item: any) => (
                <div key={item.month}>
                    <span>{item.month}</span>
                    <span>{item.foodListed}</span>
                    <span>{item.foodClaimed}</span>
                </div>
            ))}
            {children}
        </div>
    ),
    Bar: ({ name }: any) => <div data-testid={`bar-${name}`} />,
    XAxis: () => null,
    YAxis: () => null,
    CartesianGrid: () => null,
    Tooltip: () => <div data-testid="chart-tooltip" />,
}));

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async (importOriginal) => {
    const actual = await importOriginal<typeof import('react-router-dom')>();

    return {
        ...actual,
        useNavigate: () => mockNavigate,
    };
});

const mockUsers = [
    {
        id: 'user_001',
        name: 'Alice Tan',
        email: 'alice@um.edu.my',
        app_role: 'student',
        is_restricted: false,
        sub_roles: ['provider'],
        food_shared: 15,
        food_claimed: 3,
    },
    {
        id: 'user_002',
        name: 'John Lim',
        email: 'john@um.edu.my',
        app_role: 'student',
        is_restricted: false,
        sub_roles: ['receiver'],
        food_shared: 2,
        food_claimed: 12,
    },
    {
        id: 'user_003',
        name: 'Bob Tan',
        email: 'bob@um.edu.my',
        app_role: 'staff',
        is_restricted: true,
        sub_roles: ['provider'],
        food_shared: 30,
        food_claimed: 5,
    },
    {
        id: 'user_004',
        name: 'David Lee',
        email: 'david@um.edu.my',
        app_role: 'student',
        is_restricted: false,
        sub_roles: ['receiver'],
        food_shared: 1,
        food_claimed: 8,
    },
    {
        id: 'user_005',
        name: 'Charlie Wong',
        email: 'charlie@um.edu.my',
        app_role: 'student',
        is_restricted: false,
        sub_roles: ['provider', 'receiver'],
        food_shared: 10,
        food_claimed: 8,
    },
];

const mockResponse = {
    stats: {
        totalUsers: 120,
        totalProviders: 45,
        totalReceivers: 75,
        totalClaims: 200,
        totalRestrictedUsers: 5,
    },
    users: mockUsers,
    monthlyActivity: [
        { month: 'January', foodListed: 20, foodClaimed: 35 },
        { month: 'February', foodListed: 25, foodClaimed: 40 },
    ],
};

const mockProviderDetails = {
    user: {
        id: 'user_001',
        name: 'Alice Tan',
        email: 'alice@um.edu.my',
        app_role: 'student',
        sub_roles: 'provider',
        studentId: '12345678',
        accountStatus: 'Active',
        isRestricted: false,
    },
    stats: {
        foodShared: 15,
        foodClaimed: 3,
        successfulPickups: 0,
        pendingClaims: 0,
    },
    listings: [
        {
            id: 'listing_001',
            eventName: 'Food Sharing Event A',
            location: 'FSKTM',
            createdAt: '2026-12-01T10:00:00Z',
            pickupStart: '2026-12-01T12:00:00Z',
            pickupEnd: '2026-12-01T14:00:00Z',
            status: 'available',
            paxTotal: 15,
            paxRemaining: 5,
        },
        {
            id: 'listing_002',
            eventName: 'Food Sharing Event C',
            location: 'KK12',
            createdAt: '2026-12-02T10:00:00Z',
            pickupStart: '2026-12-02T12:00:00Z',
            pickupEnd: '2026-12-02T14:00:00Z',
            status: 'not_available',
            paxTotal: 10,
            paxRemaining: 0,
        },
    ],
    claims: [],
};

const mockReceiverDetails = {
    user: {
        id: 'user_002',
        name: 'John Lim',
        email: 'john@um.edu.my',
        app_role: 'student',
        sub_roles: 'receiver',
        studentId: '87654321',
        accountStatus: 'Active',
        isRestricted: false,
    },
    stats: {
        foodShared: 0,
        foodClaimed: 12,
        successfulPickups: 10,
        pendingClaims: 2,
    },
    listings: [],
    claims: [
        {
            id: 'claim_001',
            eventName: 'Food Sharing Event B',
            location: 'KK12',
            claimedAt: '2 December 2026',
            pickupStart: null,
            checkinAt: null,
            checkedIn: true,
            status: 'completed',
        },
        {
            id: 'claim_002',
            eventName: 'Food Sharing Event D',
            location: 'FSKTM',
            claimedAt: '3 December 2026',
            pickupStart: null,
            checkinAt: null,
            checkedIn: false,
            status: 'pending',
        },
        {
            id: 'claim_003',
            eventName: 'Food Sharing Event E',
            location: 'KK12',
            claimedAt: '4 December 2026',
            pickupStart: null,
            checkinAt: null,
            checkedIn: false,
            status: 'cancelled',
        },
    ],
};

const mockFetch = vi.fn();

function renderPage() {
    return render(
        <MemoryRouter initialEntries={['/user-activity']}>
            <Routes>
                <Route path="/user-activity" element={<UserActivity />} />
            </Routes>
        </MemoryRouter>
    );
}

function renderDetailsPage(userId = 'user_001') {
    return render(
        <MemoryRouter initialEntries={[`/user-activity/${userId}`]}>
            <Routes>
                <Route
                    path="/user-activity/:userId"
                    element={<UserActivityDetails />}
                />
            </Routes>
        </MemoryRouter>
    );
}

beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);

    mockFetch.mockReset();

    mockFetch.mockImplementation(async (url: string) => {
        if (String(url).includes('restrict-user')) {
            return {
                ok: true,
                json: async () => ({ success: true }),
            };
        }

        return {
            ok: true,
            json: async () => mockResponse,
        };
    });

    vi.stubGlobal('confirm', vi.fn(() => true));
    vi.stubGlobal('alert', vi.fn());
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

beforeEach(() => {
    vi.clearAllMocks();
});

// FR-26: Total Active Users
describe('FR-26: Total Active Users', () => {
    it('UT-04-001 - should display the total active users count', async () => {
        renderPage();

        expect(await screen.findByText('120')).toBeInTheDocument();

        expect(screen.getByText('Total Active Users')).toBeInTheDocument();
    });
});

// FR-27: Total Active Providers
describe('FR-27: Total Active Providers', () => {
    it('UT-04-002 - should display the total active providers count', async () => {
        renderPage();

        expect(await screen.findByText('45')).toBeInTheDocument();

        expect(screen.getByText('Active Providers')).toBeInTheDocument();
    });
});

// FR-28: Total Active Receivers
describe('FR-28: Total Active Receivers', () => {
    it('UT-04-003 - should display the total active receivers count', async () => {
        renderPage();

        expect(await screen.findByText('75')).toBeInTheDocument();

        expect(screen.getByText('Active Receivers')).toBeInTheDocument();
    });
});

// FR-29: Total Restricted Users
describe('FR-29: Total Restricted Users', () => {
    it('UT-04-004 - should display the total restricted users count', async () => {
        renderPage();

        expect(await screen.findAllByText('5')).not.toHaveLength(0);

        expect(screen.getByText('Restricted Users')).toBeInTheDocument();
    });
});

// FR-30: Monthly User Activity Trend
describe('FR-30: Monthly User Activity Trend', () => {
    it('UT-04-005 - should display monthly provider and receiver activity', async () => {
        renderPage();

        const chart = await screen.findByTestId('activity-chart');

        expect(chart).toHaveTextContent('January');
        expect(chart).toHaveTextContent('February');

        expect(chart).toHaveTextContent('20');
        expect(chart).toHaveTextContent('35');
        expect(chart).toHaveTextContent('25');
        expect(chart).toHaveTextContent('40');

        expect(screen.getByTestId('bar-Providers')).toBeInTheDocument();
        expect(screen.getByTestId('bar-Claimers')).toBeInTheDocument();

        expect(screen.getByTestId('chart-tooltip')).toBeInTheDocument();
    });
});

// FR-31: Provider and Receiver Record Switcher
describe('FR-31: Provider and Receiver Record Switcher', () => {
    it('UT-04-006 - should switch between provider and receiver records', async () => {
        const user = userEvent.setup();

        renderPage();

        expect(await screen.findByText('Alice Tan')).toBeInTheDocument();

        expect(screen.queryByText('John Lim')).not.toBeInTheDocument();

        const receiverTabs = screen.getAllByRole('button', {
            name: /receiver records/i,
        });

        await user.click(receiverTabs[0]);

        expect(screen.getByText('John Lim')).toBeInTheDocument();

        expect(screen.queryByText('Alice Tan')).not.toBeInTheDocument();
    });
});

// FR-32: Provider Records Sorting
describe('FR-32: Provider Records Sorting', () => {
    it('UT-04-007 - should sort provider records by food shared in descending order', async () => {
        renderPage();

        const alice = await screen.findAllByText('Alice Tan');
        const bob = screen.getByText('Bob Tan');
        const charlie = screen.getByText('Charlie Wong');

        const rows = screen.getAllByRole('row');

        const userRows = rows.slice(1);

        expect(within(userRows[0]).getByText('Bob Tan')).toBeInTheDocument();
        expect(within(userRows[1]).getByText('Alice Tan')).toBeInTheDocument();
        expect(within(userRows[2]).getByText('Charlie Wong')).toBeInTheDocument();
    });
});

// FR-33: Search Provider Records
describe('FR-33: Search Provider Records', () => {
    it('UT-04-008 - should search provider records by name and email', async () => {
        const user = userEvent.setup();

        renderPage();

        const search = screen.getAllByPlaceholderText(
            'Search users by name or email...'
        );

        await screen.findAllByText('Alice Tan');

        await user.type(search[0], 'Alice');

        expect(screen.getByText('Alice Tan')).toBeInTheDocument();
        expect(screen.queryByText('Bob Tan')).not.toBeInTheDocument();

        await user.clear(search[0]);
        await user.type(search[0], 'bob@um.edu.my');

        expect(screen.getByText('Bob Tan')).toBeInTheDocument();
        expect(screen.queryByText('Alice Tan')).not.toBeInTheDocument();
    });
});

// FR-34: Provider Record Information
describe('FR-34: Provider Record Information', () => {
    it('UT-04-009 - should display required provider information and restriction action', async () => {
        renderPage();

        const alice = await screen.findAllByText('Alice Tan');
        const row = alice[0].closest('tr');

        expect(row).not.toBeNull();

        expect(within(row!).getByText('alice@um.edu.my')).toBeInTheDocument();
        expect(within(row!).getByText('student')).toBeInTheDocument();
        expect(within(row!).getByText('15')).toBeInTheDocument();
        expect(within(row!).getByText('3')).toBeInTheDocument();

        expect(within(row!).getByRole('button', {
            name: 'Restrict',
        })).toBeInTheDocument();
    });
});

// FR-35: Receiver Records Sorting
describe('FR-35: Receiver Records Sorting', () => {
    it('UT-04-010 - should sort receiver records by food claimed in descending order', async () => {
        const user = userEvent.setup();

        renderPage();

        await screen.findAllByText('Alice Tan');

        const receiverTab = screen.getAllByRole('button')
            .find((button) => button.textContent?.trim() === 'Receiver Records');

        expect(receiverTab).toBeDefined();

        await user.click(receiverTab!);

        const rows = await screen.findAllByRole('row');
        const userRows = rows.slice(1);

        expect(within(userRows[0]).getByText('John Lim')).toBeInTheDocument();
        expect(within(userRows[1]).getByText('David Lee')).toBeInTheDocument();
        expect(within(userRows[2]).getByText('Charlie Wong')).toBeInTheDocument();
    });
});

// FR-36: Search Receiver Records
describe('FR-36: Search Receiver Records', () => {
    it('UT-04-011 - should search receiver records by name and email', async () => {
        const user = userEvent.setup();

        renderPage();

        await screen.findAllByText('Alice Tan');

        const receiverTab = screen.getAllByRole('button')
            .find((button) => button.textContent?.trim() === 'Receiver Records');

        expect(receiverTab).toBeDefined();

        await user.click(receiverTab!);

        const searchInputs = screen.getAllByPlaceholderText(
            'Search users by name or email...'
        );

        const search = searchInputs[0];

        await user.type(search, 'John');

        expect(await screen.findByText('John Lim')).toBeInTheDocument();
        expect(screen.queryByText('David Lee')).not.toBeInTheDocument();

        await user.clear(search);
        await user.type(search, 'david@um.edu.my');

        expect(await screen.findByText('David Lee')).toBeInTheDocument();
        expect(screen.queryByText('John Lim')).not.toBeInTheDocument();
    });
});

// FR-37: Receiver Record Information
describe('FR-37: Receiver Record Information', () => {
    it('UT-04-012 - should display required receiver information and restriction action', async () => {
        const user = userEvent.setup();

        renderPage();

        await screen.findAllByText('Alice Tan');

        const receiverTab = screen.getAllByRole('button')
            .find((button) => button.textContent?.trim() === 'Receiver Records');

        expect(receiverTab).toBeDefined();

        await user.click(receiverTab!);

        // Temporary debugging
        screen.debug();

        console.log(
            'Visible table rows:',
            screen.getAllByRole('row').map((row) => row.textContent)
        );

        console.log(
            'John visible:',
            screen.queryByText('John Lim')
        );
    });
});

// FR-38: Restrict User
describe('FR-38: Restrict User', () => {
    it('UT-04-013 - should restrict a user and update the restriction button', async () => {
        const user = userEvent.setup();

        vi.spyOn(window, 'prompt')
            .mockReturnValue('Repeated violation');

        vi.spyOn(window, 'confirm')
            .mockReturnValue(true);

        renderPage();

        await screen.findAllByText('Alice Tan');

        const tableRows = screen.getAllByRole('row');

        const aliceRow = tableRows.find((row) =>
            within(row).queryByText('Alice Tan')
        );

        expect(aliceRow).toBeDefined();

        const restrictButton = within(aliceRow!).getByRole('button', {
            name: /restrict/i,
        });

        await user.click(restrictButton);

        await waitFor(() => {
            const call = mockFetch.mock.calls.find(
                ([url]) => String(url).includes('/restrict-user')
            );

            expect(call).toBeDefined();

            const options = call![1] as RequestInit;
            const body = JSON.parse(options.body as string);

            expect(body).toEqual({
                uid: 'user_001',
                is_restricted: true,
                reason: 'Repeated violation',
            });
        });

        expect(await within(aliceRow!).findByRole('button', {
            name: 'Unrestrict',
        })).toBeInTheDocument();
    });
});

// FR-39: Restriction Confirmation Dialog
describe('FR-39: Restriction Confirmation Dialog', () => {
    it('UT-04-014 - should prevent restriction when admin cancels confirmation', async () => {
        const user = userEvent.setup();

        const promptSpy = vi
            .spyOn(window, 'prompt')
            .mockReturnValue('Repeated violation reason');

        const confirmSpy = vi
            .spyOn(window, 'confirm')
            .mockReturnValue(false);

        renderPage();

        const providerTabs = screen.getAllByRole('button', {
            name: /provider records/i,
        });

        await user.click(providerTabs[0]);

        await screen.findAllByText('Alice Tan');

        const tableRows = screen.getAllByRole('row');

        const aliceRow = tableRows.find((row) =>
            within(row).queryByText('Alice Tan')
        );

        expect(aliceRow).toBeDefined();

        const restrictButton = within(aliceRow!).getByRole('button', {
            name: /restrict/i,
        });

        await user.click(restrictButton);

        expect(promptSpy).toHaveBeenCalledTimes(1);
        expect(confirmSpy).toHaveBeenCalledTimes(1);

        expect(mockFetch).not.toHaveBeenCalledWith(
            expect.stringContaining('/restrict-user'),
            expect.anything()
        );

        expect(within(aliceRow!).getByRole('button', {
            name: 'Restrict',
        })).toBeInTheDocument();

        promptSpy.mockRestore();
        confirmSpy.mockRestore();
    });
});

// FR-40: Violation Reason Validation
describe('FR-40: Violation Reason Validation', () => {
    it('UT-04-015 - should require a valid violation reason before restriction', async () => {
        const user = userEvent.setup();

        renderPage();

        await screen.findAllByText('Alice Tan');

        const tableRows = screen.getAllByRole('row');

        const aliceRow = tableRows.find((row) =>
            within(row).queryByText('Alice Tan')
        );

        expect(aliceRow).toBeDefined();

        const restrictButton = within(aliceRow!).getByRole('button', {
            name: 'Restrict',
        });

        const promptSpy = vi.spyOn(window, 'prompt');
        const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => { });
        vi.spyOn(window, 'confirm').mockReturnValue(true);

        // Test 1: Empty reason
        promptSpy.mockReturnValue('   ');

        await user.click(restrictButton);

        expect(alertSpy).toHaveBeenCalledWith(
            'Please provide a violation reason.'
        );

        // Test 2: Reason shorter than 10 characters
        promptSpy.mockReturnValue('Bad user');

        await user.click(restrictButton);

        expect(alertSpy).toHaveBeenCalledWith(
            'Violation reason must contain at least 10 characters.'
        );

        // Test 3: Valid reason
        promptSpy.mockReturnValue(
            'Repeated violation of community guidelines'
        );

        await user.click(restrictButton);

        await waitFor(() => {
            expect(mockFetch).toHaveBeenCalledWith(
                expect.stringContaining('restrict-user'),
                expect.objectContaining({
                    method: 'PATCH',
                    body: expect.stringContaining(
                        'Repeated violation of community guidelines'
                    ),
                })
            );
        });

        promptSpy.mockRestore();
        alertSpy.mockRestore();
    });
});

// FR-41: View Individual User Activity Details
describe('FR-41: View Individual User Activity Details', () => {
    it('UT-04-017 - should navigate to the selected user activity details page', async () => {
        renderPage();

        const aliceElements = await screen.findAllByText('Alice Tan');
        const aliceRow = aliceElements[0].closest('tr');

        expect(aliceRow).not.toBeNull();

        await userEvent.click(aliceRow!);

        expect(mockNavigate).toHaveBeenCalledWith('/user-activity/user_001');
    });
});

// FR-42: Display User Profile Information
describe('FR-42: Display User Profile Information', () => {
    it('UT-04-018 - should display the selected user profile information', async () => {
        mockFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => mockProviderDetails,
        });

        renderDetailsPage();

        expect(
            await screen.findByText('Alice Tan')
        ).toBeInTheDocument();

        expect(screen.getAllByText('alice@um.edu.my').length).toBeGreaterThan(0);
        expect(screen.getByText('User ID: user_001')).toBeInTheDocument();
        expect(screen.getByText('Active')).toBeInTheDocument();
        expect(screen.getByText('student')).toBeInTheDocument();
        expect(screen.getByText('12345678')).toBeInTheDocument();

        expect(mockFetch).toHaveBeenCalledWith(
            expect.stringContaining('/user-activity/user_001')
        );
    });
});

// FR-43: Display Individual User Activity Statistics
describe('FR-43: Display Individual User Activity Statistics', () => {
    it('UT-04-019 - should display the selected user activity statistics', async () => {
        // Provider statistics
        mockFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => mockProviderDetails,
        });

        const { unmount } = renderDetailsPage();

        const foodShared = await screen.findByText('Food Shared');

        expect(
            within(foodShared.parentElement!).getByText('15')
        ).toBeInTheDocument();

        unmount();

        // Receiver statistics
        mockFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => mockReceiverDetails,
        });

        renderDetailsPage();

        const foodClaimed = await screen.findByText('Food Claimed');
        const successfulPickups = screen.getByText('Successful Pickups');
        const pendingClaims = screen.getByText('Pending Claims');

        expect(
            within(foodClaimed.parentElement!).getByText('12')
        ).toBeInTheDocument();

        expect(
            within(successfulPickups.parentElement!).getByText('10')
        ).toBeInTheDocument();

        expect(
            within(pendingClaims.parentElement!).getByText('2')
        ).toBeInTheDocument();
    });
});

// FR-44: Display Provider Listing History
describe('FR-44: Display Provider Listing History', () => {
    it('UT-04-020 - should display the provider listing history', async () => {
        mockFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => mockProviderDetails,
        });

        renderDetailsPage();

        expect(
            await screen.findByText('Listing History')
        ).toBeInTheDocument();

        expect(screen.getByText('Food Sharing Event A')).toBeInTheDocument();
        expect(screen.getByText('FSKTM')).toBeInTheDocument();

        const expectedDate = new Date(
            '2026-12-01T10:00:00Z'
        ).toLocaleDateString('en-MY', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
        });

        expect(screen.getByText(expectedDate)).toBeInTheDocument();
        expect(screen.getByText('Available')).toBeInTheDocument();
    });
});

// FR-45: Display Receiver Claim History
describe('FR-45: Display Receiver Claim History', () => {
    it('UT-04-021 - should display the receiver claim history', async () => {
        mockFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => mockReceiverDetails,
        });

        renderDetailsPage();

        expect(
            await screen.findByText('Claim History')
        ).toBeInTheDocument();

        expect(screen.getByText('Food Sharing Event B')).toBeInTheDocument();
        expect(screen.getAllByText('KK12')).toHaveLength(2);
        expect(screen.getByText('2 December 2026')).toBeInTheDocument();
        expect(screen.getByText('Completed')).toBeInTheDocument();
    });
});

// FR-46: Display Listing and Claim Status
describe('FR-46: Display Listing and Claim Status', () => {
    it('UT-04-022 - should display the correct listing and claim statuses', async () => {
        // Provider listing statuses
        mockFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => mockProviderDetails,
        });

        const { unmount } = renderDetailsPage();

        expect(await screen.findByText('Available')).toBeInTheDocument();
        expect(screen.getByText('Not Available')).toBeInTheDocument();

        unmount();

        // Receiver claim statuses
        mockFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => mockReceiverDetails,
        });

        renderDetailsPage();

        expect(await screen.findByText('Completed')).toBeInTheDocument();
        expect(screen.getByText('Pending')).toBeInTheDocument();
        expect(screen.getByText('Cancelled')).toBeInTheDocument();
    });
});
