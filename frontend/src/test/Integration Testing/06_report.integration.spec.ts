import { test, expect, Page, Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const START_DATE = '2026-10-01';
const END_DATE = '2026-11-30';

const REPORT_TYPE = 'summary';

function isReportRequest(
    response: Response,
    format: 'pdf' | 'csv'
): boolean {
    const request = response.request();

    if (request.method() !== 'GET') {
        return false;
    }

    const url = new URL(response.url());

    return (
        url.pathname.endsWith('/reports') &&
        url.searchParams.get('type') === REPORT_TYPE &&
        url.searchParams.get('startDate') === START_DATE &&
        url.searchParams.get('endDate') === END_DATE &&
        url.searchParams.get('format') === format
    );
}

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

async function openReportingPage(page: Page) {
    await page.getByText('Generate Report', {
        exact: true
    }).first().click();

    await expect(
        page.getByRole('heading', {
            name: 'Generate Reports'
        })
    ).toBeVisible();
}

async function verifyReportAPIResponse(
    response: Response
) {
    expect(response.status()).toBe(200);

    const result = await response.json();

    expect(result.success).toBe(true);
    expect(result.reportType).toBe(REPORT_TYPE);
    expect(result.data).toBeTruthy();

    // Overall Summary Report should contain these fields.
    expect(typeof result.data.data_coverage).toBe('number');
    expect(typeof result.data.totalFoodListings).toBe('number');
    expect(typeof result.data.completedListings).toBe('number');
    expect(typeof result.data.totalPaxDistributed).toBe('number');
    expect(typeof result.data.totalPaxRemaining).toBe('number');
    expect(typeof result.data.totalFoodSaved).toBe('number');

    return result;
}

async function configureReport(
    page: Page,
    format: 'pdf' | 'csv'
): Promise<Response> {
    // Listen for report preview API response
    const previewResponsePromise = page.waitForResponse(
        response => isReportRequest(response, format)
    );

    // Select report type
    await page.getByRole('radio', {
        name: /Overall Summary Report/,
    }).check();

    // Select date range
    const dateInputs = page.locator('input[type="date"]');

    await expect(dateInputs).toHaveCount(2);

    await dateInputs.nth(0).fill(START_DATE);
    await dateInputs.nth(1).fill(END_DATE);

    // Select export format
    if (format === 'pdf') {
        await page.getByRole('radio', {
            name: /PDF Document/,
        }).check();
    } else {
        await page.getByRole('radio', {
            name: /CSV Spreadsheet/,
        }).check();
    }

    return await previewResponsePromise;
}

async function generateAndDownloadReport(
    page: Page,
    format: 'pdf' | 'csv',
    testInfo: any
) {
    const generatedResponsePromise = page.waitForResponse(
        response => isReportRequest(response, format)
    );

    const historySavePromise = page.waitForResponse(response =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.endsWith('/reports/history')
    );

    const downloadPromise = page.waitForEvent('download');

    await page.getByRole('button', {
        name: /Generate & Download Report/i
    }).click();

    // Verify the actual report-generation API response.
    const generatedResponse = await generatedResponsePromise;
    const generatedResult = await verifyReportAPIResponse(
        generatedResponse
    );

    // Verify that the report snapshot is saved.
    const historyResponse = await historySavePromise;

    expect(historyResponse.status()).toBe(201);

    const historyRequestBody =
        historyResponse.request().postDataJSON();

    expect(historyRequestBody.reportType).toBe(REPORT_TYPE);
    expect(historyRequestBody.startDate).toBe(START_DATE);
    expect(historyRequestBody.endDate).toBe(END_DATE);
    expect(historyRequestBody.format).toBe(format);

    expect(historyRequestBody.reportData).toEqual(
        generatedResult.data
    );

    // Verify the downloaded file.
    const download = await downloadPromise;

    const expectedExtension = format === 'pdf' ? '.pdf' : '.csv';

    const expectedFilename =
        `${REPORT_TYPE}-report-${START_DATE}-${END_DATE}${expectedExtension}`;

    expect(download.suggestedFilename()).toBe(expectedFilename);

    const filePath = testInfo.outputPath(expectedFilename);

    await download.saveAs(filePath);

    const fileBuffer = await readFile(filePath);

    expect(fileBuffer.length).toBeGreaterThan(0);

    if (format === 'pdf') {
        // Verify PDF file signature.
        expect(
            fileBuffer.subarray(0, 5).toString()
        ).toBe('%PDF-');

        const pdfContent = fileBuffer.toString('latin1');

        expect(pdfContent).toContain('Overall Summary Report');
        expect(pdfContent).toContain(
            `${START_DATE} to ${END_DATE}`
        );
    }

    if (format === 'csv') {
        const csvContent = fileBuffer
            .toString('utf8')
            .replace(/^\uFEFF/, '');

        expect(csvContent).toContain(
            '"Overall Summary Report"'
        );

        expect(csvContent).toContain(
            `${START_DATE} to ${END_DATE}`
        );

        expect(csvContent).toContain('"Data Coverage"');
        expect(csvContent).toContain('"Total Food Listings"');
    }

    return generatedResult.data;
}

test.describe(
    'Reporting Module - Integration Testing',
    () => {

        test(
            'IT-06-001 - Verify Report Data Retrieval and Export Integration',
            async ({ page }, testInfo) => {

                // 1. Login and navigate to Reporting page.
                await loginAsAdmin(page);
                await openReportingPage(page);

                // 2. Configure Overall Summary Report using PDF.
                const pdfPreviewResponse =
                    await configureReport(page, 'pdf');

                const pdfPreviewResult =
                    await verifyReportAPIResponse(pdfPreviewResponse);

                expect(pdfPreviewResult.reportType).toBe('summary');

                // 3. Generate and verify PDF download.
                const pdfData = await generateAndDownloadReport(
                    page,
                    'pdf',
                    testInfo
                );

                expect(pdfData).toBeTruthy();

                // 4. Change export format to CSV.
                const csvPreviewPromise = page.waitForResponse(
                    response => isReportRequest(response, 'csv')
                );

                await page.getByRole('radio', {
                    name: /CSV Spreadsheet/
                }).check();

                const csvPreviewResponse = await csvPreviewPromise;

                const csvPreviewResult =
                    await verifyReportAPIResponse(csvPreviewResponse);

                expect(csvPreviewResult.reportType).toBe('summary');

                // 5. Generate and verify CSV download.
                const csvData = await generateAndDownloadReport(
                    page,
                    'csv',
                    testInfo
                );

                expect(csvData).toBeTruthy();

                console.log(
                    'IT-06-001 completed: PDF and CSV reports generated and downloaded.'
                );
            }
        );
    }
);
