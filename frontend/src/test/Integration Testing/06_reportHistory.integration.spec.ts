
import { test, expect, Page } from '@playwright/test';

// --------------------------------------------------
// TEST CONFIGURATION
// --------------------------------------------------

const API_BASE_URL =
    process.env.VITE_API_BASE_URL || 'http://localhost:5000';

const REPORTS_PAGE_PATH =
    process.env.REPORTS_PAGE_PATH || '/reports';

const REPORTS = {
    pdf: {
        id: 'e803b604-15d1-45c9-bb3d-8402dcfdec5c',
        format: 'pdf',
        generatedAt: '2026-12-15T16:40:41.535890+08:00',
        filename: 'summary-report-2026-10-01-2026-11-30.pdf',
    },
    csv: {
        id: 'edb2f0f3-16ed-4b28-ac06-01ed7640afe6',
        format: 'csv',
        generatedAt: '2026-12-15T16:40:45.766619+08:00',
        filename: 'summary-report-2026-10-01-2026-11-30.csv',
    },
};

const EXPECTED_REPORT_DATA = {
    data_coverage: 15,
    totalFoodListings: 15,
    completedListings: 13,
    cancelledOrExpiredListings: 15,
    totalPaxDistributed: 3,
    totalPaxRemaining: 301,
    totalFoodSaved: 1.2,
};

// --------------------------------------------------
// HELPER FUNCTIONS
// --------------------------------------------------

async function loginAsAdmin(page: Page) {
    await page.goto('/login');

    const email = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;

    if (!email || !password) {
        throw new Error(
            'ADMIN_EMAIL or ADMIN_PASSWORD is missing from .env.test'
        );
    }

    await page.locator('input[type="email"]').fill(email);
    await page.locator('input[type="password"]').fill(password);

    await page.getByRole('button', {
        name: /sign in/i,
    }).click();

    // Wait for either successful navigation or an authentication error.
    await Promise.race([
        page.waitForURL('**/dashboard', {
            timeout: 15000,
        }),
        page.locator('.text-red-700').waitFor({
            state: 'visible',
            timeout: 15000,
        }).then(async () => {
            const error = await page.locator('.text-red-700').first().innerText();

            throw new Error(`Admin login failed: ${error}`);
        }),
    ]);

    await expect(
        page.getByText('Generate Report', {
            exact: true,
        }).first()
    ).toBeVisible();
}

async function getAccessToken(page: Page): Promise<string> {
    const token = await page.evaluate(() => {
        const AUTH_STORAGE_KEY = 'zero-hunger-um-auth-token';

        // Check both storage locations because Remember Me
        // determines where Supabase stores the session.
        const session =
            localStorage.getItem(AUTH_STORAGE_KEY) ||
            sessionStorage.getItem(AUTH_STORAGE_KEY);

        if (!session) {
            return null;
        }

        const parsedSession = JSON.parse(session);
        return parsedSession.access_token || null;
    });

    if (!token) {
        throw new Error(
            'Supabase authentication token not found in localStorage or sessionStorage.'
        );
    }

    return token;
}

async function getReportHistory(
    page: Page,
    token: string
) {
    return await page.request.get(
        `${API_BASE_URL}/reports/history`,
        {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        }
    );
}

async function getHistoricalReport(
    page: Page,
    token: string,
    reportId: string
) {
    return await page.request.get(
        `${API_BASE_URL}/reports/history/${reportId}`,
        {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        }
    );
}

// --------------------------------------------------
// IT-06-002: REPORT HISTORY MANAGEMENT INTEGRATION
// --------------------------------------------------

test.describe(
    'IT-06-002 - Verify Report History Management Integration',
    () => {

        test(
            'should retrieve, display, view and download historical reports correctly',
            async ({ page }) => {

                // --------------------------------------------------
                // 1. Login as admin
                // --------------------------------------------------

                await loginAsAdmin(page);

                // --------------------------------------------------
                // 2. Navigate to Reporting page
                // --------------------------------------------------

                await page.goto(REPORTS_PAGE_PATH);

                await page.waitForLoadState('domcontentloaded');

                console.log('Reports page URL:', page.url());

                console.log(
                    'Reports page content:',
                    (await page.locator('body').innerText()).slice(0, 4000)
                );

                console.log(
                    'Available headings:',
                    await page.getByRole('heading').allTextContents()
                );

                console.log(
                    'Recent Reports text count:',
                    await page.getByText('Recent Reports', {
                        exact: true,
                    }).count()
                );

                // Retrieve authenticated admin access token.
                const token = await getAccessToken(page);

                // --------------------------------------------------
                // 3. Verify GET /reports/history
                // --------------------------------------------------

                const historyResponse = await getReportHistory(
                    page,
                    token
                );

                expect(historyResponse.status()).toBe(200);

                const historyResult = await historyResponse.json();

                expect(historyResult.success).toBe(true);
                expect(Array.isArray(historyResult.data)).toBe(true);

                const historyRecords = historyResult.data;

                // --------------------------------------------------
                // 4. Verify 30-day retention and 50-record limit
                // --------------------------------------------------

                expect(historyRecords.length).toBeLessThanOrEqual(50);

                const cutoffDate =
                    Date.now() - 30 * 24 * 60 * 60 * 1000;

                for (const report of historyRecords) {
                    expect(
                        new Date(report.generated_at).getTime()
                    ).toBeGreaterThanOrEqual(cutoffDate);
                }

                // --------------------------------------------------
                // 5. Verify newest reports appear first
                // --------------------------------------------------

                for (
                    let i = 0;
                    i < historyRecords.length - 1;
                    i++
                ) {
                    expect(
                        new Date(
                            historyRecords[i].generated_at
                        ).getTime()
                    ).toBeGreaterThanOrEqual(
                        new Date(
                            historyRecords[i + 1].generated_at
                        ).getTime()
                    );
                }

                // --------------------------------------------------
                // 6. Verify PDF and CSV records exist in API response
                // --------------------------------------------------

                const pdfRecord = historyRecords.find(
                    (report: any) =>
                        report.id === REPORTS.pdf.id
                );

                const csvRecord = historyRecords.find(
                    (report: any) =>
                        report.id === REPORTS.csv.id
                );

                expect(pdfRecord).toBeDefined();
                expect(csvRecord).toBeDefined();

                expect(pdfRecord).toMatchObject({
                    report_type: 'summary',
                    start_date: '2026-10-01',
                    end_date: '2026-11-30',
                    format: 'pdf',
                    generated_by:
                        '5e98683e-ff42-4cb7-af95-8e249267fda1',
                });

                expect(csvRecord).toMatchObject({
                    report_type: 'summary',
                    start_date: '2026-10-01',
                    end_date: '2026-11-30',
                    format: 'csv',
                    generated_by:
                        '5e98683e-ff42-4cb7-af95-8e249267fda1',
                });

                // --------------------------------------------------
                // 7. Verify Recent Reports UI
                // --------------------------------------------------

                await expect(
                    page.getByText('Summary Report').first()
                ).toBeVisible();

                // Locate both reports using their report type
                // and date range.
                const summaryRows = page
                    .locator('div.px-6.py-4')
                    .filter({
                        hasText: 'Summary Report',
                    })
                    .filter({
                        hasText: '2026-10-01 to 2026-11-30',
                    });

                await expect(summaryRows).toHaveCount(2);

                const pdfReportRow = summaryRows.filter({
                    hasText: 'PDF',
                });

                const csvReportRow = summaryRows.filter({
                    hasText: 'CSV',
                });

                await expect(pdfReportRow).toBeVisible();
                await expect(csvReportRow).toBeVisible();

                // --------------------------------------------------
                // 8. Verify PDF historical report detail API
                // --------------------------------------------------

                const pdfDetailResponse =
                    await getHistoricalReport(
                        page,
                        token,
                        REPORTS.pdf.id
                    );

                expect(pdfDetailResponse.status()).toBe(200);

                const pdfDetailResult =
                    await pdfDetailResponse.json();

                expect(pdfDetailResult.success).toBe(true);

                expect(pdfDetailResult.data).toMatchObject({
                    id: REPORTS.pdf.id,
                    report_type: 'summary',
                    start_date: '2026-10-01',
                    end_date: '2026-11-30',
                    format: 'pdf',
                    report_data: EXPECTED_REPORT_DATA,
                });

                // --------------------------------------------------
                // 9. View PDF historical report
                // --------------------------------------------------

                await pdfReportRow.getByRole('button', {
                    name: 'View',
                }).click();

                await expect(
                    page.getByRole('heading', {
                        name: 'Report Preview',
                    })
                ).toBeVisible();

                await expect(
                    page.getByText('2026-10-01 to 2026-11-30', { exact: true })
                ).toHaveCount(3);

                await expect(
                    page.getByText('Total Food Listings')
                ).toBeVisible();

                await expect(
                    page.getByText('Completed Listings')
                ).toBeVisible();

                await expect(
                    page.getByText(
                        'Cancelled / Expired Listings'
                    )
                ).toBeVisible();

                await expect(
                    page.getByText('Pax Distributed')
                ).toBeVisible();

                await expect(
                    page.getByText('Pax Remaining')
                ).toBeVisible();

                await expect(
                    page.getByText('Total Food Saved')
                ).toBeVisible();

                // Verify stored report values in the preview.
                await expect(
                    page.getByText('15', {
                        exact: true,
                    }).first()
                ).toBeVisible();

                await expect(
                    page.getByText('13', {
                        exact: true,
                    })
                ).toBeVisible();

                await expect(
                    page.getByText('301', {
                        exact: true,
                    })
                ).toBeVisible();

                await expect(
                    page.getByText('1.2', {
                        exact: true,
                    })
                ).toBeVisible();

                // --------------------------------------------------
                // 10. Download PDF historical report
                // --------------------------------------------------

                const pdfDownloadPromise =
                    page.waitForEvent('download');

                await pdfReportRow.getByRole('button', {
                    name: 'Download',
                }).click();

                const pdfDownload =
                    await pdfDownloadPromise;

                expect(
                    pdfDownload.suggestedFilename()
                ).toBe(REPORTS.pdf.filename);

                // --------------------------------------------------
                // 11. Verify CSV historical report detail API
                // --------------------------------------------------

                const csvDetailResponse =
                    await getHistoricalReport(
                        page,
                        token,
                        REPORTS.csv.id
                    );

                expect(csvDetailResponse.status()).toBe(200);

                const csvDetailResult =
                    await csvDetailResponse.json();

                expect(csvDetailResult.success).toBe(true);

                expect(csvDetailResult.data).toMatchObject({
                    id: REPORTS.csv.id,
                    report_type: 'summary',
                    start_date: '2026-10-01',
                    end_date: '2026-11-30',
                    format: 'csv',
                    report_data: EXPECTED_REPORT_DATA,
                });

                // --------------------------------------------------
                // 12. Download CSV historical report
                // --------------------------------------------------

                const csvDownloadPromise =
                    page.waitForEvent('download');

                await csvReportRow.getByRole('button', {
                    name: 'Download',
                }).click();

                const csvDownload =
                    await csvDownloadPromise;

                expect(
                    csvDownload.suggestedFilename()
                ).toBe(REPORTS.csv.filename);

                // --------------------------------------------------
                // 13. Refresh Reporting page
                // --------------------------------------------------

                await page.reload();

                await expect(
                    page.getByRole('heading', {
                        name: 'Recent Reports',
                    })
                ).toBeVisible();

                // --------------------------------------------------
                // 14. Verify report history persists after refresh
                // --------------------------------------------------

                const refreshedPdfRow = page
                    .locator('div.px-6.py-4')
                    .filter({
                        hasText: 'Summary Report',
                    })
                    .filter({
                        hasText: '2026-10-01 to 2026-11-30',
                    })
                    .filter({
                        hasText: 'PDF',
                    });

                const refreshedCsvRow = page
                    .locator('div.px-6.py-4')
                    .filter({
                        hasText: 'Summary Report',
                    })
                    .filter({
                        hasText: '2026-10-01 to 2026-11-30',
                    })
                    .filter({
                        hasText: 'CSV',
                    });

                await expect(refreshedPdfRow).toBeVisible();
                await expect(refreshedCsvRow).toBeVisible();
            }
        );
    }
);
