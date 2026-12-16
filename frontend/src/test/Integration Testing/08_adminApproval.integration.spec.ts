import { test, expect, Page, Response } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

const API_BASE_URL =
    process.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

// --------------------------------------------------
// TEST DATA
// --------------------------------------------------

const APPLICANTS = {
    alice: {
        id: '656ab647-6f08-4e32-80ac-f73eeb1d9f76',
        name: 'Alice Tan',
        email: 'alice@um.edu.my',
        decision: 'approved'
    },
    bob: {
        id: '7c72e354-3089-4596-b432-dab392fb1cfe',
        name: 'Bob Lee',
        email: 'bob@siswa.um.edu.my',
        decision: 'rejected'
    },
    charlie: {
        id: 'fe6365b2-d6f0-4d6e-a65c-b624535e631d',
        name: 'Charlie Wong',
        email: 'charlie@siswa.um.edu.my',
        decision: 'approved'
    }
} as const;

// --------------------------------------------------
// AUTHENTICATION HELPERS
// --------------------------------------------------

async function loginAsAdmin(page: Page) {
    await page.goto('/login');

    await page.locator('input[type="email"]')
        .fill(process.env.ADMIN_EMAIL!);

    await page.locator('input[type="password"]')
        .fill(process.env.ADMIN_PASSWORD!);

    await page.getByRole('button', {
        name: /sign in/i
    }).click();

    await page.waitForURL('**/dashboard');
}

async function loginAsSuperAdmin(page: Page) {
    if (
        !process.env.SUPER_ADMIN_EMAIL ||
        !process.env.SUPER_ADMIN_PASSWORD
    ) {
        throw new Error(
            'SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD must be configured in .env.test.'
        );
    }

    await page.goto('/login');

    await page.locator('input[type="email"]')
        .fill(process.env.SUPER_ADMIN_EMAIL);

    await page.locator('input[type="password"]')
        .fill(process.env.SUPER_ADMIN_PASSWORD);

    await page.getByRole('button', {
        name: /sign in/i
    }).click();

    await page.waitForURL('**/dashboard');
}

async function getAccessToken(page: Page): Promise<string> {
    const token = await page.evaluate(() => {
        const rawSession = sessionStorage.getItem(
            'zero-hunger-um-auth-token'
        );

        if (!rawSession) {
            return null;
        }

        try {
            const session = JSON.parse(rawSession);

            return (
                session.access_token ??
                session.session?.access_token ??
                null
            );
        } catch {
            return null;
        }
    });

    expect(
        token,
        'Authentication access token should exist after login.'
    ).toBeTruthy();

    return token as string;
}

async function getApplicantStatus(
    applicantId: string,
    accessToken: string
): Promise<string> {

    const authenticatedSupabase = createClient(
        process.env.VITE_SUPABASE_URL!,
        process.env.VITE_SUPABASE_ANON_KEY!,
        {
            global: {
                headers: {
                    Authorization: `Bearer ${accessToken}`
                }
            }
        }
    );

    const { data, error } = await authenticatedSupabase
        .from('admin_profiles')
        .select('status')
        .eq('id', applicantId)
        .single();

    if (error) {
        throw new Error(
            `Failed to retrieve applicant status: ${error.message}`
        );
    }

    return data.status;
}

// --------------------------------------------------
// RESPONSE HELPERS
// --------------------------------------------------

function isDecisionResponse(
    response: Response,
    applicantId: string
): boolean {
    const url = new URL(response.url());

    return (
        response.request().method() === 'POST' &&
        url.pathname.endsWith(
            `/api/admin-approval/${applicantId}/decision`
        )
    );
}

// --------------------------------------------------
// ADMIN APPROVAL INTEGRATION TESTING
// --------------------------------------------------

test.describe(
    'Admin Approval Module - Integration Testing',
    () => {

        test.beforeEach(async ({ request }) => {
            const response = await request.get(
                `${process.env.VITE_API_BASE_URL}/health`
            );

            expect(
                response.ok(),
                'Backend server should be running.'
            ).toBeTruthy();
        });

        test(
            'IT-08-001 - Verify Admin Registration Approval and Rejection Integration',
            async ({ page }) => {

                // --------------------------------------------------
                // 1. Login as Super Admin
                // --------------------------------------------------

                await loginAsSuperAdmin(page);

                // Navigate to Admin Approval page.
                // Update this URL if your actual route differs.
                await page.goto('/admin-approval');

                await expect(
                    page.getByRole('heading', {
                        name: 'Admin Registration Requests'
                    })
                ).toBeVisible();

                // --------------------------------------------------
                // 2. Verify pending requests are displayed
                // --------------------------------------------------

                await expect(
                    page.getByText(APPLICANTS.alice.name, {
                        exact: true
                    })
                ).toBeVisible();

                await expect(
                    page.getByText(APPLICANTS.bob.name, {
                        exact: true
                    })
                ).toBeVisible();

                await expect(
                    page.getByText(APPLICANTS.charlie.name, {
                        exact: true
                    })
                ).toBeVisible();

                // --------------------------------------------------
                // 3. Approve Alice
                // --------------------------------------------------

                const aliceCard = page.locator('div.bg-white')
                    .filter({
                        hasText: APPLICANTS.alice.name
                    });

                const aliceResponsePromise = page.waitForResponse(
                    response => isDecisionResponse(
                        response,
                        APPLICANTS.alice.id
                    )
                );

                await aliceCard.getByRole('button', {
                    name: /approve/i
                }).click();

                const aliceResponse = await aliceResponsePromise;
                const aliceResult = await aliceResponse.json();

                expect(aliceResponse.status()).toBe(200);

                expect(aliceResult).toMatchObject({
                    decision: 'approved',
                    decisionSaved: true
                });

                expect(typeof aliceResult.emailSent).toBe('boolean');

                await expect(
                    page.getByText(APPLICANTS.alice.name, {
                        exact: true
                    })
                ).not.toBeVisible();

                // --------------------------------------------------
                // 4. Verify Alice database status
                // --------------------------------------------------

                const superAdminToken = await getAccessToken(page);

                expect(
                    await getApplicantStatus(
                        APPLICANTS.alice.id,
                        superAdminToken
                    )
                ).toBe('approved');

                // --------------------------------------------------
                // 5. Reject Bob
                // --------------------------------------------------

                const bobCard = page.locator('div.bg-white')
                    .filter({
                        hasText: APPLICANTS.bob.name
                    });

                const bobResponsePromise = page.waitForResponse(
                    response => isDecisionResponse(
                        response,
                        APPLICANTS.bob.id
                    )
                );

                await bobCard.getByRole('button', {
                    name: /reject/i
                }).click();

                const bobResponse = await bobResponsePromise;
                const bobResult = await bobResponse.json();

                expect(bobResponse.status()).toBe(200);

                expect(bobResult).toMatchObject({
                    decision: 'rejected',
                    decisionSaved: true
                });

                expect(typeof bobResult.emailSent).toBe('boolean');

                await expect(
                    page.getByText(APPLICANTS.bob.name, {
                        exact: true
                    })
                ).not.toBeVisible();

                expect(
                    await getApplicantStatus(
                        APPLICANTS.bob.id,
                        superAdminToken
                    )
                ).toBe('rejected');

                // --------------------------------------------------
                // 6. Verify Charlie remains pending
                // --------------------------------------------------

                await expect(
                    page.getByText(APPLICANTS.charlie.name, {
                        exact: true
                    })
                ).toBeVisible();

                expect(
                    await getApplicantStatus(
                        APPLICANTS.charlie.id,
                        superAdminToken
                    )
                ).toBe('pending');

                // --------------------------------------------------
                // 7. Login as normal Admin
                // --------------------------------------------------

                await page.context().clearCookies();
                await page.goto('/login');

                await loginAsAdmin(page);

                const adminToken = await getAccessToken(page);

                // --------------------------------------------------
                // 8. Attempt unauthorized approval
                // --------------------------------------------------

                const unauthorizedResponse = await page.request.post(
                    `${API_BASE_URL}/admin-approval/${APPLICANTS.charlie.id}/decision`,
                    {
                        headers: {
                            Authorization: `Bearer ${adminToken}`,
                            'Content-Type': 'application/json'
                        },
                        data: {
                            decision: 'approved'
                        }
                    }
                );

                const responseBody = await unauthorizedResponse.text();

                console.log('Request URL:', unauthorizedResponse.url());
                console.log('Response Status:', unauthorizedResponse.status());
                console.log('Response Body:', responseBody);

                expect(unauthorizedResponse.status()).toBe(403);

                const unauthorizedResult = JSON.parse(responseBody);

                expect(unauthorizedResult.error).toBe(
                    'Only an approved super admin can process requests.'
                );

                console.log(
                    'IT-08-001 passed: Approval, rejection and unauthorized access response verified.'
                );
            }
        );
    }
);
