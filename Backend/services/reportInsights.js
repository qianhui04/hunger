const MIN_PORTIONS = 20;
const pct = (n,d) => d > 0 ? Math.round(n/d*1000)/10 : null;
function buildReportInsights(type, data) {
    const rows = [];
    const add = (finding, recommendation, expected_impact, follow_up_indicators, title = 'Distribution Performance') => rows.push({ title, finding, recommendation, expected_impact, follow_up_indicators });
    const follow = 'Offered portions; collected portions; fulfilment rate';
    function compare(groups, label) {
        const valid = (groups || []).filter(g => Number.isFinite(g.offered) && Number.isFinite(g.collected) && g.offered >= MIN_PORTIONS && g.collected >= 0 && g.collected <= g.offered);
        if (valid.length < 2) return;
        const offered = valid.reduce((s,g)=>s+g.offered,0);
        const collected = valid.reduce((s,g)=>s+g.collected,0);
        const average = pct(collected,offered);
        const meanSupply = offered/valid.length;
        const ranked = valid.map(g=>({...g, rate:pct(g.collected,g.offered)})).sort((a,b)=>a.rate-b.rate);
        const low=ranked[0], high=ranked[ranked.length-1];
        if (high.rate-low.rate >= 10) {
            const finding = low.name+' recorded '+low.collected+' of '+low.offered+' portions collected ('+low.rate+'%), compared with '+high.rate+'% at '+high.name+'. The weighted rate across comparable '+label+' was '+average+'%.';
            if (low.offered >= meanSupply && low.rate < average && label === 'completed location distributions' && low.ended_distributions >= 3 && low.rate < 70) add(finding+' '+(low.offered-low.collected)+' portions were not recorded as collected at generation time.',
                'Gradually reduce food allocation per distribution at '+low.name+' based on observed collection volumes. The recorded supply is higher than collection volume at this location. Monitor collections to ensure food remains available.',
                'Reducing excess allocation may minimise uncollected surplus and free food for other locations, provided collection volumes and access are maintained.',follow);
            else add(finding,'Compare pickup arrangements and food availability at '+low.name+' with '+high.name+' because collection rates differ between these groups. Test changes before making permanent adjustments.',
                'Identifying differences between distributions may help improve collection performance without assuming that lower collection means lower demand.',follow);
        }
        if (high.rate >= 85 && high.offered < meanSupply) add(high.name+' achieved '+high.rate+'% fulfilment with '+high.offered+' offered portions, below the average supply of '+meanSupply.toFixed(1)+' portions across comparable '+label+'.',
            'Maintain the existing arrangements and assess whether a small increase in supply is justified by additional evidence of demand, because most offered portions were collected.',
            'A monitored increase may improve food availability while limiting the risk of additional uncollected surplus.',follow);
        else if (high.rate >= 85 && high.offered >= meanSupply) add(high.name+' achieved '+high.rate+'% fulfilment while offering '+high.offered+' portions, at or above the average supply across comparable '+label+'.',
            'Maintain the current distribution arrangements and document the scheduling and allocation practices because this group achieved a high collection rate.',
            'Preserving effective arrangements may sustain collection performance and provide a useful reference for future planning.',follow);
        else if (high.rate-low.rate < 10) add('Fulfilment rates across comparable '+label+' ranged from '+low.rate+'% to '+high.rate+'%, a difference of less than 10 percentage points.',
            'Monitor further comparable distributions because the observed differences are small.',
            'Avoiding premature changes may preserve service coverage while more evidence is collected.',follow);
    }
    function overall(offered,collected) {
        if (!(offered>0) || !Number.isFinite(collected) || collected<0 || collected>offered) return;
        const rate=pct(collected,offered);
        const finding=collected+' of '+offered+' offered portions were collected ('+rate+'%). '+(offered-collected)+' portions were not recorded as collected at generation time.';
        if(offered<MIN_PORTIONS) add(finding+' The recorded supply is small.','Collect more distribution records because the available records are too limited to support a reliable change.','Additional observations may reduce the influence of isolated events.',follow);
        else if(rate>=85) add(finding,'Maintain current distribution arrangements and monitor fulfilment because most offered portions were collected.','Maintaining effective arrangements may sustain food recovery while revealing changes in participation over time.',follow);
        else add(finding,'Identify completed distributions with repeated low collection rates and trial smaller quantities where appropriate, because recorded supply exceeds collection volume. Keep enough food available for receivers.','Matching supply to observed collection patterns may improve resource utilisation and reduce uncollected surplus.',follow);
    }
    if(type==='summary'||type==='food-listings') {
        overall(data.totalFoodOffered,data.totalPaxDistributed);
        const groups=type==='summary'?data.weeklyDistribution:data.distributionTiming;
        compare((groups||[]).map(g=>({...g,name:g.week_start||g.period})),type==='summary'?'weeks':'pickup periods');
        if(type==='food-listings') compare((data.foodTypePerformance||[]).map(g=>({...g,name:g.food_type})),'food types');
    } else if(type==='location-activity') {
        const groups=(data.mostPickUpLocation||[]).map(g=>({name:g.pickup_location,offered:g.pax_offered,collected:g.pax_distributed}));
        overall(groups.reduce((s,g)=>s+Number(g.offered||0),0),groups.reduce((s,g)=>s+Number(g.collected||0),0));
        compare((data.mostPickUpLocation||[]).filter(g=>g.ended_distributions>=3).map(g=>({name:g.pickup_location,offered:g.ended_offered,collected:g.ended_collected,ended_distributions:g.ended_distributions})),'completed location distributions');
    } else if(type==='user-activity') {
        if(data.totalActiveUsers>0) {
            const rate=pct(data.activeReceivers,data.totalReceivers);
            const finding=data.activeProviders+' providers and '+data.activeReceivers+' receivers participated, representing '+data.totalActiveUsers+' distinct active users.'+(rate!==null&&rate<=100?' Active receivers represent '+rate+'% of currently registered receivers.':'');
            if(rate!==null&&rate<50) add(finding,'Review awareness of the food-sharing service and invite voluntary feedback from campus members about barriers to participation, because fewer than half of currently registered receivers participated.','Identifying barriers may improve service reach without treating low participation as evidence of low food need.','Active receivers; total receivers; total active users');
            else add(finding,'Maintain outreach to providers and receivers because the recorded participation shows that campus members are using the service.','Tracking changes in participation may help sustain food supply and identify changes in service reach.','Active providers; active receivers; total active users');
        }
        if(data.totalUsersSuccessfullyClaimed>0) add(data.totalUsersSuccessfullyClaimed+' distinct users successfully collected food during the period, with '+data.totalSuccessfulClaims+' completed collections.','Monitor beneficiary reach and collection frequency across comparable periods; use voluntary welfare assessment to identify support needs, because repeated claims alone do not establish financial hardship.','Separating reach from repeated collections may help evaluate accessibility without misclassifying individual financial circumstances.','Users successfully claimed; successful claims; cancelled claims');
        if(data.totalCancelledClaims>data.totalSuccessfulClaims) add(data.totalCancelledClaims+' cancelled claims were recorded, compared with '+data.totalSuccessfulClaims+' successful collections. The counts use different event dates.', 'Encourage early cancellation and check whether pickup reminders are reaching receivers, because cancelled reservations may prevent others from claiming available food.', 'Earlier cancellations may make reserved portions available to other receivers. Check cancellation reasons before attributing the difference to reminders.', 'Cancelled claims; successful claims; distinct beneficiaries','Claim Cancellations');
    } else if(type==='waste-reduction') {
        overall(data.foodOfferedVsCollected?.offered,data.foodOfferedVsCollected?.collected);
        if(data.totalPaxSuccessfullyServed>0) add(data.totalPaxSuccessfullyServed+' portions were collected during the period, equivalent to an estimated '+data.estimatedFoodSavedKg+' kg using 0.4 kg per portion.','Ask providers to record actual surplus and discarded food weights, because the current recovery figure is estimated rather than measured.','Measured weights may distinguish successful redistribution from actual waste reduction and strengthen evidence for sustainability evaluation.','Estimated food saved (kg); collected portions; collection rate');
    }
    if(!rows.length) add('Insufficient activity data to establish a reliable finding.','Collect more operational records because the available data cannot support a reliable recommendation.','A broader evidence base may improve the reliability of future assessments.','Data coverage; reporting period; recorded activity');
    const conclusions = {
        summary: 'Use the recorded supply and collection performance to prioritise future distribution planning. Evaluate changes over comparable reporting periods.',
        'food-listings': 'Use food type and pickup period performance to guide future supply and scheduling decisions. Monitor collection outcomes after any changes.',
        'user-activity': 'Use participation and successful collection records to guide campus engagement and evaluate service reach.',
        'location-activity': 'Base location allocation decisions on repeated completed distributions and monitor collection outcomes after any adjustments.',
        'waste-reduction': 'Track food recovery and collection efficiency over time. Actual waste measurements are needed to establish environmental impact.'
    };
    const limits = {
        summary: 'Listing-based outcomes are recorded at generation time; open distributions may be incomplete. Partial weeks are not directly comparable.',
        'food-listings': 'Pickup periods use scheduled pickup start. Open distributions may be incomplete. Comparisons require at least 20 offered portions per group.',
        'user-activity': 'Registered totals are current, not historical. Participation below 50% is an exploratory flag. Claim counts do not establish food insecurity.',
        'location-activity': 'Location names are grouped by exact normalised text. Supply reduction requires at least three ended non-suspended distributions per compared location, at least 20 portions and fulfilment below 70%.',
        'waste-reduction': 'Food recovery uses actual check-in dates; collection rates use the selected listing cohort. Estimated food weight is not measured waste reduction.'
    };
    rows.forEach((row,i)=>{if(row.title==='Distribution Performance') row.title = (type==='user-activity'?['Campus Participation','Successful Food Collection']:type==='waste-reduction'?['Food Collection Performance','Food Recovery Measurement']:type==='location-activity'?['Campus Collection Performance','Location Comparison','Location Allocation']:type==='food-listings'?['Food Collection Performance','Pickup and Food Type Comparison','Distribution Comparison']:['Overall Collection Performance','Weekly Distribution Comparison'])[i] || 'Additional Finding';});
    return {keyFindingsAndRecommendations:rows,conclusion:conclusions[type]||'Monitor recorded outcomes before making changes.',
    dataLimitations:'Malaysia time (UTC+8). '+(limits[type]||'')+' One completed checked-in claim represents one portion. Food weight, where shown, is estimated at 0.4 kg per portion. Comparative thresholds are provisional, not official targets. Recommendations describe potential improvements.'};
}
module.exports=buildReportInsights;
