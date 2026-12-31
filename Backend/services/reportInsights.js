function buildReportInsights(type, data) {
    const rows = [];
    const add = (finding, recommendation, expected_impact, follow_up_indicators) => rows.push({ finding, recommendation, expected_impact, follow_up_indicators });
    if (type === 'summary' || type === 'food-listings') {
        if (data.totalFoodOffered > 0) add(
            data.totalPaxDistributed + ' of ' + data.totalFoodOffered + ' offered portions were collected (' + data.fulfilmentRate + '%).',
            'Review food allocation and pickup arrangements against historical fulfilment rates and comparable distribution periods.',
            'Aligning supply with observed collection behaviour may reduce uncollected portions and improve resource utilisation.', 'Offered portions; collected portions; fulfilment rate');
        const groups = type === 'summary' ? data.weeklyDistribution : data.distributionTiming;
        if (groups?.length > 1) {
            const top = [...groups].sort((a,b) => b.collected-a.collected)[0];
            if (top.collected > 0) add((top.week_start || top.period) + ' recorded ' + top.collected + ' collected portions, the highest observed count.', 'Compare supply volumes, collection rates and scheduling across comparable periods before replicating the arrangement.', 'Identifying repeatable distribution patterns may help allocate food and scheduling resources more effectively.', 'Collected portions by period; offered portions by period; fulfilment rate');
        }
    } else if (type === 'user-activity') {
        if (data.totalActiveUsers > 0) add(data.activeProviders + ' providers and ' + data.activeReceivers + ' receivers participated; ' + data.totalActiveUsers + ' distinct users in total.', 'Review participation across comparable periods and consider voluntary welfare outreach without inferring individual financial circumstances.', 'Understanding participation patterns may help identify gaps in engagement and guide more accessible campus support.', 'Active providers; active receivers; total active users');
        if (data.totalUsersSuccessfullyClaimed > 0) add(data.totalUsersSuccessfullyClaimed + ' distinct users completed food collection.', 'Monitor beneficiary reach over comparable reporting periods and investigate barriers through voluntary feedback.', 'Tracking distinct beneficiaries may reveal changes in service reach and help evaluate whether distribution arrangements improve access.', 'Users successfully claimed; successful claims; cancelled claims');
    } else if (type === 'location-activity') {
        const groups = (data.mostPickUpLocation || []).filter(x => x.pax_offered > 0);
        if (groups.length) {
            const low = [...groups].sort((a,b) => a.fulfilment_rate-b.fulfilment_rate)[0];
            add(low.pickup_location + ' recorded ' + low.pax_distributed + ' of ' + low.pax_offered + ' portions collected (' + low.fulfilment_rate + '%).', 'Evaluate pickup accessibility, distribution schedules and food allocation using historical collection patterns and campus user feedback. Consider sample size before changing locations.', 'Aligning food allocation and distribution schedules with observed collection patterns may increase successful collections, reduce uncollected surplus and improve resource utilisation.', 'Location fulfilment rate; offered portions; collected portions');
        }
    } else if (type === 'waste-reduction' && data.totalPaxSuccessfullyServed > 0) {
        add(data.totalPaxSuccessfullyServed + ' portions were collected during the period, equivalent to an estimated ' + data.estimatedFoodSavedKg + ' kg.', 'Monitor food recovery trends and collect actual surplus and discarded food weights to validate environmental outcomes.', 'Comparing recorded collections with measured waste may distinguish food redistribution from actual waste reduction and strengthen sustainability evaluation.', 'Estimated food saved (kg); collected portions; collection rate');
    }
    if (!rows.length) add('Insufficient activity data to establish a reliable finding.', 'Collect more operational records across comparable periods before drawing conclusions.', 'A broader evidence base may reduce the influence of isolated events and improve the reliability of future assessments.', 'Data coverage; reporting period; recorded activity');
    return { keyFindingsAndRecommendations: rows,
        conclusion: rows.map(row => row.finding).join(' ') + ' Use these observations as a basis for planning and evaluate proposed actions in subsequent comparable reporting periods.',
        dataLimitations: 'Malaysia time (UTC+8). Listing-based rates use listings created in the period and their recorded collection outcomes at generation time. Collection-date metrics use actual check-in dates. One completed checked-in claim represents one portion; estimated food weight uses 0.4 kg per portion. Participation and collection do not establish food insecurity, unmet demand or measured waste reduction. Recommendations are proposed actions, not demonstrated impacts.' };
}
module.exports = buildReportInsights;
