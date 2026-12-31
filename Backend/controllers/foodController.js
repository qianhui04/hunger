
const FoodListingModel = require('../models/foodListingsModel');

// Standardized error response
const handleError = (res, error, fallbackMessage, statusCode = 500) => {
    console.error(fallbackMessage, error);

    return res.status(statusCode).json({
        success: false,
        error: fallbackMessage
    });
};

// Get all food listings
exports.getAllListings = async (req, res) => {
    try {
        const listings = await FoodListingModel.getAll();

        return res.status(200).json(listings);

    } catch (error) {
        return handleError(
            res,
            error,
            "Failed to retrieve food listings records."
        );
    }
};

// Get food listing by ID
exports.getListingById = async (req, res) => {
    try {
        const { id } = req.params;

        const listing = await FoodListingModel.getById(id);

        if (!listing) {
            return res.status(404).json({
                success: false,
                error: "Food listing not found."
            });
        }

        return res.status(200).json(listing);

    } catch (error) {
        return handleError(
            res,
            error,
            "Failed to retrieve food listing."
        );
    }
};

// Update food listing visibility
exports.updateStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        if (typeof status !== 'string' || !status.trim()) {
            return res.status(400).json({
                success: false,
                error: "Missing updated status field in request body."
            });
        }

        const targetStatus = status.trim();

        if (!['available', 'not_available'].includes(targetStatus)) {
            return res.status(400).json({
                success: false,
                error: "Invalid listing status."
            });
        }

        // Unhide validation
        if (targetStatus === 'available') {
            const listing =
                await FoodListingModel.getListingForStatusUpdate(id);

            if (!listing) {
                return res.status(404).json({
                    success: false,
                    error: "Food listing not found."
                });
            }

            const pickupEndTime =
                new Date(listing.pickup_end).getTime();

            const currentTime = Date.now();
            const paxRemaining = listing.pax_remaining;

            if (!Number.isFinite(pickupEndTime) || pickupEndTime <= currentTime) {
                return res.status(403).json({
                    success: false,
                    error: "This listing cannot be unhidden because the pickup period has ended."
                });
            }

            if (paxRemaining <= 0) {
                return res.status(403).json({
                    success: false,
                    error: "This listing cannot be unhidden because all portions have been claimed."
                });
            }
        }

        // Apply status change
        const data = await FoodListingModel.updateStatus(
            id,
            targetStatus
        );

        if (!data) return res.status(409).json({success:false,error:'Listing is deleted, suspended, unavailable or no longer eligible for this change.'});
        return res.status(200).json({
            success: true,
            message: "Listing visibility updated successfully.",
            data
        });

    } catch (error) {
        return handleError(
            res,
            error,
            "Failed to update listing status."
        );
    }
};

// Suspend food listing
exports.suspendListing = async (req, res) => {
    try {
        const { id } = req.params;

        const listing = await FoodListingModel.getListingForStatusUpdate(id);
        if (!listing) return res.status(404).json({success:false,error:'Food listing not found or deleted.'});
        const data = await FoodListingModel.suspendListing(id);

        return res.status(200).json({
            success: true,
            message: "Food listing suspended successfully.",
            data
        });

    } catch (error) {
        console.error("Failed to suspend listing:", error);

        const errorMessage =
            error?.message || "Failed to suspend listing.";

        // Known business-rule failures
        if (errorMessage.includes("No unresolved abuse ticket found")) {
            return res.status(400).json({
                success: false,
                error: "Unable to suspend this listing because no unresolved abuse ticket was found.",
                suggestion: "Please raise an abuse report ticket if you wish to proceed with suspension."
            });
        }

        if (errorMessage.includes("Listing not found or already suspended")) {
            return res.status(400).json({
                success: false,
                error: errorMessage,
                suggestion: "Please check the listing status before trying again."
            });
        }

        // Unexpected database/server errors
        return res.status(500).json({
            success: false,
            error: "An unexpected error occurred while suspending this listing. Please try again later."
        });
    }
};

// Get claims for a food listing
exports.getClaimsByListingId = async (req, res) => {
    try {
        const { id } = req.params;

        const claims =
            await FoodListingModel.getClaimsByListingId(id);

        return res.status(200).json({
            success: true,
            claims,
            totalClaims: claims.length
        });

    } catch (error) {
        return handleError(
            res,
            error,
            "Failed to retrieve listing claims."
        );
    }
};

// Delete food listing
exports.deleteListing = async (req, res) => {
    try {
        const { id } = req.params;

        const deleted = await FoodListingModel.delete(id);
        if (!deleted) return res.status(409).json({success:false,error:'Listing not found, already deleted or changed. Refresh and try again.'});

        return res.status(200).json({
            success: true,
            message: "Food listing removed. Historical records are retained."
        });

    } catch (error) {
        return handleError(
            res,
            error,
            "Could not safely process deletion event."
        );
    }
};
