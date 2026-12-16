
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
    render,
    screen,
    waitFor,
    fireEvent,
    cleanup,
} from '@testing-library/react';
import { AIConfiguration } from '../../pages/AIConfiguration';

const { mockUser, mockGetSession } = vi.hoisted(() => ({
    mockUser: {
        id: 'admin_001',
        role: 'super_admin',
    },
    mockGetSession: vi.fn(async () => ({
        data: {
            session: {
                access_token: 'test-access-token',
            },
        },
    })),
}));

vi.mock('../../context/AuthContext', () => ({
    useAuth: () => ({ user: mockUser }),
}));

vi.mock('../../lib/supabaseClient', () => ({
    supabase: {
        auth: {
            getSession: mockGetSession,
        },
    },
}));

const defaultConfig = {
    report_frequency_weight: 20,
    report_consistency_weight: 25,
    food_safety_weight: 35,
    evidence_strength_weight: 20,
    confidence_threshold: 80,
};

function mockFetch() {
    const fetchMock = vi.fn(async (
        url: RequestInfo | URL,
        options?: RequestInit
    ) => {
        const requestUrl = String(url);

        if (requestUrl.endsWith('/ai-config') && options?.method === 'PUT') {
            const submittedConfig = JSON.parse(options.body as string);

            return {
                ok: true,
                json: async () => ({
                    success: true,
                    data: submittedConfig,
                }),
            };
        }

        if (requestUrl.endsWith('/ai-config')) {
            return {
                ok: true,
                json: async () => ({
                    success: true,
                    data: defaultConfig,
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

    render(<AIConfiguration />);

    await screen.findByText('AI Configuration');

    await screen.findByText('Total Weight: 100%');

    return true;
}

describe('AI Configuration Module', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockUser.id = 'admin_001';
        mockUser.role = 'super_admin';
    });

    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    // UT-07-008: Configure AI Sensitivity Parameters
    it('UT-07-008 - should display the existing AI sensitivity parameters', async () => {
        await renderLoadedPage();

        expect(screen.getByText('Severity Assessment Weights')).toBeInTheDocument();
        expect(screen.getByText('Report Frequency')).toBeInTheDocument();
        expect(screen.getByText('Report Consistency')).toBeInTheDocument();
        expect(screen.getByText('Food Safety')).toBeInTheDocument();
        expect(screen.getByText('Evidence Strength')).toBeInTheDocument();
        expect(screen.getByText('AI Confidence Threshold')).toBeInTheDocument();

        expect(screen.getByText('Total Weight: 100%')).toBeInTheDocument();
        expect(screen.getByText('80%')).toBeInTheDocument();
        expect(
            screen.getByText('Super Admin Access')
        ).toBeInTheDocument();
    });

    it('UT-07-008 - should prevent saving when severity weights do not total 100%', async () => {
        await renderLoadedPage();

        const sliders = screen.getAllByRole('slider');

        // Change Report Frequency from 20% to 30%.
        fireEvent.change(sliders[0], {
            target: { value: '30' },
        });

        expect(
            screen.getByText('Total Weight: 110%')
        ).toBeInTheDocument();

        const saveButton = screen.getByRole('button', {
            name: 'Save Configuration',
        });

        expect(saveButton).toBeDisabled();
    });

    it('UT-07-008 - should allow Super Admins to save valid AI sensitivity parameters', async () => {
        const fetchMock = mockFetch();

        render(<AIConfiguration />);

        await screen.findByText('Total Weight: 100%');

        const sliders = screen.getAllByRole('slider');

        // Change Report Frequency from 20% to 25%.
        fireEvent.change(sliders[0], {
            target: { value: '25' },
        });

        // Change Food Safety from 35% to 30%.
        fireEvent.change(sliders[2], {
            target: { value: '30' },
        });

        expect(
            screen.getByText('Total Weight: 100%')
        ).toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Save Configuration',
            })
        );

        await screen.findByText('AI configuration saved successfully.');

        await waitFor(() => {
            const putCall = fetchMock.mock.calls.find(
                ([url, options]) =>
                    String(url).endsWith('/ai-config') &&
                    options?.method === 'PUT'
            );

            expect(putCall).toBeDefined();

            expect(putCall?.[1]?.headers).toEqual(
                expect.objectContaining({
                    Authorization: 'Bearer test-access-token',
                })
            );

            expect(
                JSON.parse(putCall?.[1]?.body as string)
            ).toEqual({
                report_frequency_weight: 25,
                report_consistency_weight: 25,
                food_safety_weight: 30,
                evidence_strength_weight: 20,
                confidence_threshold: 80,
            });
        });
    });

    it('UT-07-008 - should restrict non-Super Admins to view-only access', async () => {
        mockUser.role = 'admin';

        await renderLoadedPage();

        expect(screen.getByText('View Only')).toBeInTheDocument();

        const sliders = screen.getAllByRole('slider');

        sliders.forEach((slider) => {
            expect(slider).toBeDisabled();
        });

        expect(
            screen.queryByRole('button', {
                name: 'Save Configuration',
            })
        ).not.toBeInTheDocument();
    });
});
