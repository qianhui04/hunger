// controllers/foodController.js
const FoodListingModel = require('../models/foodListingsModel');

exports.getAllListings = async (req, res) => {
    try {
        const listings = await FoodListingModel.getAll();
        return res.status(200).json(listings);
    } catch (error) {
        console.error("Error fetching listings:", error);
        return res.status(500).json({ error: "Failed to retrieve food listings records." });
    }
};

exports.getListingById = async (req, res) => {
    const startTime = Date.now();

    try {
        const { id } = req.params;

        const listing = await FoodListingModel.getById(id);

        if (!listing) {
            return res.status(404).json({
                error: "Food listing not found."
            });
        }

        return res.status(200).json(listing);

    } catch (error) {
        console.error("Error fetching listing by ID:", error);

        return res.status(500).json({
            error: "Failed to retrieve food listing."
        });
    }
};

exports.updateStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        if (!status) {
            return res.status(400).json({
                error: "Missing updated status field in request body."
            });
        }

        const targetStatus = status.trim();

        if (!['available', 'not_available'].includes(targetStatus)) {
            return res.status(400).json({
                error: "Invalid listing status."
            });
        }

        // Unhide validation
        if (targetStatus === 'available') {
            const listing =
                await FoodListingModel.getListingForStatusUpdate(id);

            if (!listing) {
                return res.status(404).json({
                    error: "Food listing not found."
                });
            }

            const pickupEndTime =
                new Date(listing.pickup_end).getTime();

            const currentTime = Date.now();

            const paxRemaining = listing.pax_remaining;

            if (pickupEndTime <= currentTime) {
                return res.status(403).json({
                    error: "This listing cannot be unhidden because the pickup period has ended."
                });
            }

            if (paxRemaining <= 0) {
                return res.status(403).json({
                    error: "This listing cannot be unhidden because all portions have been claimed."
                });
            }
        }

        // Apply status change
        const data =
            await FoodListingModel.updateStatus(
                id,
                targetStatus
            );

        return res.status(200).json({
            message: "Listing visibility updated successfully.",
            data
        });

    } catch (error) {
        console.error(
            "Failed to update listing status:",
            error
        );

        return res.status(500).json({
            error: "Failed to update listing status."
        });
    }
};

exports.suspendListing = async (req, res) => {
    try {
        const { id } = req.params;

        const data = await FoodListingModel.suspendListing(id);

        return res.status(200).json({
            message: "Food listing suspended successfully.",
            data
        });

    } catch (error) {
        console.error("Failed to suspend listing:", error);

        return res.status(500).json({
            error: "Failed to suspend listing.",
            details: error.message,
            code: error.code,
            hint: error.hint,
            detailsFromDatabase: error.details
        });
    }
};

exports.getClaimsByListingId = async (req, res) => {
    try {
        const { id } = req.params;

        const claims =
            await FoodListingModel.getClaimsByListingId(id);

        return res.status(200).json({
            claims,
            totalClaims: claims.length
        });

    } catch (error) {
        console.error("Error fetching listing claims:", error);

        return res.status(500).json({
            error: "Failed to retrieve listing claims."
        });
    }
};

exports.deleteListing = async (req, res) => {
    try {
        const { id } = req.params;
        await FoodListingModel.delete(id);

        return res.status(200).json({ message: "Listing permanently expunged from the system database." });
    } catch (error) {
        console.error("Critical failure during deletion routine:", error);
        return res.status(500).json({ error: "Could not safely process deletion event." });
    }
};