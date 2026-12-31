
const express = require('express');
const router = express.Router();

const reportController = require('../controllers/reportController');
const reportAdminAuth = require('../middleware/reportAdminAuth');
const buildReportInsights = require('../services/reportInsights');

// All report routes require an approved Supabase admin.
router.use('/reports', reportAdminAuth);

// =====================================================
// GET /reports
// Generate report data (does not save history).
// =====================================================
router.get('/reports', async (req, res) => {
    try {
        const { type = 'summary', startDate, endDate } = req.query;

        const params = { startDate, endDate };
        const db = req.reportSupabase;

        let data;

        switch (type) {
            case 'summary':
                data = await reportController.getOverallSummary(params, db);
                break;

            case 'food-listings':
                data = await reportController.getFoodListingsReport(params, db);
                break;

            case 'user-activity':
                data = await reportController.getUserActivityReport(params, db);
                break;

            case 'location-activity':
                data = await reportController.getLocationActivityReport(params, db);
                break;

            case 'waste-reduction':
                data = await reportController.getWasteReductionReport(params, db);
                break;

            default:
                return res.status(400).json({
                    success: false,
                    message: `Invalid report type: ${type}`
                });
        }

        return res.status(200).json({
            success: true,
            reportType: type,
            data: { ...data, ...buildReportInsights(type, data), generatedBy: req.adminProfile.name || req.adminProfile.email || 'Administrator' }
        });

    } catch (error) {
        console.error('Error generating report:', error);

        return res.status(500).json({
            success: false,
            message: 'Server error fetching report data'
        });
    }
});

// =====================================================
// POST /reports/history
// Save generated report snapshot.
// =====================================================
router.post('/reports/history', async (req, res) => {
    try {
        const {
            reportType,
            startDate,
            endDate,
            format,
            reportData
        } = req.body;

        const validTypes = [
            'summary',
            'food-listings',
            'user-activity',
            'location-activity',
            'waste-reduction'
        ];

        if (
            !validTypes.includes(reportType) ||
            !startDate ||
            !endDate ||
            !['pdf', 'csv'].includes(format) ||
            !reportData ||
            typeof reportData !== 'object' ||
            Array.isArray(reportData) ||
            startDate > endDate
        ) {
            return res.status(400).json({
                success: false,
                message: 'Invalid report history data.'
            });
        }

        const { data, error } = await req.reportSupabase
            .from('report_history')
            .insert({
                report_type: reportType,
                start_date: startDate,
                end_date: endDate,
                format,
                report_data: reportData,
                generated_by: req.adminProfile.id
            })
            .select()
            .single();

        if (error) throw error;

        return res.status(201).json({
            success: true,
            message: 'Report history saved successfully.',
            data
        });

    } catch (error) {
        console.error('Error saving report history:', error);

        return res.status(500).json({
            success: false,
            message: 'Failed to save report history.'
        });
    }
});

// =====================================================
// GET /reports/history
// Retrieve reports from the past 30 days, max 50.
// =====================================================
router.get('/reports/history', async (req, res) => {
    try {
        const cutoff = new Date(
            Date.now() - 30 * 24 * 60 * 60 * 1000
        ).toISOString();

        const { data, error } = await req.reportSupabase
            .from('report_history')
            .select(`
                id,
                report_type,
                start_date,
                end_date,
                format,
                generated_by,
                generated_by_name,
                generated_by_email,
                generated_at
            `)
            .gte('generated_at', cutoff)
            .order('generated_at', { ascending: false })
            .limit(50);

        if (error) throw error;

        return res.status(200).json({
            success: true,
            data: data || []
        });

    } catch (error) {
        console.error('Error fetching report history:', error);

        return res.status(500).json({
            success: false,
            message: 'Failed to fetch report history.'
        });
    }
});

// =====================================================
// GET /reports/history/:id
// Retrieve one saved report snapshot for preview.
// =====================================================
router.get('/reports/history/:id', async (req, res) => {
    try {
        const { data, error } = await req.reportSupabase
            .from('report_history')
            .select('*')
            .eq('id', req.params.id)
            .maybeSingle();

        if (error) throw error;

        if (!data) {
            return res.status(404).json({
                success: false,
                message: 'Report not found.'
            });
        }

        return res.status(200).json({
            success: true,
            data
        });

    } catch (error) {
        console.error('Error fetching historical report:', error);

        return res.status(500).json({
            success: false,
            message: 'Failed to fetch historical report.'
        });
    }
});

module.exports = router;
