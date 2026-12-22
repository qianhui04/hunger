// controllers/dashboardController.js
const DashboardModel = require('../models/dashboardModel');

// Shared Global App Settings Constants 
const MEAL_PORTION_WEIGHT_KG = 0.4;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SUNDAY_FIRST_ORDER = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

exports.getMainOverviewMetrics = async (req, res) => {
    try {
        // 1. Invoke Model layer to execute database selection operation
        const { listings, users, violatedListings } = await DashboardModel.getDashboardData();

        // Fallback initialization block if listings are blank
        if (listings.length === 0) {
            return res.status(200).json({
                stats: { total_listings: 0, pax_distributed: 0, food_saved: 0, total_users: 0, violated_listings: violatedListings },
                chartData: { foodTypeDistribution: [], locationActivity: [], weeklyActivity: [] },
                matrixData: SUNDAY_FIRST_ORDER.map(day => ({ day, '08:00': 0, '12:00': 0, '17:00': 0 })),
                todayListings: []
            });
        }

        // 2. Perform algorithmic conversions & data mapping
        const total_listings = listings.length;
        let pax_distributed = 0;
        const total_users = users.length;

        const active_listings = listings.filter(
            item => item.status === 'available'
        ).length;

        const available_pax = listings
            .filter(item => item.status === 'available')
            .reduce((total, item) => total + item.pax_remaining, 0);

        const now = new Date();

        const expiringSoonListings = listings.filter(item => {
            const pickupEnd = new Date(item.pickup_end);
            const diff = pickupEnd - now;

            return diff > 0 && diff <= 30 * 60 * 1000;
        });

        const expiring_soon = expiringSoonListings.length;

        listings.forEach(item => {
            const physicallyClaimedCount = item.claims ? item.claims.length : 0;
            pax_distributed += physicallyClaimedCount;
        });


        // Calculate the selected week's Sunday to Saturday date range
        const weekDate = req.query.weekDate;

        let referenceDate = new Date();

        if (weekDate) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(weekDate)) {
                return res.status(400).json({
                    error: 'Invalid week date. Please provide a valid date.'
                });
            }

            const [year, month, day] = weekDate.split('-').map(Number);
            referenceDate = new Date(year, month - 1, day);

            // Reject invalid calendar dates
            if (
                referenceDate.getFullYear() !== year ||
                referenceDate.getMonth() !== month - 1 ||
                referenceDate.getDate() !== day
            ) {
                return res.status(400).json({
                    error: 'Invalid calendar date.'
                });
            }
        }

        const startOfWeek = new Date(referenceDate);
        startOfWeek.setDate(referenceDate.getDate() - referenceDate.getDay());
        startOfWeek.setHours(0, 0, 0, 0);

        const endOfWeek = new Date(startOfWeek);
        endOfWeek.setDate(startOfWeek.getDate() + 6);
        endOfWeek.setHours(23, 59, 59, 999);

        const weeklyDistribution = listings.filter(item => {
            const date = new Date(item.created_at);
            return date >= startOfWeek && date <= endOfWeek;
        });

        const foodTypeCount = weeklyDistribution.reduce((acc, item) => {
            const type = item.food_type || 'Others';
            acc[type] = (acc[type] || 0) + 1;
            return acc;
        }, {});

        const locationCount = weeklyDistribution.reduce((acc, item) => {
            if (item.pickup_location) {
                const location = item.pickup_location.split(',')[0];
                acc[location] = (acc[location] || 0) + 1;
            }
            return acc;
        }, {});

        const getDayKey = (date) => {
            return DAYS[new Date(date).getDay()];
        }

        const createWeeklyBreakdown = () => {
            return DAYS.reduce((acc, day) => {
                acc[day] = {
                    listings: 0,
                    shared: 0,
                    claimed: 0
                };
                return acc;
            }, {});
        };

        const dailyBreakdown = createWeeklyBreakdown();

        weeklyDistribution.forEach(item => {
            const day = getDayKey(item.created_at);

            dailyBreakdown[day].listings += 1;
            dailyBreakdown[day].shared += item.pax_total || 0;
            dailyBreakdown[day].claimed += item.claims?.length || 0;
        });

        const matrixTracker = DAYS.reduce((acc, day) => {
            acc[day] = {
                '08:00': { totalPax: 0, distributedPax: 0 },
                '12:00': { totalPax: 0, distributedPax: 0 },
                '17:00': { totalPax: 0, distributedPax: 0 }
            };
            return acc;
        }, {});

        listings.forEach(item => {
            const dateObj = new Date(item.created_at);
            const dayName = DAYS[dateObj.getDay()];
            const hour = dateObj.getHours();

            let chosenSlot = '12:00';
            if (hour < 11) chosenSlot = '08:00';
            else if (hour >= 15) chosenSlot = '17:00';

            const physicallyClaimedCount = item.claims ? item.claims.length : 0;
            matrixTracker[dayName][chosenSlot].totalPax += item.pax_total || 0;
            matrixTracker[dayName][chosenSlot].distributedPax += physicallyClaimedCount;
        });

        const matrixData = SUNDAY_FIRST_ORDER.map(day => ({
            day,
            '08:00': matrixTracker[day]['08:00'].totalPax === 0 ? 0 : Math.round((matrixTracker[day]['08:00'].distributedPax / matrixTracker[day]['08:00'].totalPax) * 100),
            '12:00': matrixTracker[day]['12:00'].totalPax === 0 ? 0 : Math.round((matrixTracker[day]['12:00'].distributedPax / matrixTracker[day]['12:00'].totalPax) * 100),
            '17:00': matrixTracker[day]['17:00'].totalPax === 0 ? 0 : Math.round((matrixTracker[day]['17:00'].distributedPax / matrixTracker[day]['17:00'].totalPax) * 100)
        }));

        const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
        const endOfToday = new Date(); endOfToday.setHours(23, 59, 59, 999);

        const todayListings = listings.filter(item => {
            const date = new Date(item.created_at);
            return date >= startOfToday && date <= endOfToday;
        });

        // 3. Render clean JSON response
        return res.status(200).json({
            stats: {
                total_listings,
                pax_distributed,
                food_saved: pax_distributed * MEAL_PORTION_WEIGHT_KG,
                total_users: total_users,
                active_listings: active_listings,
                available_pax: available_pax,
                expiring_soon: expiring_soon,
                expiring_soon_listings: expiringSoonListings,
                violated_listings: violatedListings,
            },
            chartData: {
                foodTypeDistribution: Object.entries(foodTypeCount).map(([name, value]) => ({ name, value })),
                locationActivity: Object.entries(locationCount).map(([name, value]) => ({ name, value })),
                weeklyActivity: DAYS.map(day => ({ name: day, listings: dailyBreakdown[day].listings || 0, shared: dailyBreakdown[day].shared || 0, claimed: dailyBreakdown[day].claimed || 0 }))
            },
            matrixData,
            todayListings
        });

    } catch (error) {
        console.error("SDK Dashboard Controller Processing Error:", error);
        return res.status(500).json({ error: "Internal Server Processing Error" });
    }
};