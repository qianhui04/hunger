const AIService = require('../services/aiService');
const AIModel = require('../models/aiModel');

exports.handleNewAbuseReport = async (req, res) => {
    try {
        // 1. Verify webhook secret
        const webhookSecret = req.headers['x-webhook-secret'];

        if (!process.env.SUPABASE_WEBHOOK_SECRET || !webhookSecret || webhookSecret !== process.env.SUPABASE_WEBHOOK_SECRET) {
            return res.status(401).json({
                message: 'Unauthorized webhook request.'
            });
        }

        // 2. Get webhook payload
        const { type, table, record } = req.body;

        // 3. Validate webhook event
        if (type !== 'INSERT' || table !== 'abuse_reports') {
            return res.status(400).json({
                message: 'Invalid webhook event.'
            });
        }

        // 4. Get Master Ticket ID
        const masterTicketId = record?.master_ticket_id;

        if (!masterTicketId) {
            return res.status(400).json({
                message: 'Master Ticket ID is missing.'
            });
        }

        // 5. Trigger AI analysis
        const result = await AIService.analyzeMasterTicket(masterTicketId);

        return res.status(200).json({
            message: 'AI analysis completed successfully.',
            masterTicketId,
            result
        });

    } catch (error) {
        if (error.code === 'ANALYSIS_BUSY') return res.status(200).json({ message: 'Analysis skipped: already running or unavailable.' });
        console.error('AI Analysis Error:', error.message);

        return res.status(500).json({
            message: 'AI analysis failed.',
            error: error.message
        });
    }
};

exports.handleManualAnalysis = async (req, res) => {
    try {
        const { ticketId } = req.params;

        if (!ticketId) {
            return res.status(400).json({
                success: false,
                code: 'TICKET_ID_REQUIRED',
                message: 'Ticket ID is required.'
            });
        }

        const ticket = await AIModel.getMasterTicketById(ticketId);

        if (!ticket) {
            return res.status(404).json({
                success: false,
                code: 'TICKET_NOT_FOUND',
                message: 'The abuse report could not be found.'
            });
        }

        const result = await AIService.analyzeMasterTicket(ticketId, { manual: true });

        return res.status(200).json({
            success: true,
            message: 'Manual AI analysis completed successfully.',
            ticketId,
            result
        });

    } catch (error) {
        console.error('Manual AI Analysis Error:', error);

        if (error.code === 'ANALYSIS_BUSY') return res.status(409).json({success:false,code:'ANALYSIS_BUSY',message:'Analysis already running or ticket unavailable. Please try again later.'});
        const errorMessage = error.message || '';
        const upstreamStatus = Number(error.status || error.code);

        // Ticket or listing-related errors
        if (errorMessage.includes('Master Ticket not found')) {
            return res.status(404).json({
                success: false,
                code: 'TICKET_NOT_FOUND',
                message: 'The abuse report could not be found.'
            });
        }

        if (errorMessage.includes('Food Listing not found')) {
            return res.status(404).json({
                success: false,
                code: 'LISTING_NOT_FOUND',
                message: 'The reported food listing could not be found. It may have been removed.'
            });
        }

        if (errorMessage.includes('No reports found')) {
            return res.status(404).json({
                success: false,
                code: 'REPORTS_NOT_FOUND',
                message: 'No abuse reports are available for this ticket.'
            });
        }

        // Reports changed while analysis was running
        if (
            errorMessage.includes('New reports arrived') ||
            errorMessage.includes('AI analysis is outdated')
        ) {
            return res.status(409).json({
                success: false,
                code: 'ANALYSIS_OUTDATED',
                message: 'New reports were received during the analysis. Please run the analysis again to include the latest reports.'
            });
        }

        // Temporary Gemini service errors
        if (
            [429, 500, 502, 503, 504, 529].includes(upstreamStatus) ||
            /UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded/i.test(errorMessage)
        ) {
            return res.status(503).json({
                success: false,
                code: 'AI_SERVICE_BUSY',
                message: 'The AI service is temporarily unavailable.'
            });
        }

        if (error.code === 'AI_CONFIGURATION_ERROR') {
            return res.status(500).json({
                success: false,
                code: 'AI_CONFIGURATION_ERROR',
                message: 'The AI service is not configured correctly.'
            });
        }

        if (error.code === 'AI_PROVIDERS_UNAVAILABLE') {
            return res.status(503).json({
                success: false,
                code: 'AI_PROVIDERS_UNAVAILABLE',
                message: 'Both AI providers are temporarily unavailable. Please try again later.'
            });
        }

        // Invalid AI-generated response
        if (
            errorMessage.includes('invalid JSON response') ||
            errorMessage.includes('Invalid AI') ||
            errorMessage.includes('Invalid AI factor scores') ||
            errorMessage.includes('Invalid AI behavioural tag') ||
            errorMessage.includes('Invalid AI analysis structure') ||
            errorMessage.includes('Invalid AI confidence')
        ) {
            return res.status(502).json({
                success: false,
                code: 'AI_INVALID_RESPONSE',
                message: 'The AI service returned an invalid analysis result. Please run the analysis again.'
            });
        }

        // Unexpected server or database errors
        return res.status(500).json({
            success: false,
            code: 'INTERNAL_SERVER_ERROR',
            message: 'The AI analysis could not be completed due to a server error.'
        });
    }
};
