
const AbuseSafetyModel = require('../models/abuseSafetyModel');

exports.getAllTickets = async (req, res) => {
    try {
        const masterTickets = await AbuseSafetyModel.getAllTickets();
        return res.status(200).json(masterTickets);
    } catch (error) {
        console.error('Get All Tickets Error:', error);

        return res.status(500).json({
            success: false,
            code: 'TICKETS_LOAD_FAILED',
            message: 'Unable to retrieve abuse reports.'
        });
    }
};

exports.getTicketDetails = async (req, res) => {
    const id = req.params.id;

    try {
        const ticketDetails = await AbuseSafetyModel.getTicketById(id);
        return res.status(200).json(ticketDetails);
    } catch (error) {
        console.error('Get Ticket Details Error:', error);

        if (error.code === 'PGRST116') {
            return res.status(404).json({
                success: false,
                code: 'TICKET_NOT_FOUND',
                message: 'The abuse ticket could not be found.'
            });
        }

        return res.status(500).json({
            success: false,
            code: 'TICKET_DETAILS_LOAD_FAILED',
            message: 'Unable to retrieve the abuse ticket details.'
        });
    }
};

exports.getTicketStatistics = async (req, res) => {
    try {
        const statistics = await AbuseSafetyModel.getTicketStatistics();
        return res.status(200).json(statistics);
    } catch (error) {
        console.error('Get Ticket Statistics Error:', error);

        return res.status(500).json({
            success: false,
            code: 'STATISTICS_LOAD_FAILED',
            message: 'Unable to retrieve abuse report statistics.'
        });
    }
};

exports.getReportsByMasterTicketId = async (req, res) => {
    const masterTicketId = req.params.id;

    try {
        const reports = await AbuseSafetyModel.getReportsByMasterTicketId(masterTicketId);
        return res.status(200).json(reports);
    } catch (error) {
        console.error('Get Reports By Master Ticket ID Error:', error);

        return res.status(500).json({
            success: false,
            code: 'TICKET_REPORTS_LOAD_FAILED',
            message: 'Unable to retrieve the reports associated with this abuse ticket.'
        });
    }
};

exports.updateTicketStatus = async (req, res) => {
    const id = req.params.id;
    const { status } = req.body;

    try {
        const updatedTicket = await AbuseSafetyModel.updateTicketStatus(id, status);
        return res.status(200).json(updatedTicket);
    } catch (error) {
        console.error('Update Ticket Status Error:', error);

        if (error.code === 'PGRST116') {
            return res.status(404).json({
                success: false,
                code: 'TICKET_NOT_FOUND',
                message: 'The abuse ticket could not be found. It may have already been removed.'
            });
        }

        return res.status(500).json({
            success: false,
            code: 'TICKET_UPDATE_FAILED',
            message: 'Unable to update the abuse ticket status.'
        });
    }
};
