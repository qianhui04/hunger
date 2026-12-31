const ReportModel = require('../models/reportModel');
const FoodListingModel = require('../models/foodListingsModel');


exports.getOverallSummary = async ({ startDate, endDate }, supabase) => {
    if (!startDate || !endDate) {
        throw new Error('startDate and endDate are required');
    }

    if (
        Number.isNaN(Date.parse(startDate)) ||
        Number.isNaN(Date.parse(endDate)) ||
        startDate > endDate
    ) {
        throw new Error('Invalid reporting date range');
    }

    return await ReportModel.getOverallSummary(
        supabase,
        startDate,
        endDate
    );
};


exports.getFoodListingsReport = async ({ startDate, endDate }, supabase) => {
    try {
        const { food_listings } = await ReportModel.getFoodListings(supabase, startDate, endDate);

        const data_coverage = food_listings.length;

        if (!food_listings || food_listings.length === 0) {
            return {
                data_coverage,
                totalPaxDistributed: 0,
                totalPaxRemaining: 0,
                totalFoodSaved: 0,
                totalDistributionDuration: 0,
                averagePickUpDuration: 0,
                dietary_preferences: []
            };
        }

        const totalPaxDistributed = food_listings.reduce(
            (total, listing) => {
                const physicallyClaimedCount = (listing.claims || []).filter(
                    claim =>
                        claim.checked_in === true &&
                        claim.status === 'completed'
                );

                return total + physicallyClaimedCount.length;
            }, 0);

        const totalPaxRemaining = food_listings.reduce((total, listing) => total + (listing.pax_remaining), 0);
        const totalFoodSaved = totalPaxDistributed * 0.4;

        // Calculate total duration safely in milliseconds/minutes
        const totalDistributionDuration = food_listings.reduce((total, listing) => {
            const start = new Date(listing.pickup_start).getTime();
            const end = new Date(listing.pickup_end).getTime();
            const duration = end - start;
            return total + (isNaN(duration) ? 0 : duration);
        }, 0);

        const totalDistributionDurationHours = totalDistributionDuration / (1000 * 60 * 60);

        // Calculate average duration per listing (divided by total number of listings)
        const averagePickUpDuration = food_listings.length > 0
            ? totalDistributionDurationHours / food_listings.length
            : 0;

        const dietary_preferences_count = {};

        food_listings.forEach(item => {
            const preferences = Array.isArray(item.food_tags) ? [...new Set(item.food_tags.filter(Boolean))] : []

            if (preferences.length == 0) {
                dietary_preferences_count['No Tags Specified'] =
                    (dietary_preferences_count['No Tags Specified'] || 0) + 1
            }
            else {
                preferences.forEach(preference => {
                    dietary_preferences_count[preference] =
                        (dietary_preferences_count[preference] || 0) + 1
                })
            }
        });

        const dietary_preferences = Object.entries(dietary_preferences_count).map(([name, value]) => ({ name, value }));

        const totalFoodOffered = food_listings.reduce((sum, row) => sum + Number(row.pax_total || 0), 0);
        const timing = new Map();
        const types = new Map();
        for (const row of food_listings) {
            const collected = (row.claims || []).filter(c => c.checked_in === true && c.status === 'completed').length;
            const date = new Date(row.pickup_start);
            if (Number.isFinite(date.getTime())) {
                const local = new Date(date.getTime() + 8 * 3600000);
                const key = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][local.getUTCDay()] + ' ' + (local.getUTCHours() < 11 ? 'Before 11:00' : local.getUTCHours() < 15 ? '11:00-14:59' : '15:00 onwards');
                const slot = timing.get(key) || { period: key, offered: 0, collected: 0 };
                slot.offered += Number(row.pax_total || 0); slot.collected += collected; timing.set(key, slot);
            }
            const key = row.food_type || 'Others';
            const type = types.get(key) || { food_type: key, offered: 0, collected: 0 };
            type.offered += Number(row.pax_total || 0); type.collected += collected; types.set(key, type);
        }
        return {
            data_coverage,
            totalFoodOffered,
            fulfilmentRate: totalFoodOffered ? Number((totalPaxDistributed / totalFoodOffered * 100).toFixed(2)) : null,
            distributionTiming: [...timing.values()],
            foodTypePerformance: [...types.values()],
            totalPaxDistributed,
            totalPaxRemaining,
            totalFoodSaved,
            // totalDistributionDurationHours,
            averagePickUpDuration,
            dietary_preferences
        };
    } catch (error) {
        console.error("Error in getFoodListingsReport:", error);
        throw error;
    }
};

exports.getUserActivityReport = async ({ startDate, endDate }, supabase) => {
    try {
        const user_activity = await ReportModel.getUserActivity(supabase, startDate, endDate);

        return {
            data_coverage: user_activity.totalActiveUsers,
            totalRegisteredUsers: user_activity.totalRegisteredUsers,
            totalActiveUsers: user_activity.totalActiveUsers,
            totalProviders: user_activity.totalProviders,
            totalReceivers: user_activity.totalReceivers,
            providerRanking: user_activity.providerRanking,
            receiverRanking: user_activity.receiverRanking,
            activeProviders: user_activity.activeProviders,
            activeReceivers: user_activity.activeReceivers,
            totalSuccessfulClaims: user_activity.totalSuccessfulClaims,
            totalUsersSuccessfullyClaimed: user_activity.totalUsersSuccessfullyClaimed,
            totalCancelledClaims: user_activity.totalCancelledClaims
        };

    } catch (error) {
        console.error("Error in getUserActivityReport:", error);
        throw error;
    }
};

exports.getLocationActivityReport = async ({ startDate, endDate }, supabase) => {
    try {
        const location_activity = await ReportModel.getLocationActivity(supabase, startDate, endDate);

        const groups = new Map();
        for (const listing of location_activity.mostPickUpLocation || []) {
            const name = (listing.pickup_location || 'Unknown location').trim();
            const key = name.toLowerCase();
            const row = groups.get(key) || { pickup_location: name, pax_offered: 0, pax_distributed: 0, ended_distributions: 0, ended_offered: 0, ended_collected: 0 };
            row.pax_offered += Number(listing.pax_total) || 0;
            row.pax_distributed += (listing.claims || []).filter(c => c.checked_in === true && c.status === 'completed').length;
            if (listing.pickup_end && new Date(listing.pickup_end).getTime() <= Date.now() && listing.status !== 'suspended') {
                row.ended_distributions++;
                row.ended_offered += Number(listing.pax_total) || 0;
                row.ended_collected += (listing.claims || []).filter(c => c.checked_in === true && c.status === 'completed').length;
            }
            groups.set(key, row);
        }
        const mostPickUpLocation = [...groups.values()].map(row => ({
            ...row, fulfilment_rate: row.pax_offered ? Number((row.pax_distributed / row.pax_offered * 100).toFixed(2)) : null
        })).sort((a,b) => b.pax_distributed - a.pax_distributed);

        return {
            data_coverage: location_activity.mostPickUpLocation.length,
            mostPickUpLocation,
        };

    } catch (error) {
        console.error("Error in getLocationActivityReport:", error);
        throw error;
    }
};


exports.getWasteReductionReport = async ({ startDate, endDate }, supabase) => {
    if (!startDate || !endDate) {
        throw new Error('startDate and endDate are required');
    }

    if (
        Number.isNaN(Date.parse(startDate)) ||
        Number.isNaN(Date.parse(endDate)) ||
        startDate > endDate
    ) {
        throw new Error('Invalid reporting date range');
    }

    const data = await ReportModel.getWasteReduction(
        supabase,
        startDate,
        endDate
    );

    return data;
};
