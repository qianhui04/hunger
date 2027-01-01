const UserActivityModel = require('../models/userActivityModel');

exports.getUserActivity = async (req, res) => {
    try {
        const [users, listings, claims] = await Promise.all([
            UserActivityModel.getAllUsers(),
            UserActivityModel.getProviderListingUsers(),
            UserActivityModel.getClaimListingUsers(),
        ]);

        const foodSharedByUser = {};

        listings.forEach((listing) => {
            const uid = listing.host_uid;
            foodSharedByUser[uid] = (foodSharedByUser[uid] || 0) + 1;
        });

        const foodClaimedByUser = {};

        claims.forEach((claim) => {
            const uid = claim.user_uid;
            foodClaimedByUser[uid] = (foodClaimedByUser[uid] || 0) + 1;
        });

        const userRecords = users.map((user) => {
            return {
                id: user.uid,
                name: user.name,
                email: user.email,
                app_role: user.app_role,
                is_restricted: user.is_restricted,
                sub_roles: user.sub_roles || [],
                food_shared: foodSharedByUser[user.uid] || 0,
                food_claimed: foodClaimedByUser[user.uid] || 0
            }
        });

        const months = [
            'Jan', 'Feb', 'Mar', 'Apr',
            'May', 'Jun', 'Jul', 'Aug',
            'Sep', 'Oct', 'Nov', 'Dec'
        ];

        const yearMonth = value => {
            if (!value) return null;
            const date = new Date(value);
            if (!Number.isFinite(date.getTime())) return null;
            const malaysia = new Date(date.getTime() + 8 * 60 * 60 * 1000);
            return [malaysia.getUTCFullYear(), malaysia.getUTCMonth()];
        };
        const currentYear = yearMonth(new Date())[0];
        const buckets = {};
        const ensureYear = year => buckets[year] ||= months.map(month => ({
            month, foodListed: 0, foodClaimed: 0, providers: new Set(), receivers: new Set()
        }));
        ensureYear(currentYear);
        for (const listing of listings) {
            const date = yearMonth(listing.created_at);
            if (!date) continue;
            const bucket = ensureYear(date[0])[date[1]];
            bucket.foodListed++;
            if (listing.host_uid) bucket.providers.add(listing.host_uid);
        }
        for (const claim of claims) {
            const claimed = yearMonth(claim.claimed_at);
            if (claimed && claim.user_uid) ensureYear(claimed[0])[claimed[1]].receivers.add(claim.user_uid);
            const picked = yearMonth(claim.checkin_at);
            if (picked && claim.checked_in === true && claim.status === 'completed') ensureYear(picked[0])[picked[1]].foodClaimed++;
        }
        const byYear = Object.fromEntries(Object.entries(buckets).map(([year, rows]) => [year, rows.map(row => ({
            month: row.month, foodListed: row.foodListed, foodClaimed: row.foodClaimed,
            activeProviders: row.providers.size, activeReceivers: row.receivers.size
        }))]));
        const monthlyActivity = byYear[currentYear];

        return res.status(200).json({
            stats: {
                totalUsers: users.length,
                totalProviders: users.filter((user) => (user.sub_roles || []).includes('provider')).length,
                totalReceivers: users.filter((user) => (user.sub_roles || []).includes('receiver')).length,
                totalClaims: claims.length,
                totalRestrictedUsers: users.filter((user) => user.is_restricted === true).length
            },
            users: userRecords,
            monthlyActivity,
            monthlyActivityByYear: byYear
        });
    } catch (error) {
        console.error(
            "Failed to retrieve user records:",
            error
        );
        return res.status(500).json({
            error: "Failed to retrieve user records."
        });
    }
};


exports.handleRestriction = async (req, res) => {
    try {
        const { uid, is_restricted, reason } = req.body;

        if (!uid || typeof is_restricted !== 'boolean') {
            return res.status(400).json({
                error: 'Invalid request.'
            });
        }

        // Validate the reason ONLY when restricting a user.
        if (is_restricted) {
            if (typeof reason !== 'string' || reason.trim().length === 0) {
                return res.status(400).json({
                    error: 'A violation reason is required.'
                });
            }

            const trimmedReason = reason.trim();

            if (trimmedReason.length < 10) {
                return res.status(400).json({
                    error: 'Violation reason must contain at least 10 characters.'
                });
            }

            if (trimmedReason.length > 500) {
                return res.status(400).json({
                    error: 'Violation reason cannot exceed 500 characters.'
                });
            }

            await UserActivityModel.updateUserRestriction(
                uid,
                true,
                trimmedReason
            );
        } else {
            // No reason is required when unrestricting.
            // The model will clear restriction_reason by setting it to null.
            await UserActivityModel.updateUserRestriction(
                uid,
                false,
                null
            );
        }

        return res.status(200).json({
            message: is_restricted
                ? 'User restricted successfully.'
                : 'User unrestricted successfully.'
        });

    } catch (error) {
        console.error("Failed to update user restriction:", error);
        return res.status(500).json({
            error: "Failed to update user restriction."
        });
    }
};


exports.getUserActivityDetails = async (req, res) => {
    try {
        const { userId } = req.params;

        if (!userId) {
            return res.status(400).json({
                error: 'User ID is required.',
            });
        }

        // Fetch the user's profile, food listings, and claims.
        const [user, listings, claims] = await Promise.all([
            UserActivityModel.getUserById(userId),
            UserActivityModel.getUserListings(userId),
            UserActivityModel.getUserClaims(userId),
        ]);

        if (!user) {
            return res.status(404).json({
                error: 'User not found.',
            });
        }

        // Count pickups that are both checked in and completed.
        const successfulPickups = claims.filter(
            (claim) =>
                claim.checked_in === true &&
                claim.status === 'completed'
        ).length;

        const pendingClaims = claims.filter(
            (claim) => claim.status === 'pending'
        ).length;

        return res.status(200).json({
            user: {
                id: user.uid,
                name: user.name,
                email: user.email,
                app_role: user.app_role,
                sub_roles: user.sub_roles || [],
                studentId: user.student_id,
                phoneNumber: user.phone_number,
                createdAt: user.created_at,
                isRestricted: user.is_restricted,
                accountStatus: user.is_restricted
                    ? 'Restricted'
                    : 'Active',
            },

            stats: {
                foodShared: listings.length,
                foodClaimed: claims.length,
                successfulPickups,
                pendingClaims,
            },

            // Data for the provider's Listing History table.
            listings: listings.map((listing) => ({
                id: listing.id,
                eventName: listing.event_name,
                location: listing.pickup_location,
                createdAt: listing.created_at,
                pickupStart: listing.pickup_start,
                pickupEnd: listing.pickup_end,
                status: listing.status,
                paxTotal: listing.pax_total,
                paxRemaining: listing.pax_remaining,
            })),

            // Data for the receiver's Claim History table.
            claims: claims.map((claim) => ({
                id: claim.id,
                eventName:
                    claim.food_listings?.event_name || 'Unknown event',
                location:
                    claim.food_listings?.pickup_location || 'Not specified',
                claimedAt: claim.claimed_at,
                pickupStart: claim.food_listings?.pickup_start || null,
                checkinAt: claim.checkin_at,
                checkedIn: claim.checked_in,
                status: claim.status,
            })),
        });
    } catch (error) {
        console.error('Failed to retrieve user activity details:', error);

        return res.status(500).json({
            error: 'Failed to retrieve user activity details.',
        });
    }
};