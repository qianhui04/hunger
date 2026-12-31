// routes/foodListingsRoutes.js
const express = require('express');
const router = express.Router();
const verifyApprovedAdmin = require('../middleware/verifyApprovedAdmin');
const foodController = require('../controllers/foodController');

router.get('/food-listings', verifyApprovedAdmin, foodController.getAllListings);
router.get('/food-listings/:id', verifyApprovedAdmin, foodController.getListingById);
router.get('/food-listings/:id/claims', verifyApprovedAdmin, foodController.getClaimsByListingId);
router.patch('/food-listings/:id/status', verifyApprovedAdmin, foodController.updateStatus);
router.patch('/food-listings/:id/suspend', verifyApprovedAdmin, foodController.suspendListing);
router.delete('/food-listings/:id', verifyApprovedAdmin, foodController.deleteListing);

module.exports = router;