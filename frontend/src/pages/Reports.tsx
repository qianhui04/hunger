import { useState, useEffect, useRef } from 'react';
import { FileText, Download, Calendar, Filter, TrendingUp } from 'lucide-react';
import { createCSVBlob, createPDFBlob, downloadCSV, downloadPDF, getCSVFileSize, getPDFFileSize } from '../utils/reportDownload';
import { supabase } from '../lib/supabaseClient';
import HistoryReportPreview from '../components/HistoryReportPreview';
import Pagination from '../components/Pagination';

interface ReportParams {
  type: string;
  startDate: string;
  endDate: string;
  format: string;
}

interface FoodListingReportData {
  data_coverage: number;
  totalPaxDistributed: number;
  totalPaxRemaining: number;
  totalFoodSaved: number;
  // totalDistributionDurationHours: number;
  averagePickUpDuration: number;
  dietary_preferences: {
    name: string;
    value: number;
  }[];
}

interface ReportHistory {
  id: string;
  report_type: string;
  start_date: string;
  end_date: string;
  format: 'pdf' | 'csv';
  generated_by: string | null;
  generated_by_name?: string | null;
  generated_by_email?: string | null;
  generated_at: string;
}

interface HistoricalReport extends ReportHistory {
  report_data: Record<string, any>;
}

async function getAdminAccessToken(): Promise<string> {
  const {
    data: { session },
    error
  } = await supabase.auth.getSession();

  if (error || !session?.access_token) {
    throw new Error('Your session has expired. Please sign in again.');
  }

  return session.access_token;
}

export function Reports() {
  const today = new Date();
  const firstDayOfMonth = new Date(
    today.getFullYear(),
    today.getMonth(),
    1
  );

  const [reportParams, setReportParams] = useState<ReportParams>({
    type: 'summary',
    startDate: `${firstDayOfMonth.getFullYear()}-${String(firstDayOfMonth.getMonth() + 1).padStart(2, '0')}-01`,
    endDate: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`,
    format: 'pdf',
  });

  const [generating, setGenerating] = useState(false);
  const [summaryReport, setSummaryReport] = useState<any>(null);
  const [foodListingReport, setFoodListingReport] = useState<FoodListingReportData | null>(null);
  const [userActivityReport, setUserActivityReport] = useState<any>(null);
  const [locationActivityReport, setLocationActivityReport] = useState<any>(null);
  const [wasteReductionReport, setWasteReductionReport] = useState<any>(null);
  const [estimatedFileSize, setEstimatedFileSize] = useState<number | null>(null);
  const [recentReports, setRecentReports] = useState<ReportHistory[]>([]);
  const [selectedHistoryReport, setSelectedHistoryReport] =
    useState<HistoricalReport | null>(null);
  const historyPreviewRef = useRef<HTMLDivElement>(null);
  const previewStatsRef = useRef<HTMLDivElement>(null);

  const [loadingHistory, setLoadingHistory] = useState(false);
  const [loadingReportId, setLoadingReportId] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const HISTORY_PAGE_SIZE = 10;

  const paginatedRecentReports = recentReports.slice(
    (historyPage - 1) * HISTORY_PAGE_SIZE,
    historyPage * HISTORY_PAGE_SIZE
  );

  const dateRangeError = !reportParams.startDate || !reportParams.endDate
    ? 'Please select both a start date and an end date.'
    : reportParams.startDate > reportParams.endDate
      ? 'Start date cannot be later than end date.'
      : null;

  const reportTypes = [
    { value: 'summary', label: 'Overall Summary Report', description: 'Comprehensive overview of all activities' },
    { value: 'food-listings', label: 'Food Listings Report', description: 'Detailed food sharing records' },
    { value: 'user-activity', label: 'User Activity Report', description: 'User participation and engagement metrics' },
    { value: 'location-activity', label: 'Location Activity Report', description: 'Distribution location statistics' },
    { value: 'waste-reduction', label: 'Food Waste Reduction Report', description: 'Environmental impact analysis' },
  ];

  const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

  const loadRecentReports = async (showLoading = false) => {
    if (showLoading) {
      setLoadingHistory(true);
    }

    try {
      const token = await getAdminAccessToken();

      const response = await fetch(
        `${API_BASE_URL}/api/reports/history`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      if (!response.ok) {
        throw new Error('Failed to load report history. Please refresh the page and try again.');
      }

      const result = await response.json();

      setRecentReports(result.data || []);
      setHistoryPage(1);

    } catch (error) {
      console.error('Error loading report history:', error);
    } finally {
      if (showLoading) {
        setLoadingHistory(false);
      }
    }
  };

  useEffect(() => {
    loadRecentReports(true);
  }, []);

  const handleReportConfigChange = (updates: Partial<ReportParams>) => {
    setReportParams((current) => ({
      ...current,
      ...updates,
    }));

    window.setTimeout(() => {
      previewStatsRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'end',
      });
    }, 100);
  };

  const handleViewHistory = async (id: string) => {
    setLoadingReportId(id);

    try {
      const token = await getAdminAccessToken();

      const response = await fetch(
        `${API_BASE_URL}/api/reports/history/${id}`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      if (!response.ok) {
        throw new Error('Failed to retrieve historical report. Please try again.');
      }

      const result = await response.json();

      setSelectedHistoryReport(result.data);

      setTimeout(() => {
        historyPreviewRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start'
        });
      }, 100);

    } catch (error) {
      console.error('Error viewing historical report:', error);
      alert('Failed to display this report. Please try again.');
    } finally {
      setLoadingReportId(null);
    }
  };

  const downloadBlob = (blob: Blob, fileName: string) => {
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadHistory = async (report: HistoricalReport) => {
    const filename =
      `${report.report_type}-report-${report.start_date}-${report.end_date}`;
    const extension = report.format === 'csv' ? 'csv' : 'pdf';

    try {
      // New reports use the original file saved in the private Storage bucket.
      const { data: storedReport, error: lookupError } = await supabase
        .from('generated_reports')
        .select('storage_url')
        .eq('id', report.id)
        .maybeSingle();

      if (lookupError) throw lookupError;

      if (storedReport?.storage_url) {
        const { data: originalFile, error: downloadError } = await supabase
          .storage
          .from('generated-reports')
          .download(storedReport.storage_url);

        if (downloadError || !originalFile) {
          throw downloadError || new Error('The stored report file could not be found.');
        }

        downloadBlob(originalFile, `${filename}.${extension}`);
        return;
      }

      // Older history entries predate Storage archiving; retain their existing fallback.
      if (report.format === 'csv') {
        downloadCSV(
          report.report_data,
          `${filename}.csv`,
          report.report_type,
          report.start_date,
          report.end_date
        );
      } else {
        downloadPDF(
          report.report_data,
          `${filename}.pdf`,
          report.start_date,
          report.end_date,
          report.report_type
        );
      }
    } catch (error) {
      console.error('Error downloading stored report:', error);
      alert('Failed to download the saved report file. Please try again.');
    }
  };

  const handleGenerateReport = async () => {
    if (dateRangeError) return;

    setGenerating(true);

    try {
      const params = new URLSearchParams({
        type: reportParams.type,
        ...(reportParams.startDate && { startDate: reportParams.startDate }),
        ...(reportParams.endDate && { endDate: reportParams.endDate }),
        ...(reportParams.format && { format: reportParams.format }),
      });

      const token = await getAdminAccessToken();

      const response = await fetch(
        `${API_BASE_URL}/api/reports?${params.toString()}`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      if (!response.ok) {
        throw new Error('Failed to generate the report. Please check the selected date range and try again.');
      }

      const data = await response.json();

      const reportData = data.data;

      if (reportParams.type === 'summary') {
        setSummaryReport(reportData);
      } else if (reportParams.type === 'food-listings') {
        setFoodListingReport(reportData);
      } else if (reportParams.type === 'user-activity') {
        setUserActivityReport(reportData);
      } else if (reportParams.type === 'location-activity') {
        setLocationActivityReport(reportData);
      } else if (reportParams.type === 'waste-reduction') {
        setWasteReductionReport(reportData);
      }

      // Create the final PDF/CSV once so the uploaded and downloaded files are identical.
      const fileBlob = reportParams.format === 'csv'
        ? createCSVBlob(
            reportData,
            reportParams.type,
            reportParams.startDate,
            reportParams.endDate
          )
        : createPDFBlob(
            reportData,
            reportParams.startDate,
            reportParams.endDate,
            reportParams.type
          );

      const fileName = `${reportParams.type}-report-${reportParams.startDate}-${reportParams.endDate}.${reportParams.format}`;

      // Save the report snapshot first; its UUID is reused for the file metadata row.
      const saveResponse = await fetch(
        `${API_BASE_URL}/api/reports/history`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            reportType: reportParams.type,
            startDate: reportParams.startDate,
            endDate: reportParams.endDate,
            format: reportParams.format,
            reportData
          })
        }
      );

      if (!saveResponse.ok) {
        throw new Error('The report was generated successfully, but could not be saved to report history.');
      }

      const savedHistory = await saveResponse.json();
      const historyId = savedHistory?.data?.id;

      let originalFileArchived = false;

      try {
        const {
          data: { session },
          error: sessionError
        } = await supabase.auth.getSession();

        if (sessionError || !session?.user?.id || !historyId) {
          throw new Error('Unable to identify the signed-in admin or saved report.');
        }

        const storagePath = `${session.user.id}/${historyId}.${reportParams.format}`;
        const contentType = reportParams.format === 'csv'
          ? 'text/csv'
          : 'application/pdf';

        const { error: uploadError } = await supabase.storage
          .from('generated-reports')
          .upload(storagePath, fileBlob, {
            contentType,
            upsert: false
          });

        if (uploadError) throw uploadError;

        const { error: metadataError } = await supabase
          .from('generated_reports')
          .insert({
            id: historyId,
            admin_uid: session.user.id,
            report_type: reportParams.type,
            start_date: reportParams.startDate,
            end_date: reportParams.endDate,
            data_coverage_description: `Generated ${reportParams.type} report covering ${reportParams.startDate} to ${reportParams.endDate}.`,
            report_size_bytes: fileBlob.size,
            file_format: reportParams.format,
            storage_url: storagePath
          });

        if (metadataError) throw metadataError;
        originalFileArchived = true;
      } catch (archiveError) {
        console.error('Report file archival failed:', archiveError);
      }

      // Download the exact same Blob that was uploaded (or attempted to be uploaded).
      downloadBlob(fileBlob, fileName);

      // Refresh Recent Reports.
      await loadRecentReports();

      alert(
        originalFileArchived
          ? 'Report generated and saved successfully!'
          : 'Report generated and downloaded, but the original file could not be archived. Recent Reports may use the saved report data instead.'
      );
    } catch (error) {
      console.error('Error generating report:', error);

      if (
        error instanceof Error &&
        error.message === 'The report was generated successfully, but could not be saved to report history.'
      ) {
        alert(error.message);
      } else {
        alert('Failed to generate the report. Please check the selected date range and try again.');
      }
    } finally {
      setGenerating(false);
    }
  };

  let reportData;
  if (reportParams.type === 'summary') {
    reportData = summaryReport
  } else if (reportParams.type === 'food-listings') {
    reportData = foodListingReport
  } else if (reportParams.type === 'user-activity') {
    reportData = userActivityReport
  } else if (reportParams.type === 'location-activity') {
    reportData = locationActivityReport
  } else if (reportParams.type === 'waste-reduction') {
    reportData = wasteReductionReport
  }

  useEffect(() => {
    const { type, startDate, endDate, format } = reportParams;

    if (!type || !startDate || !endDate || !format || startDate > endDate) {
      setEstimatedFileSize(null);
      return;
    }

    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      try {
        setEstimatedFileSize(null);

        const params = new URLSearchParams({
          type,
          startDate,
          endDate,
          format,
        });

        const token = await getAdminAccessToken();

        const response = await fetch(
          `${API_BASE_URL}/api/reports?${params.toString()}`,
          {
            signal: controller.signal,
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        );

        if (!response.ok) {
          throw new Error('Failed to retrieve the report. Please try again.');
        }

        const result = await response.json();
        const reportData = result.data;

        if (!result.success || !reportData) {
          throw new Error('Failed to display report preview. Please try generating it again.');
        }

        if (reportParams.type === 'summary') {
          setSummaryReport(reportData);
        } else if (reportParams.type === 'food-listings') {
          setFoodListingReport(reportData);
        } else if (reportParams.type === 'user-activity') {
          setUserActivityReport(reportData);
        } else if (reportParams.type === 'location-activity') {
          setLocationActivityReport(reportData);
        } else if (reportParams.type === 'waste-reduction') {
          setWasteReductionReport(reportData);
        }

        let size: number;

        if (format === 'csv') {
          size = getCSVFileSize(reportData);
        } else if (format === 'pdf') {
          size = getPDFFileSize(
            reportData,
            startDate,
            endDate
          );
        } else {
          setEstimatedFileSize(null);
          return;
        }

        setEstimatedFileSize(size);
      } catch (error) {
        if (
          error instanceof Error &&
          error.name === 'AbortError'
        ) {
          return;
        }

        console.error('Error previewing report:', error);
        setEstimatedFileSize(null);
      }
    }, 400);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    reportParams.type,
    reportParams.startDate,
    reportParams.endDate,
    reportParams.format,
  ]);

  useEffect(() => {
    console.log('selectedHistoryReport state:', selectedHistoryReport);
  }, [selectedHistoryReport]);

  const reportingDays =
    reportParams.startDate && reportParams.endDate
      ? Math.floor(
        (
          new Date(`${reportParams.endDate}T00:00:00`).getTime() -
          new Date(`${reportParams.startDate}T00:00:00`).getTime()
        ) / (1000 * 60 * 60 * 24)
      ) + 1
      : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold text-[#212121]">Generate Reports</h1>
        <p className="text-[#9E9E9E] mt-1">Create custom reports based on your data analytics needs</p>
      </div>

      {/* Report Generator */}
      <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-lg bg-[#E8F5E9] flex items-center justify-center">
            <FileText size={24} className="text-[#2E7D32]" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-[#212121]">Report Configuration</h2>
            <p className="text-sm text-[#9E9E9E]">Configure your report parameters below</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Report Type */}
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-[#212121] mb-2">
              Report Type
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {reportTypes.map((type) => (
                <label
                  key={type.value}
                  className={`flex items-start gap-3 p-4 border-2 rounded-lg cursor-pointer transition-all ${reportParams.type === type.value
                    ? 'border-[#2E7D32] bg-[#E8F5E9]'
                    : 'border-gray-200 hover:border-[#2E7D32]/50'
                    }`}
                >
                  <input
                    type="radio"
                    name="reportType"
                    value={type.value}
                    checked={reportParams.type === type.value}
                    onChange={(e) => handleReportConfigChange({ type: e.target.value })}
                    className="mt-1 accent-[#2E7D32]"
                  />
                  <div>
                    <p className="text-sm font-medium text-[#212121]">{type.label}</p>
                    <p className="text-xs text-[#9E9E9E] mt-1">{type.description}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Date Range */}
          <div>
            <label className="block text-sm font-medium text-[#212121] mb-2">
              Start Date
            </label>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9E9E9E]" size={20} />
              <input
                type="date"
                value={reportParams.startDate}
                onChange={(e) => handleReportConfigChange({ startDate: e.target.value })}
                className="w-full pl-10 pr-4 py-3 border border-gray-200 rounded-lg bg-[#F5FAF5] focus:outline-none focus:ring-2 focus:ring-[#2E7D32] focus:border-transparent"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-[#212121] mb-2">
              End Date
            </label>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9E9E9E]" size={20} />
              <input
                type="date"
                value={reportParams.endDate}
                onChange={(e) => handleReportConfigChange({ endDate: e.target.value })}
                className="w-full pl-10 pr-4 py-3 border border-gray-200 rounded-lg bg-[#F5FAF5] focus:outline-none focus:ring-2 focus:ring-[#2E7D32] focus:border-transparent"
              />
            </div>
          </div>

          {dateRangeError && (
            <div className="md:col-span-2 -mt-3 text-sm text-red-600" role="alert">
              {dateRangeError}
            </div>
          )}

          {/* Export Format */}
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-[#212121] mb-2">
              Export Format
            </label>
            <div className="flex gap-3">
              <label className="flex items-center gap-2 px-6 py-3 border-2 rounded-lg cursor-pointer transition-all flex-1 justify-center">
                <input
                  type="radio"
                  name="format"
                  value="pdf"
                  checked={reportParams.format === 'pdf'}
                  onChange={(e) => handleReportConfigChange({ format: e.target.value })}
                  className="accent-[#2E7D32]"
                />
                <span className={`text-sm font-medium ${reportParams.format === 'pdf' ? 'text-[#2E7D32]' : 'text-[#9E9E9E]'
                  }`}>
                  PDF Document
                </span>
              </label>
              <label className="flex items-center gap-2 px-6 py-3 border-2 rounded-lg cursor-pointer transition-all flex-1 justify-center">
                <input
                  type="radio"
                  name="format"
                  value="csv"
                  checked={reportParams.format === 'csv'}
                  onChange={(e) => handleReportConfigChange({ format: e.target.value })}
                  className="accent-[#2E7D32]"
                />
                <span className={`text-sm font-medium ${reportParams.format === 'csv' ? 'text-[#2E7D32]' : 'text-[#9E9E9E]'
                  }`}>
                  CSV Spreadsheet
                </span>
              </label>
            </div>
          </div>
        </div>

        {/* Generate Button */}
        <div className="mt-6 pt-6 border-t border-gray-200">
          <button
            onClick={handleGenerateReport}
            disabled={generating || !!dateRangeError}
            className="w-full md:w-auto px-8 py-3 bg-[#2E7D32] text-white rounded-lg hover:bg-[#1B5E20] transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {generating ? (
              <>
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Generating Report...
              </>
            ) : (
              <>
                <Download size={20} />
                Generate & Download Report
              </>
            )}
          </button>
        </div>
      </div>

      {/* Report Preview Stats */}
      <div
        ref={previewStatsRef}
        className="grid grid-cols-1 md:grid-cols-3 gap-4 scroll-mt-6"
      >
        <div className="bg-gradient-to-br from-[#E8F5E9] to-[#F1F8E9] rounded-xl p-6 border border-[#2E7D32]/20">
          <div className="flex items-center gap-3 mb-2">
            <TrendingUp size={20} className="text-[#2E7D32]" />
            <h3 className="text-sm font-medium text-[#1B5E20]">Data Coverage</h3>
          </div>
          <p className="text-2xl font-semibold text-[#1B5E20]">{reportData?.data_coverage ?? '--'}</p>
          <p className="text-xs text-[#558B2F] mt-1">For selected period</p>
        </div>

        <div className="bg-gradient-to-br from-[#E8F5E9] to-[#F1F8E9] rounded-xl p-6 border border-[#2E7D32]/20">
          <div className="flex items-center gap-3 mb-2">
            <Filter size={20} className="text-[#2E7D32]" />
            <h3 className="text-sm font-medium text-[#1B5E20]">Active Filters</h3>
          </div>
          <p className="text-2xl font-semibold text-[#1B5E20]">{reportingDays || 0} Days</p>
          <p className="text-xs text-[#558B2F] mt-1">Date range selected</p>
        </div>

        <div className="bg-gradient-to-br from-[#E8F5E9] to-[#F1F8E9] rounded-xl p-6 border border-[#2E7D32]/20">
          <div className="flex items-center gap-3 mb-2">
            <FileText size={20} className="text-[#2E7D32]" />
            <h3 className="text-sm font-medium text-[#1B5E20]">Report Size</h3>
          </div>
          <p className="text-2xl font-semibold text-[#1B5E20]">
            {estimatedFileSize !== null
              ? estimatedFileSize < 1024
                ? `${estimatedFileSize} B`
                : `${(estimatedFileSize / 1024).toFixed(2)} KB`
              : '--'}</p>
          <p className="text-xs text-[#558B2F] mt-1">{reportParams.format?.toUpperCase() ?? 'Select format'}</p>
        </div>
      </div>

      {/* Recent Reports */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100">
        <div className="px-6 py-4 border-b border-gray-200">
          <h2 className="text-lg font-semibold text-[#212121]">
            Recent Reports
          </h2>
          <p className="text-sm text-[#9E9E9E] mt-1">
            Reports generated within the last 30 days (maximum 50 records)
          </p>
        </div>

        {loadingHistory ? (
          <div className="p-8 text-center text-sm text-gray-500">
            Loading report history...
          </div>
        ) : recentReports.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-500">
            No reports have been generated in the last 30 days.
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {paginatedRecentReports.map((report) => (<div
              key={report.id}
              className="px-6 py-4 hover:bg-[#F9FBF9] transition-colors"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-4 flex-1">
                  <div className="w-10 h-10 rounded-lg bg-[#E8F5E9] flex items-center justify-center">
                    <FileText size={20} className="text-[#2E7D32]" />
                  </div>

                  <div className="flex-1">
                    <p className="text-sm font-medium text-[#212121]">
                      {report.report_type
                        .split('-')
                        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
                        .join(' ')} Report
                    </p>

                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <span className="text-xs text-[#9E9E9E]">
                        {new Date(report.generated_at).toLocaleString('en-MY')}
                      </span>

                      <span className="text-xs text-[#9E9E9E]">•</span>

                      <span className="text-xs text-[#9E9E9E]">
                        {report.start_date} to {report.end_date}
                      </span>

                      <span className="text-xs px-2 py-1 rounded bg-[#F1F8E9] text-[#2E7D32]">
                        {report.format.toUpperCase()}
                      </span>
                      <span className="text-xs text-gray-500">Generated by {report.generated_by_name || report.generated_by_email || 'Unknown admin'}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleViewHistory(report.id)}
                    disabled={loadingReportId === report.id}
                    className="px-4 py-2 text-sm text-[#2E7D32] hover:bg-[#E8F5E9] rounded-lg transition-colors disabled:opacity-50"
                  >
                    {loadingReportId === report.id ? 'Loading...' : 'View'}
                  </button>


                  <button
                    onClick={async () => {
                      setLoadingReportId(report.id);

                      try {
                        const token = await getAdminAccessToken();

                        const response = await fetch(
                          `${API_BASE_URL}/api/reports/history/${report.id}`,
                          {
                            headers: {
                              Authorization: `Bearer ${token}`
                            }
                          }
                        );

                        if (!response.ok) {
                          throw new Error('Failed to retrieve historical report.');
                        }

                        const result = await response.json();

                        // Download the saved report using its original format.
                        handleDownloadHistory(result.data);

                      } catch (error) {
                        console.error(error);
                        alert('Failed to download this report. Please try again.');
                      } finally {
                        setLoadingReportId(null);
                      }
                    }}
                    disabled={loadingReportId === report.id}
                    className="px-4 py-2 text-sm bg-[#2E7D32] text-white hover:bg-[#1B5E20] rounded-lg transition-colors flex items-center gap-2 disabled:opacity-50"
                  >
                    <Download size={16} />
                    {loadingReportId === report.id ? 'Downloading...' : 'Download'}
                  </button>
                </div>
              </div>
            </div>
            ))}
          </div>
        )}
        {!loadingHistory && recentReports.length > HISTORY_PAGE_SIZE && (
          <div className="px-6 py-4 border-t border-gray-100">
            <Pagination
              currentPage={historyPage}
              totalItems={recentReports.length}
              pageSize={HISTORY_PAGE_SIZE}
              onPageChange={setHistoryPage}
              itemLabel="reports"
            />
          </div>
        )}
      </div>


      {/* Historical Report Preview */}
      {selectedHistoryReport && (
        <div
          ref={historyPreviewRef}
          className="bg-white rounded-xl shadow-md border-2 border-[#2E7D32]/30"
        >
          <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-[#212121]">
                Report Preview
              </h2>
              <p className="text-sm text-[#9E9E9E] mt-1">
                Generated on{' '}
                {new Date(selectedHistoryReport.generated_at).toLocaleString('en-MY')}
              </p>
            </div>

            <button
              onClick={() => setSelectedHistoryReport(null)}
              className="text-sm text-gray-500 hover:text-gray-800"
            >
              Close
            </button>
          </div>

          <div className="p-6 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <p className="text-xs text-gray-500">Report Type</p>
                <p className="font-medium text-gray-800">
                  {selectedHistoryReport.report_type}
                </p>
              </div>

              <div>
                <p className="text-xs text-gray-500">Reporting Period</p>
                <p className="font-medium text-gray-800">
                  {selectedHistoryReport.start_date} to{' '}
                  {selectedHistoryReport.end_date}
                </p>
              </div>

              <div>
                <p className="text-xs text-gray-500">Format</p>
                <p className="font-medium text-gray-800">
                  {selectedHistoryReport.format.toUpperCase()}
                </p>
              </div>
            </div>

            <div className="rounded-lg bg-gray-50 p-3">
              <p className="text-xs text-gray-500">Generated By</p>
              <p className="text-sm font-medium text-gray-800">{selectedHistoryReport.generated_by_name || "Unknown admin"}</p>
              {selectedHistoryReport.generated_by_email && <p className="text-xs text-gray-500">{selectedHistoryReport.generated_by_email}</p>}
            </div>

            <div className="border border-gray-200 rounded-lg p-5 space-y-5">
              <h3 className="font-semibold text-[#212121]">
                Report Details
              </h3>

              <HistoryReportPreview
                reportType={selectedHistoryReport.report_type}
                reportData={selectedHistoryReport.report_data}
              />
            </div>

            <button
              onClick={() => handleDownloadHistory(selectedHistoryReport)}
              className="px-6 py-3 bg-[#2E7D32] text-white rounded-lg hover:bg-[#1B5E20] flex items-center gap-2"
            >
              <Download size={18} />
              Download Historical Report
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
