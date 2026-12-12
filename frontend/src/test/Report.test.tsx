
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
import { Reports } from '../pages/Reports';

import {
    downloadCSV,
    downloadPDF,
    getCSVFileSize,
    getPDFFileSize,
} from '../utils/reportDownload';

// Mock report download utilities
vi.mock('../utils/reportDownload', () => ({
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

    mockFetch.mockResolvedValue(mockPreviewResponse);

    vi.stubGlobal('fetch', mockFetch);
    vi.stubGlobal('alert', vi.fn());

    vi.mocked(getPDFFileSize).mockReturnValue(25 * 1024);
    vi.mocked(getCSVFileSize).mockReturnValue(25 * 1024);
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

// UT-06-001: Display Report Type Selection Cards
describe('UT-06-001: Display Report Type Selection Cards', () => {
    it('should display five report types with their descriptions and highlight the selected card', async () => {
        const user = userEvent.setup();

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
            expect.stringContaining('format=pdf')
        );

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
            expect.stringContaining('format=csv')
        );
    });
});

// UT-06-005: Disable Generation Trigger During Report Generation
describe('UT-06-005: Disable Generation Trigger During Report Generation', () => {
    it('should disable the generation button and display the generating indicator while the API request is pending', async () => {
        const user = userEvent.setup();

        let resolveGeneration: ((value: any) => void) | undefined;

        mockFetch.mockImplementation((_url: string, options?: RequestInit) => {
            // Preview requests have an AbortSignal
            if (options?.signal) {
                return Promise.resolve(mockPreviewResponse);
            }

            // Generation request is deliberately delayed
            return new Promise((resolve) => {
                resolveGeneration = resolve;
            });
        });

        renderReportsPage();

        const generateButton = screen.getByRole('button', {
            name: /Generate & Download Report/,
        });

        await user.click(generateButton);

        // Button should be disabled during generation
        expect(generateButton).toBeDisabled();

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
