function buildReportInsights(type, data) {
    const rows = [];
    const add = (finding, recommendation, expected_impact) => rows.push({ finding, recommendation, expected_impact });
    if (type === 'summary' || type === 'food-listings') {
        if (data.totalFoodOffered > 0) add(
            data.totalPaxDistributed + ' of ' + data.totalFoodOffered + ' offered portions were collected (' + data.fulfilmentRate + '%).',
            'Review supply and collection arrangements using the recorded fulfilment rate.',
            'Better alignment of food supply with collection patterns.');
        const groups = type === 'summary' ? data.weeklyDistribution : data.distributionTiming;
        if (groups?.length > 1) {
            const top = [...groups].sort((a,b) => b.collected-a.collected)[0];
            if (top.collected > 0) add((top.week_start || top.period) + ' recorded ' + top.collected + ' collected portions, the highest observed count.', 'Review supply volumes and scheduling in this period before replicating the arrangement.', 'More informed distribution planning.');
        }
    } else if (type === 'user-activity') {
        if (data.totalActiveUsers > 0) add(data.activeProviders + ' providers and ' + data.activeReceivers + ' receivers participated; ' + data.totalActiveUsers + ' distinct users in total.', 'Review participation patterns and promote voluntary welfare support where appropriate.', 'Better understanding of campus participation.');
        if (data.totalUsersSuccessfullyClaimed > 0) add(data.totalUsersSuccessfullyClaimed + ' distinct users completed food collection.', 'Monitor beneficiary reach over comparable reporting periods.', 'Evidence for campus food accessibility planning.');
    } else if (type === 'location-activity') {
        const groups = (data.mostPickUpLocation || []).filter(x => x.pax_offered > 0);
        if (groups.length) {
            const low = [...groups].sort((a,b) => a.fulfilment_rate-b.fulfilment_rate)[0];
            add(low.pickup_location + ' recorded ' + low.pax_distributed + ' of ' + low.pax_offered + ' portions collected (' + low.fulfilment_rate + '%).', 'Review pickup accessibility, supply volume and timing; consider sample size before changing locations.', 'Improved evidence for location planning.');
        }
    } else if (type === 'waste-reduction' && data.totalPaxSuccessfullyServed > 0) {
        add(data.totalPaxSuccessfullyServed + ' portions were collected during the period, equivalent to an estimated ' + data.estimatedFoodSavedKg + ' kg.', 'Collect actual surplus and discarded food weights to validate environmental impact.', 'Stronger evidence for sustainability evaluation.');
    }
    if (!rows.length) add('Insufficient activity data to establish a reliable finding.', 'Collect more operational records before drawing conclusions.', 'More reliable future evaluation.');
    return { keyFindingsAndRecommendations: rows,
        conclusion: rows[0].finding,
        dataLimitations: 'Malaysia time (UTC+8). Listing-based rates use listings created in the period and their recorded collection outcomes at generation time. Collection-date metrics use actual check-in dates. One completed checked-in claim represents one portion; estimated food weight uses 0.4 kg per portion. Participation and collection do not establish food insecurity, unmet demand or measured waste reduction. Recommendations are proposed actions, not demonstrated impacts.' };
}
module.exports = buildReportInsights;
