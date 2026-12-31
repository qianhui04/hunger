import Pagination from './Pagination';
import { useRecordPage } from '../lib/useRecordPage';

interface HistoryReportPreviewProps {
    reportType: string;
    reportData: Record<string, any>;
}

const formatNumber = (value: any) => {
    if (value === null || value === undefined) return '--';

    return typeof value === 'number'
        ? value.toLocaleString('en-MY')
        : String(value);
};

const MetricCard = ({
    label,
    value,
}: {
    label: string;
    value: any;
}) => (
    <div className="bg-[#F5FAF5] rounded-xl p-5 border border-[#E0EDE0]">
        <p className="text-sm text-gray-500 mb-2">{label}</p>
        <p className="text-2xl font-semibold text-[#2E7D32]">
            {formatNumber(value)}
        </p>
    </div>
);

const Section = ({
    title,
    children,
}: {
    title: string;
    children: React.ReactNode;
}) => (
    <div className="space-y-3">
        <h3 className="font-semibold text-[#212121]">{title}</h3>
        {children}
    </div>
);

const EmptyState = ({ message }: { message: string }) => (
    <p className="text-sm text-gray-500 py-4 text-center bg-gray-50 rounded-lg">
        {message}
    </p>
);

const AnalyticsTable = ({ title, rows }: { title: string; rows: Record<string, unknown>[] }) => {
    const page = useRecordPage(rows);
    const fields = Object.keys(rows[0] || {});
    return <Section title={title}>
        <div className="border border-gray-200 rounded-lg overflow-x-auto">
            <table className="w-full text-sm">
                <thead className="bg-[#F5FAF5]"><tr>{fields.map(field => <th key={field} className="text-left px-4 py-3 font-medium">{field.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/\\b\\w/g, c => c.toUpperCase())}</th>)}</tr></thead>
                <tbody>{page.items.map((row, index) => <tr key={index} className="border-t border-gray-100">{fields.map(field => <td key={field} className="px-4 py-3">{formatNumber(row[field])}</td>)}</tr>)}</tbody>
            </table>
        </div>
        <Pagination currentPage={page.page} totalItems={page.total} pageSize={10} onPageChange={page.setPage} itemLabel="records" />
    </Section>;
};

const HistoryReportPreview = ({
    reportType,
    reportData,
}: HistoryReportPreviewProps) => {
    if (!reportData) {
        return <EmptyState message="No saved report data available." />;
    }

    const renderSummary = () => (
        <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <MetricCard label="Data Coverage" value={reportData.data_coverage} />
                <MetricCard label="Total Food Listings" value={reportData.totalFoodListings} />
                <MetricCard label="Completed Listings" value={reportData.completedListings} />
                <MetricCard label="Cancelled / Expired Listings" value={reportData.cancelledOrExpiredListings} />
                <MetricCard label="Pax Distributed" value={reportData.totalPaxDistributed} />
                <MetricCard label="Pax Remaining" value={reportData.totalPaxRemaining} />
                <MetricCard label="Total Food Saved" value={reportData.totalFoodSaved} />
            </div>
        </>
    );

    const renderFoodListings = () => (
        <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <MetricCard label="Data Coverage" value={reportData.data_coverage} />
                <MetricCard label="Total Food Saved" value={reportData.totalFoodSaved} />
                <MetricCard label="Pax Distributed" value={reportData.totalPaxDistributed} />
                <MetricCard label="Pax Remaining" value={reportData.totalPaxRemaining} />
                <MetricCard label="Average Pickup Duration" value={reportData.averagePickUpDuration} />
            </div>

            <Section title="Dietary & Food Tags">
                {reportData.dietary_preferences?.length > 0 ? (
                    <div className="border border-gray-200 rounded-lg overflow-hidden">
                        <table className="w-full text-sm">
                            <thead className="bg-[#F5FAF5]">
                                <tr>
                                    <th className="text-left px-4 py-3 font-medium">Preference</th>
                                    <th className="text-right px-4 py-3 font-medium border-l border-gray-200">Count</th>
                                </tr>
                            </thead>
                            <tbody>
                                {reportData.dietary_preferences.map((item: any, index: number) => (
                                    <tr key={index} className="border-t border-gray-100">
                                        <td className="px-4 py-3">{item.name}</td>
                                        <td className="px-4 py-3 text-right border-l border-gray-200">{formatNumber(item.value)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <EmptyState message="No dietary preference data available." />
                )}
            </Section>
        </>
    );

    const renderUserActivity = () => (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <MetricCard label="Data Coverage" value={reportData.data_coverage} />
            <MetricCard label="Registered Users" value={reportData.totalRegisteredUsers} />
            <MetricCard label="Active Users" value={reportData.totalActiveUsers} />
            <MetricCard label="Providers" value={reportData.totalProviders} />
            {reportData.totalReceivers != null && <MetricCard label="Receivers" value={reportData.totalReceivers} />}
            {reportData.activeProviders != null && <MetricCard label="Active Providers" value={reportData.activeProviders} />}
            {reportData.activeReceivers != null && <MetricCard label="Active Receivers" value={reportData.activeReceivers} />}
            <MetricCard label="Successful Claims" value={reportData.totalSuccessfulClaims} />
            <MetricCard label="Users Successfully Claimed" value={reportData.totalUsersSuccessfullyClaimed} />
            <MetricCard label="Cancelled Claims" value={reportData.totalCancelledClaims} />
        </div>
    );

    const renderLocationActivity = () => (
        <>
            <MetricCard label="Data Coverage" value={reportData.data_coverage} />

            {reportData.mostPickUpLocation?.length > 0 ? <AnalyticsTable title="Pickup Location Performance" rows={reportData.mostPickUpLocation} /> : <EmptyState message="No pickup location data available." />}

        </>
    );

    const renderWasteReduction = () => {
        const comparison = reportData.foodOfferedVsCollected;

        return (
            <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <MetricCard label="Data Coverage" value={reportData.data_coverage} />
                    <MetricCard label="Pax Successfully Served" value={reportData.totalPaxSuccessfullyServed} />
                    <MetricCard label="Estimated Food Saved (kg)" value={reportData.estimatedFoodSavedKg} />
                    <MetricCard label="Food Collection Rate" value={`${formatNumber(reportData.foodCollectionRate)}%`} />
                    <MetricCard label="Unclaimed Portions" value={reportData.unclaimedPortions} />
                    <MetricCard label="Estimated Waste Reduction Impact (kg)" value={reportData.estimatedWasteReductionImpactKg} />
                </div>

                <Section title="Food Offered vs Collected">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <MetricCard label="Food Offered" value={comparison?.offered} />
                        <MetricCard label="Food Collected" value={comparison?.collected} />
                    </div>
                </Section>

                <Section title="Food Saved Trend">
                    {reportData.foodSavedTrend?.length > 0 ? (
                        <div className="border border-gray-200 rounded-lg overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-[#F5FAF5]">
                                    <tr>
                                        {Object.keys(reportData.foodSavedTrend[0]).map((key) => (
                                            <th key={key} className="text-left px-4 py-3 font-medium border-l border-gray-200">
                                                {key.replace(/_/g, ' ').replace(/\b\w/g, (char: string) => char.toUpperCase())}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {reportData.foodSavedTrend.map((item: any, index: number) => (
                                        <tr key={index} className="border-t border-gray-100">
                                            {Object.values(item).map((value: any, cellIndex: number) => (
                                                <td key={cellIndex} className="px-4 py-3 text-left border-l border-gray-200">
                                                    {formatNumber(value)}
                                                </td>
                                            ))}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <EmptyState message="No food saved trend data available for this period." />
                    )}
                </Section>
            </>
        );
    };

    return (
        <div className="space-y-6">
            {reportType === 'summary' && renderSummary()}
            {reportType === 'food-listings' && renderFoodListings()}
            {reportType === 'user-activity' && renderUserActivity()}
            {reportType === 'location-activity' && renderLocationActivity()}
            {reportType === 'waste-reduction' && renderWasteReduction()}

            {(reportType === 'summary' || reportType === 'food-listings') && reportData.totalFoodOffered != null && <div className="grid grid-cols-1 sm:grid-cols-2 gap-4"><MetricCard label="Food Offered" value={reportData.totalFoodOffered} /><MetricCard label="Fulfilment Rate" value={reportData.fulfilmentRate == null ? 'N/A' : reportData.fulfilmentRate + '%'} /></div>}
            {reportType === 'summary' && reportData.weeklyDistribution?.length > 0 && <AnalyticsTable title="Weekly Distribution" rows={reportData.weeklyDistribution} />}
            {reportType === 'food-listings' && reportData.distributionTiming?.length > 0 && <AnalyticsTable title="Distribution Timing" rows={reportData.distributionTiming} />}
            {reportType === 'food-listings' && reportData.foodTypePerformance?.length > 0 && <AnalyticsTable title="Food Type Performance" rows={reportData.foodTypePerformance} />}
            {reportType === 'user-activity' && reportData.providerRanking?.length > 0 && <AnalyticsTable title="Food Provider Ranking" rows={reportData.providerRanking} />}
            {reportType === 'user-activity' && reportData.receiverRanking?.length > 0 && <AnalyticsTable title="Food Receiver Ranking" rows={reportData.receiverRanking} />}
            {Array.isArray(reportData.keyFindingsAndRecommendations) && <Section title="Key Findings & Recommendations">
                <div className="space-y-3">{reportData.keyFindingsAndRecommendations.map((item: any, index: number) => <div key={index} className="rounded-lg border border-gray-200 p-4 space-y-2 text-sm"><p className="bg-[#1F4E3A] text-white rounded px-3 py-2 font-semibold">{index+1}. {item.title || "Finding"}</p><p>{item.finding}</p><p><strong>Strategic Recommendation:</strong> {item.recommendation}</p><p><strong>Expected Impact:</strong> {item.expected_impact}</p>{item.follow_up_indicators && <p><strong>Suggested Follow-up Indicators:</strong> {item.follow_up_indicators}</p>}</div>)}</div>
                <p className="mt-4 text-sm font-medium">Overall Conclusion: {reportData.conclusion}</p>
                <p className="mt-2 text-xs text-gray-500">{reportData.dataLimitations}</p>
            </Section>}
            {![
                'summary',
                'food-listings',
                'user-activity',
                'location-activity',
                'waste-reduction',
            ].includes(reportType) && (
                    <EmptyState message="Unsupported report type." />
                )}
        </div>
    );
};

export default HistoryReportPreview;
