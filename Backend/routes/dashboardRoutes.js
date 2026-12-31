const express = require('express');
const router = express.Router();
const verifyApprovedAdmin = require('../middleware/verifyApprovedAdmin');
const dashboardController = require('../controllers/dashboardController');

router.get('/dashboard-metrics', verifyApprovedAdmin, dashboardController.getMainOverviewMetrics);

module.exports = router;