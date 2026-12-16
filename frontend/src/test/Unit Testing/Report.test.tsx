
import {
    describe,
    it,
    expect,
    vi,
    beforeEach,
    afterEach,
} from 'vitest';

import {
    render,
    screen,
    waitFor,
    within,
    fireEvent,
    cleanup,
} from '@testing-library/react';

import userEvent from '@testing-library/user-event';
import { Reports } from '../../pages/Reports';

import {
    downloadCSV,
    downloadPDF,
    getCSVFileSize,
    getPDFFileSize,
} from '../../utils/reportDownload';

// Mock Supabase authentication
const { mockGetSession } = vi.hoisted(() => ({
    mockGetSession: vi.fn(),
}));

vi.mock('../../lib/supabaseClient', () => ({
    supabase: {
        auth: {
            getSession: mockGetSession,
        },
    },
}));

// Mock historical report preview component
vi.mock('../../components/HistoryReportPreview', () => ({
    default: ({ reportType, reportData }: any) => (
        <div data-testid="history-report-content">
            <span>{reportType}</span>
            <span>{JSON.stringify(reportData)}</span>
        </div>
    ),
}));

// Mock report download utilities
vi.mock('../../utils/reportDownload', () => ({
    downloadCSV: vi.fn(),
    downloadPDF: vi.fn(),
    getCSVFileSize: vi.fn(() => 25 * 1024),
    getPDFFileSize: vi.fn(() => 25 * 1024),
}));

const mockFetch = vi.fn();

const mockReportData = {
    data_coverage: 120,
    totalPaxDistributed: 100,
    totalPaxRemaining: 20,
    totalFoodSaved: 40,
    averagePickUpDuration: 30,
    dietary_preferences: [],
};

const mockPreviewResponse = {
    ok: true,
    json: async () => ({
        success: true,
        data: mockReportData,
    }),
};

// --------------------------------------------------
// REPORT HISTORY TEST DATA
// --------------------------------------------------

type MockHistoricalReport = {
    id: string;
    report_type: string;
    start_date: string;
    end_date: string;
    format: 'pdf' | 'csv';
    generated_by: string;
    generated_at: string;
    report_data: {
        data_coverage: number;
        totalPaxDistributed: number;
        totalPaxRemaining: number;
        totalFoodSaved: number;
        averagePickUpDuration: number;
        dietary_preferences: string[];
    };
};

const mockHistoricalReport: MockHistoricalReport = {
    id: 'report-001',
    report_type: 'food-listings',
    start_date: '2026-04-01',
    end_date: '2026-04-30',
    format: 'pdf' as const,
    generated_by: 'admin-001',
    generated_at: new Date().toISOString(),

    report_data: {
        data_coverage: 120,
        totalPaxDistributed: 100,
        totalPaxRemaining: 20,
        totalFoodSaved: 40,
        averagePickUpDuration: 30,
        dietary_preferences: [],
    },
};

function createMockHistoryReports(count: number) {
    return Array.from({ length: count }, (_, index) => ({
        ...mockHistoricalReport,
        id: `report-${String(index + 1).padStart(3, '0')}`,
        generated_at: new Date(
            Date.now() - index * 60 * 1000
        ).toISOString(),
    }));
}

function mockHistoryResponse(
    reports: any[],
    selectedReport = mockHistoricalReport
) {
    mockFetch.mockImplementation((url: string) => {
        const requestedUrl = String(url);

        if (requestedUrl.includes('/reports/history/')) {
            return Promise.resolve({
                ok: true,
                json: async () => ({
                    success: true,
                    data: selectedReport,
                }),
            });
        }

        if (requestedUrl.includes('/reports/history')) {
            return Promise.resolve({
                ok: true,
                json: async () => ({
                    success: true,
                    data: reports,
                }),
            });
        }

        return Promise.resolve({
            ...mockPreviewResponse,
        });
    });
}

function renderReportsPage() {
    return render(<Reports />);
}

function setDateRange(startDate: string, endDate: string) {
    const dateInputs = document.querySelectorAll<HTMLInputElement>(
        'input[type="date"]'
    );

    fireEvent.change(dateInputs[0], {
        target: { value: startDate },
    });

    fireEvent.change(dateInputs[1], {
        target: { value: endDate },
    });
}

function getSummaryCard(title: string) {
    const heading = screen.getByRole('heading', { name: title });
    const card = heading.closest('div[class*="bg-gradient-to-br"]');

    if (!card) {
        throw new Error(`${title} summary card was not found.`);
    }

    return within(card as HTMLElement);
}

beforeEach(() => {
    vi.clearAllMocks();

    mockFetch.mockReset();

    mockGetSession.mockResolvedValue({
        data: {
            session: {
                access_token: 'test-admin-token',
            },
        },
        error: null,
    });

    mockFetch.mockResolvedValue(mockPreviewResponse);

    vi.stubGlobal('fetch', mockFetch);
    vi.stubGlobal('alert', vi.fn());

    vi.mocked(getPDFFileSize).mockReturnValue(25 * 1024);
    vi.mocked(getCSVFileSize).mockReturnValue(25 * 1024);

    Object.defineProperty(
        HTMLElement.prototype,
        'scrollIntoView',
        {
            configurable: true,
            value: vi.fn(),
        }
    );
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

// UT-06-001: Display Report Type Selection Cards
describe('UT-06-001: Display Report Type Selection Cards', () => {
    it('should display five report types with their descriptions and highlight the selected card', async () => {
        const user = userEvent.setup();

        mockHistoryResponse([mockHistoricalReport]);

        renderReportsPage();

        const reportTypes = [
            'Overall Summary Report',
            'Food Listings Report',
            'User Activity Report',
            'Location Activity Report',
            'Food Waste Reduction Report',
        ];

        for (const reportType of reportTypes) {
            expect(
                screen.getByText(reportType)
            ).toBeInTheDocument();
        }

        expect(
            screen.getByText('Comprehensive overview of all activities')
        ).toBeInTheDocument();

        expect(
            screen.getByText('Detailed food sharing records')
        ).toBeInTheDocument();

        expect(
            screen.getByText('User participation and engagement metrics')
        ).toBeInTheDocument();

        expect(
            screen.getByText('Distribution location statistics')
        ).toBeInTheDocument();

        expect(
            screen.getByText('Environmental impact analysis')
        ).toBeInTheDocument();

        const summaryRadio = screen.getByRole('radio', {
            name: /Overall Summary Report/,
        });

        const foodListingRadio = screen.getByRole('radio', {
            name: /Food Listings Report/,
        });

        // Default selected report type
        expect(summaryRadio).toBeChecked();

        expect(
            summaryRadio.closest('label')
        ).toHaveClass('border-[#2E7D32]', 'bg-[#E8F5E9]');

        // Select another report type
        await user.click(foodListingRadio);

        expect(foodListingRadio).toBeChecked();

        expect(
            foodListingRadio.closest('label')
        ).toHaveClass('border-[#2E7D32]', 'bg-[#E8F5E9]');

        expect(summaryRadio).not.toBeChecked();
    });
});

// UT-06-002: Start Date and End Date Selection
describe('UT-06-002: Start Date and End Date Selection', () => {
    it('should allow independent date selection and clear estimated report size for an invalid date range', async () => {

        mockHistoryResponse([mockHistoricalReport]);

        renderReportsPage();

        const dateInputs = document.querySelectorAll<HTMLInputElement>(
            'input[type="date"]'
        );

        const startDateInput = dateInputs[0];
        const endDateInput = dateInputs[1];

        // Select a valid date range
        fireEvent.change(startDateInput, {
            target: { value: '2026-04-01' },
        });

        fireEvent.change(endDateInput, {
            target: { value: '2026-04-30' },
        });

        expect(startDateInput).toHaveValue('2026-04-01');
        expect(endDateInput).toHaveValue('2026-04-30');

        // Wait for report preview and estimated size
        await waitFor(() => {
            expect(
                getSummaryCard('Report Size').getByText('25.00 KB')
            ).toBeInTheDocument();
        });

        // Change start date to a date later than end date
        fireEvent.change(startDateInput, {
            target: { value: '2026-05-01' },
        });

        expect(startDateInput).toHaveValue('2026-05-01');
        expect(endDateInput).toHaveValue('2026-04-30');

        // Estimated report size should be cleared
        await waitFor(() => {
            expect(
                getSummaryCard('Report Size').getByText('--')
            ).toBeInTheDocument();
        });
    });
});

// UT-06-003: Display Report Configuration Summary Statistics
describe('UT-06-003: Display Report Configuration Summary Statistics', () => {
    it('should display Data Coverage, Active Filters and Report Size based on the selected configuration', async () => {
        mockHistoryResponse([mockHistoricalReport]);

        renderReportsPage();

        setDateRange('2026-04-01', '2026-04-30');

        // Select PDF format
        const pdfRadio = screen.getByRole('radio', {
            name: /PDF Document/,
        });

        expect(pdfRadio).toBeChecked();

        // Wait for report preview
        await waitFor(() => {
            expect(
                getSummaryCard('Data Coverage').getByText('120')
            ).toBeInTheDocument();

            expect(
                getSummaryCard('Active Filters').getByText('30 Days')
            ).toBeInTheDocument();

            expect(
                getSummaryCard('Report Size').getByText('25.00 KB')
            ).toBeInTheDocument();
        });

        expect(mockFetch).toHaveBeenCalledWith(
            expect.stringContaining('/reports?'),
            expect.objectContaining({
                signal: expect.any(AbortSignal),
            })
        );
    });
});

// UT-06-004: Export Report in PDF or CSV Format

describe('UT-06-004: Export Report in PDF or CSV Format', () => {
    it('should generate and download reports in PDF and CSV formats', async () => {
        const user = userEvent.setup();

        mockHistoryResponse([mockHistoricalReport]);

        renderReportsPage();

        setDateRange('2026-04-01', '2026-04-30');

        const generateButton = screen.getByRole('button', {
            name: /Generate & Download Report/,
        });

        // Generate PDF report
        await user.click(generateButton);

        await waitFor(() => {
            expect(downloadPDF).toHaveBeenCalledWith(
                mockReportData,
                'summary-report-2026-04-01-2026-04-30.pdf',
                '2026-04-01',
                '2026-04-30',
                'summary'
            );
        });

        expect(mockFetch).toHaveBeenCalledWith(
            expect.stringContaining('format=pdf'),
            expect.anything()
        );

        await waitFor(() => {
            expect(generateButton).toBeEnabled();
        });

        // Select CSV format
        const csvRadio = screen.getByRole('radio', {
            name: /CSV Spreadsheet/,
        });

        await user.click(csvRadio);

        expect(csvRadio).toBeChecked();

        // Generate CSV report
        await user.click(generateButton);

        await waitFor(() => {
            expect(downloadCSV).toHaveBeenCalledWith(
                mockReportData,
                'summary-report-2026-04-01-2026-04-30.csv',
                'summary',
                '2026-04-01',
                '2026-04-30'
            );
        });

        expect(mockFetch).toHaveBeenCalledWith(
            expect.stringContaining('format=csv'),
            expect.anything()
        );

        await waitFor(() => {
            expect(generateButton).toBeEnabled();
        });
    });
});

// UT-06-005: Disable Generation Trigger During Report Generation

describe('UT-06-005: Disable Generation Trigger During Report Generation', () => {
    it('should disable the generation button and display the generating indicator while the API request is pending', async () => {
        const user = userEvent.setup();

        let resolveGeneration:
            ((value: any) => void) | undefined;

        mockFetch.mockImplementation((url: string, options?: RequestInit) => {
            const requestedUrl = String(url);

            // Report history request
            if (requestedUrl.includes('/reports/history')) {
                return Promise.resolve({
                    ok: true,
                    json: async () => ({
                        success: true,
                        data: [mockHistoricalReport],
                    }),
                });
            }

            // Preview request
            if (options?.signal) {
                return Promise.resolve(mockPreviewResponse);
            }

            // Generation request: deliberately delayed
            return new Promise((resolve) => {
                resolveGeneration = resolve;
            });
        });

        renderReportsPage();

        const generateButton = screen.getByRole('button', {
            name: /Generate & Download Report/,
        });

        expect(generateButton).toBeEnabled();

        await user.click(generateButton);

        // Button should be disabled during generation
        await waitFor(() => {
            expect(generateButton).toBeDisabled();
        });

        expect(
            screen.getByText('Generating Report...')
        ).toBeInTheDocument();

        // Complete the delayed API request
        expect(resolveGeneration).toBeDefined();

        resolveGeneration!({
            ok: true,
            json: async () => ({
                success: true,
                data: mockReportData,
            }),
        });

        // Button should become enabled after generation finishes
        await waitFor(() => {
            expect(generateButton).toBeEnabled();
        });

        expect(
            screen.queryByText('Generating Report...')
        ).not.toBeInTheDocument();
    });
});

// ==================================================
// UT-06-006: FR-56 Display Recent Reports
// Within the Retention Limit
// ==================================================

describe(
    'UT-06-006: FR-56 Display Recent Reports Within the Retention Limit',
    () => {

        it(
            'should display no more than 50 recent reports returned by the API',
            async () => {

                // --------------------------------------------------
                // 1. Prepare 50 recent report records
                // --------------------------------------------------

                const recentReports = createMockHistoryReports(50);

                mockHistoryResponse(recentReports);

                // --------------------------------------------------
                // 2. Render Reporting page
                // --------------------------------------------------

                renderReportsPage();

                // --------------------------------------------------
                // 3. Verify Recent Reports section
                // --------------------------------------------------

                expect(
                    screen.getByRole('heading', {
                        name: 'Recent Reports',
                    })
                ).toBeInTheDocument();

                expect(
                    screen.getByText(
                        'Reports generated within the last 30 days (maximum 50 records)'
                    )
                ).toBeInTheDocument();

                // --------------------------------------------------
                // 4. Wait for report history retrieval
                // --------------------------------------------------

                await waitFor(() => {
                    expect(
                        screen.getAllByRole('button', {
                            name: 'View',
                        })
                    ).toHaveLength(50);
                });

                // --------------------------------------------------
                // 5. Verify the maximum record limit
                // --------------------------------------------------

                const displayedReports = screen.getAllByRole(
                    'button',
                    { name: 'View' }
                );

                expect(displayedReports).toHaveLength(50);

                // --------------------------------------------------
                // 6. Verify report information is displayed
                // --------------------------------------------------

                expect(
                    screen.getAllByText('Food Listings Report')
                ).toHaveLength(51);

                // --------------------------------------------------
                // 7. Verify history API was requested
                // --------------------------------------------------

                expect(mockFetch).toHaveBeenCalledWith(
                    expect.stringContaining('/reports/history'),
                    expect.objectContaining({
                        headers: {
                            Authorization: 'Bearer test-admin-token',
                        },
                    })
                );

            }
        );


        it(
            'should display an empty message when no reports are returned within the retention period',
            async () => {

                // --------------------------------------------------
                // 1. Return an empty report history
                // --------------------------------------------------

                mockHistoryResponse([]);

                // --------------------------------------------------
                // 2. Render Reporting page
                // --------------------------------------------------

                renderReportsPage();

                // --------------------------------------------------
                // 3. Verify empty state
                // --------------------------------------------------

                expect(
                    await screen.findByText(
                        'No reports have been generated in the last 30 days.'
                    )
                ).toBeInTheDocument();

                // --------------------------------------------------
                // 4. Verify no report records are displayed
                // --------------------------------------------------

                expect(
                    screen.queryAllByRole('button', {
                        name: 'View',
                    })
                ).toHaveLength(0);

            }
        );

    }
);

// ==================================================
// UT-06-007: FR-57 View History Report
// ==================================================

describe(
    'UT-06-007: FR-57 View History Report',
    () => {

        it(
            'should retrieve and display the selected historical report and its contents',
            async () => {

                const user = userEvent.setup();

                // --------------------------------------------------
                // 1. Prepare historical report data
                // --------------------------------------------------

                const reports = [
                    mockHistoricalReport,
                ];

                mockHistoryResponse(
                    reports,
                    mockHistoricalReport
                );

                // --------------------------------------------------
                // 2. Render Reporting page
                // --------------------------------------------------

                renderReportsPage();

                // --------------------------------------------------
                // 3. Wait for report history to load
                // --------------------------------------------------

                const viewButton = await screen.findByRole(
                    'button',
                    { name: 'View' }
                );

                // --------------------------------------------------
                // 4. Select historical report
                // --------------------------------------------------

                await user.click(viewButton);

                // --------------------------------------------------
                // 5. Verify historical report retrieval
                // --------------------------------------------------

                await waitFor(() => {
                    expect(mockFetch).toHaveBeenCalledWith(
                        expect.stringContaining(
                            '/reports/history/report-001'
                        ),
                        expect.objectContaining({
                            headers: {
                                Authorization: 'Bearer test-admin-token',
                            },
                        })
                    );
                });

                // --------------------------------------------------
                // 6. Verify report preview is displayed
                // --------------------------------------------------

                expect(
                    await screen.findByRole('heading', {
                        name: 'Report Preview',
                    })
                ).toBeInTheDocument();

                // --------------------------------------------------
                // 7. Verify historical report information
                // --------------------------------------------------

                expect(
                    screen.getAllByText('food-listings', {
                        exact: true,
                    }).length
                ).toBeGreaterThan(0);

                expect(
                    screen.getAllByText(
                        '2026-04-01 to 2026-04-30'
                    ).length
                ).toBeGreaterThan(0);

                expect(
                    screen.getAllByText('PDF', {
                        selector: 'p',
                    }).length
                ).toBeGreaterThan(0);

                // --------------------------------------------------
                // 8. Verify historical report contents
                // --------------------------------------------------

                const reportContent = screen.getByTestId(
                    'history-report-content'
                );

                expect(reportContent).toHaveTextContent(
                    'food-listings'
                );

                expect(reportContent).toHaveTextContent(
                    '"data_coverage":120'
                );

                expect(reportContent).toHaveTextContent(
                    '"totalPaxDistributed":100'
                );

                expect(reportContent).toHaveTextContent(
                    '"totalFoodSaved":40'
                );

                // --------------------------------------------------
                // 9. Verify preview can be closed
                // --------------------------------------------------

                await user.click(
                    screen.getByRole('button', {
                        name: 'Close',
                    })
                );

                expect(
                    screen.queryByRole('heading', {
                        name: 'Report Preview',
                    })
                ).not.toBeInTheDocument();

            }
        );

    }
);

// ==================================================
// UT-06-008: FR-58 Download History Report
// ==================================================

describe(
    'UT-06-008: FR-58 Download History Report',
    () => {

        it(
            'should retrieve and download a historical report in its original PDF format',
            async () => {

                const user = userEvent.setup();

                // --------------------------------------------------
                // 1. Prepare historical PDF report
                // --------------------------------------------------

                const pdfReport = {
                    ...mockHistoricalReport,
                    format: 'pdf' as const,
                };

                mockHistoryResponse(
                    [pdfReport],
                    pdfReport
                );

                // --------------------------------------------------
                // 2. Render Reporting page
                // --------------------------------------------------

                renderReportsPage();

                // --------------------------------------------------
                // 3. Wait for report history to load
                // --------------------------------------------------

                const downloadButton = await screen.findByRole(
                    'button',
                    { name: 'Download' }
                );

                // --------------------------------------------------
                // 4. Click Download
                // --------------------------------------------------

                await user.click(downloadButton);

                // --------------------------------------------------
                // 5. Verify historical report retrieval
                // --------------------------------------------------

                await waitFor(() => {
                    expect(mockFetch).toHaveBeenCalledWith(
                        expect.stringContaining(
                            '/reports/history/report-001'
                        ),
                        expect.objectContaining({
                            headers: {
                                Authorization: 'Bearer test-admin-token',
                            },
                        })
                    );
                });

                // --------------------------------------------------
                // 6. Verify PDF download
                // --------------------------------------------------

                await waitFor(() => {
                    expect(downloadPDF).toHaveBeenCalledWith(
                        pdfReport.report_data,
                        'food-listings-report-2026-04-01-2026-04-30.pdf',
                        '2026-04-01',
                        '2026-04-30',
                        'food-listings'
                    );
                });

                // --------------------------------------------------
                // 7. Verify CSV download was not triggered
                // --------------------------------------------------

                expect(downloadCSV).not.toHaveBeenCalled();

            }
        );


        it(
            'should retrieve and download a historical report in its original CSV format',
            async () => {

                const user = userEvent.setup();

                // --------------------------------------------------
                // 1. Prepare historical CSV report
                // --------------------------------------------------

                const csvReport = {
                    ...mockHistoricalReport,
                    format: 'csv' as const,
                };

                mockHistoryResponse(
                    [csvReport],
                    csvReport
                );

                // --------------------------------------------------
                // 2. Render Reporting page
                // --------------------------------------------------

                renderReportsPage();

                // --------------------------------------------------
                // 3. Wait for report history to load
                // --------------------------------------------------

                const downloadButton = await screen.findByRole(
                    'button',
                    { name: 'Download' }
                );

                // --------------------------------------------------
                // 4. Click Download
                // --------------------------------------------------

                await user.click(downloadButton);

                // --------------------------------------------------
                // 5. Verify historical report retrieval
                // --------------------------------------------------

                await waitFor(() => {
                    expect(mockFetch).toHaveBeenCalledWith(
                        expect.stringContaining(
                            '/reports/history/report-001'
                        ),
                        expect.objectContaining({
                            headers: {
                                Authorization: 'Bearer test-admin-token',
                            },
                        })
                    );
                });

                // --------------------------------------------------
                // 6. Verify CSV download
                // --------------------------------------------------

                await waitFor(() => {
                    expect(downloadCSV).toHaveBeenCalledWith(
                        csvReport.report_data,
                        'food-listings-report-2026-04-01-2026-04-30.csv',
                        'food-listings',
                        '2026-04-01',
                        '2026-04-30'
                    );
                });

                // --------------------------------------------------
                // 7. Verify PDF download was not triggered
                // --------------------------------------------------

                expect(downloadPDF).not.toHaveBeenCalled();

            }
        );

    }
);