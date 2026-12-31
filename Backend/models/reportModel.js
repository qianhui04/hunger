function malaysiaBounds(startDate, endDate) {
    return { start: new Date(startDate + 'T00:00:00+08:00').toISOString(),
        end: new Date(new Date(endDate + 'T00:00:00+08:00').getTime() + 86400000).toISOString() };
}

class ReportModel {

    static async getOverallSummary(supabase, startDate, endDate) {
        // 1. Convert the selected dates to Malaysia local-day boundaries.
        const start = new Date(
            `${startDate}T00:00:00+08:00`
        ).toISOString();

        const end = new Date(
            new Date(`${endDate}T00:00:00+08:00`).getTime()
            + 24 * 60 * 60 * 1000
        ).toISOString();

        // 2. Get food listings created within the selected date range.
        const { data: listings, error: listingsError } = await supabase
            .from('food_listings')
            .select('id, pax_total, pax_remaining, status, pickup_end, created_at')
            .gte('created_at', start)
            .lt('created_at', end);

        if (listingsError) {
            throw listingsError;
        }

        const listingRows = listings || [];
        const listingIds = listingRows.map(listing => listing.id);

        // 3. Fetch relevant claims in one database request.
        // The previous implementation made separate sequential requests
        // for completed and cancelled claims.
        let successfulClaimsCount = 0;
        const collectedByListing = new Map();
        const cancelledListingIds = new Set();

        if (listingIds.length > 0) {
            const { data: claimRows, error: claimsError } = await supabase
                .from('claims')
                .select('listing_id, status, checked_in')
                .in('listing_id', listingIds)
                .in('status', ['completed', 'cancelled']);

            if (claimsError) {
                throw claimsError;
            }

            (claimRows || []).forEach(claim => {
                if (claim.status === 'completed' && claim.checked_in === true) {
                    successfulClaimsCount += 1;
                    collectedByListing.set(claim.listing_id, (collectedByListing.get(claim.listing_id) || 0) + 1);
                }

                if (claim.status === 'cancelled') {
                    cancelledListingIds.add(claim.listing_id);
                }
            });
        }

        // 5. Count listings created in the selected date range.
        const totalFoodListings = listingRows.length;

        // 6. Count listings marked as not_available.
        const completedListings = listingRows.filter(
            listing => listing.status === 'not_available'
        ).length;

        // 7. Count successful distributions.
        // Assumption: one successful claim represents one portion.
        const totalPaxDistributed = successfulClaimsCount;

        // 8. Calculate remaining portions.
        const totalPaxRemaining = listingRows.reduce(
            (total, listing) =>
                total + (Number(listing.pax_remaining) || 0),
            0
        );

        // 9. Estimate food saved (0.4 kg per distributed portion).
        const totalFoodSaved = Number(
            (totalPaxDistributed * 0.4).toFixed(2)
        );

        // 10. Collect listing IDs whose pickup period has ended.
        const now = new Date();

        const expiredListingIds = new Set(
            listingRows
                .filter(
                    listing =>
                        listing.pickup_end &&
                        new Date(listing.pickup_end) < now
                )
                .map(listing => listing.id)
        );

        // 11. Count unique listings that have cancelled claims
        // or whose pickup period has ended.
        const cancelledOrExpiredListings = new Set([
            ...cancelledListingIds,
            ...expiredListingIds
        ]).size;

        const totalFoodOffered = listingRows.reduce((sum, row) => sum + Number(row.pax_total || 0), 0);
        const weeks = new Map();
        for (const row of listingRows) {
            const day = new Date(new Date(row.created_at).getTime() + 8 * 3600000);
            day.setUTCDate(day.getUTCDate() - day.getUTCDay());
            const key = day.toISOString().slice(0,10);
            const week = weeks.get(key) || { week_start: key, offered: 0, collected: 0 };
            week.offered += Number(row.pax_total || 0);
            week.collected += collectedByListing.get(row.id) || 0;
            weeks.set(key, week);
        }
        // 12. Return the summary report data.
        return {
            data_coverage: totalFoodListings,
            totalFoodListings,
            totalFoodOffered,
            fulfilmentRate: totalFoodOffered ? Number((successfulClaimsCount / totalFoodOffered * 100).toFixed(2)) : null,
            weeklyDistribution: [...weeks.values()].sort((a,b) => a.week_start.localeCompare(b.week_start)),
            completedListings,
            cancelledOrExpiredListings,
            totalPaxDistributed,
            totalPaxRemaining,
            totalFoodSaved
        };
    }


    static async getFoodListings(supabase, startDate, endDate) {
        const { start, end } = malaysiaBounds(startDate, endDate);
        const { data: food_listings, error: foodListingsError } = await supabase
            .from('food_listings')
            .select(`
                *,
                users (
                    name
                ),
                claims (
                    id,
                    checked_in,
                    status
                )
            `)
            .gte('created_at', start)
            .lt('created_at', end)
            .order('created_at', { ascending: false });

        if (foodListingsError) throw foodListingsError;

        return { food_listings };
    }

    static async getUserActivity(supabase, startDate, endDate) {

        // total number of users
        const { count, error } = await supabase
            .from('users')
            .select('*', {
                count: 'exact',
                head: true
            });

        if (error) throw error;

        // date format to ISO string
        const start = new Date(
            `${startDate}T00:00:00+08:00`
        ).toISOString();

        const end = new Date(
            new Date(`${endDate}T00:00:00+08:00`).getTime()
            + 24 * 60 * 60 * 1000
        ).toISOString();

        // total number of active users within time range
        const { data: claims, error: claimsError } = await supabase
            .from('claims')
            .select('user_uid, status')
            .gte('claimed_at', start)
            .lt('claimed_at', end);

        const activeReceivers = new Set((claims || []).map(claim => claim.user_uid));
        const { data: posted, error: postedError } = await supabase
            .from('food_listings').select('host_uid, pax_total, claims(id, checked_in, status)').gte('created_at', start).lt('created_at', end);
        if (postedError) throw postedError;
        const activeProviders = new Set((posted || []).map(row => row.host_uid));
        const activeUsers = new Set([...activeReceivers, ...activeProviders]).size;
        const { count: receiverCount, error: receiverError } = await supabase
            .from('users').select('*', { count: 'exact', head: true }).contains('sub_roles', ['receiver']);
        if (receiverError) throw receiverError;

        if (claimsError) throw claimsError;

        // total number of provider within time range
        const { count: providerCount, error: providerError } = await supabase
            .from('users')
            .select('*', {
                count: 'exact',
                head: true
            })
            .contains('sub_roles', ['provider']);

        if (providerError) throw providerError;

        // total number of successful claims within time range
        const { count: successfulClaims, error: successfulClaimsError } = await supabase
            .from('claims')
            .select('*', {
                count: 'exact',
                head: true
            })
            .eq('status', 'completed')
            .eq('checked_in', true)
            .gte('checkin_at', start)
            .lt('checkin_at', end);

        if (successfulClaimsError) throw successfulClaimsError;

        // total number of users that successfully claimed the food within time range
        const { data: usersClaimed, error: usersClaimedError } = await supabase
            .from('claims')
            .select('user_uid')
            .eq('status', 'completed')
            .eq('checked_in', true)
            .gte('checkin_at', start)
            .lt('checkin_at', end);

        const usersClaimedCount = new Set(
            (usersClaimed || []).map(claim => claim.user_uid)
        ).size;

        if (usersClaimedError) throw usersClaimedError;

        // total number of cancelled claim
        const { count: cancelledClaims, error: cancelledClaimsError } = await supabase
            .from('claims')
            .select('*', {
                count: 'exact',
                head: true
            })
            .eq('status', 'cancelled')
            .gte('claimed_at', start)
            .lt('claimed_at', end);

        if (cancelledClaimsError) throw cancelledClaimsError;

        const ids = [...new Set([...activeProviders, ...activeReceivers, ...(usersClaimed || []).map(r=>r.user_uid)])].filter(Boolean);
        const names = new Map();
        for(let i=0;i<ids.length;i+=100){
            const {data,error}=await supabase.from('users').select('uid,name').in('uid',ids.slice(i,i+100));
            if(error) throw error;
            for(const row of data||[]) names.set(row.uid,row.name);
        }
        const providers=new Map(), receivers=new Map();
        for(const row of posted||[]){
            const item=providers.get(row.host_uid)||{name:names.get(row.host_uid)||'Unavailable name',listings:0,offered:0,collected:0};
            item.listings++; item.offered+=Number(row.pax_total)||0;
            item.collected+=(row.claims||[]).filter(c=>c.checked_in===true&&c.status==='completed').length;
            providers.set(row.host_uid,item);
        }
        for(const row of claims||[]){
            const item=receivers.get(row.user_uid)||{name:names.get(row.user_uid)||'Unavailable name',successful_claims:0,cancelled_claims:0};
            if(row.status==='cancelled')item.cancelled_claims++;
            receivers.set(row.user_uid,item);
        }
        for(const row of usersClaimed||[]){
            const item=receivers.get(row.user_uid)||{name:names.get(row.user_uid)||'Unavailable name',successful_claims:0,cancelled_claims:0};
            item.successful_claims++; receivers.set(row.user_uid,item);
        }
        return {
            providerRanking:[...providers.values()].sort((a,b)=>b.offered-a.offered||b.listings-a.listings).map((r,i)=>({rank:i+1,...r})),
            receiverRanking:[...receivers.values()].sort((a,b)=>b.successful_claims-a.successful_claims).map((r,i)=>({rank:i+1,...r})),
            totalRegisteredUsers: count ?? 0,
            totalActiveUsers: activeUsers,
            activeProviders: activeProviders.size,
            activeReceivers: activeReceivers.size,
            totalReceivers: receiverCount ?? 0,
            totalProviders: providerCount ?? 0,
            totalSuccessfulClaims: successfulClaims ?? 0,
            totalUsersSuccessfullyClaimed: usersClaimedCount,
            totalCancelledClaims: cancelledClaims ?? 0
        };
    }

    static async getLocationActivity(supabase, startDate, endDate) {
        const { start, end } = malaysiaBounds(startDate, endDate);

        // most pickup location
        const { data: mostPickUpLocation, error: mostPickUpLocationError } = await supabase
            .from('food_listings')
            .select(`
                pax_remaining, 
                pax_total,
                pickup_location,
                pickup_end,
                status,
                claims (id, checked_in, status)
                `)
            .gte('created_at', start)
            .lt('created_at', end)

        if (mostPickUpLocationError) throw mostPickUpLocationError;

        return {
            mostPickUpLocation,
        }



    }

    static async getWasteReduction(supabase, startDate, endDate) {
        const start = new Date(
            `${startDate}T00:00:00+08:00`
        ).toISOString();

        const end = new Date(
            new Date(`${endDate}T00:00:00+08:00`).getTime()
            + 24 * 60 * 60 * 1000
        ).toISOString();

        // 1. Get food listings offered during the period.
        const { data: listings, error: listingsError } =
            await supabase
                .from('food_listings')
                .select('id, pax_total, pax_remaining, created_at, pickup_end')
                .gte('created_at', start)
                .lt('created_at', end);

        if (listingsError) throw listingsError;

        // 2. Get successful food collections during the period.
        const { data: claims, error: claimsError } =
            await supabase
                .from('claims')
                .select('id, listing_id, checkin_at')
                .eq('status', 'completed')
                .eq('checked_in', true)
                .gte('checkin_at', start)
                .lt('checkin_at', end);

        if (claimsError) throw claimsError;

        const listingRows = listings || [];
        const claimRows = claims || [];

        // 3. Calculate total portions offered.
        const totalPaxOffered = listingRows.reduce(
            (total, listing) =>
                total + (Number(listing.pax_total) || 0),
            0
        );

        // 4. Count successfully collected portions.
        const listingIds = new Set(listingRows.map(row => row.id));
        const totalPaxSuccessfullyServed = claimRows.length;
        let cohortCollected = 0;
        const cohortIds = [...listingIds];
        for (let i = 0; i < cohortIds.length; i += 100) {
            const { count, error } = await supabase.from('claims')
                .select('id', { count: 'exact', head: true })
                .in('listing_id', cohortIds.slice(i, i + 100))
                .eq('status', 'completed').eq('checked_in', true);
            if (error) throw error;
            cohortCollected += count || 0;
        }

        // 5. Estimate food saved.
        const KG_PER_PORTION = 0.4;

        const estimatedFoodSavedKg = Number(
            (totalPaxSuccessfullyServed * KG_PER_PORTION).toFixed(2)
        );

        // 6. Calculate collection rate.
        const foodCollectionRate = totalPaxOffered > 0
            ? Number((
                cohortCollected / totalPaxOffered * 100
            ).toFixed(2))
            : 0;

        // 7. Count unclaimed portions only after pickup has ended.
        const now = new Date();

        const unclaimedPortions = listingRows.reduce(
            (total, listing) => {
                const pickupEnded =
                    listing.pickup_end &&
                    new Date(listing.pickup_end) < now;

                return total + (
                    pickupEnded
                        ? Number(listing.pax_remaining) || 0
                        : 0
                );
            },
            0
        );

        // 8. Group estimated food saved by collection date.
        const trendMap = {};

        claimRows.forEach(claim => {
            if (!claim.checkin_at) return;

            const date = new Date(claim.checkin_at)
                .toLocaleDateString('en-CA', {
                    timeZone: 'Asia/Kuala_Lumpur'
                });

            trendMap[date] = (trendMap[date] || 0) + KG_PER_PORTION;
        });

        const foodSavedTrend = Object.entries(trendMap)
            .sort(([dateA], [dateB]) =>
                dateA.localeCompare(dateB)
            )
            .map(([date, foodSavedKg]) => ({
                date,
                foodSavedKg: Number(foodSavedKg.toFixed(2))
            }));

        return {
            data_coverage: listingRows.length,
            totalPaxSuccessfullyServed,
            estimatedFoodSavedKg,

            foodOfferedVsCollected: {
                offered: totalPaxOffered,
                collected: cohortCollected
            },

            foodCollectionRate,
            unclaimedPortions,
            estimatedWasteReductionImpactKg: estimatedFoodSavedKg,
            foodSavedTrend,
        };
    }

}

module.exports = ReportModel;