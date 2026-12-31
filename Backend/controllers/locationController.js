// controllers/locationController.js
const LocationModel = require('../models/locationModel');

exports.getLocationAnalytics = async (req, res) => {
    try {
        const locations = (await LocationModel.getAllLocations()).sort((a, b) => b.fulfillment_rate - a.fulfillment_rate);

        const availableEvent = locations.filter(event => event.status === 'available')
        const offered = locations.reduce((sum,event)=>sum+Number(event.pax_total||0),0);
        const reserved = locations.reduce((sum,event)=>sum+Math.min(Number(event.pax_reserved||0),Number(event.pax_total||0)),0);
        const totalPaxDistributed = locations.reduce((sum,event)=>sum+Number(event.pax_collected||0),0);
        const avgReservationRate = offered ? (100*reserved/offered).toFixed(2) : "0";
        const avgFulfillmentRate = offered ? (100*totalPaxDistributed/offered).toFixed(2) : "0";

        return res.status(200).json({
            locations: locations,
            metrics: {
                availableEvent: availableEvent.length,
                avgReservationRate: avgReservationRate,
                avgFulfillmentRate: avgFulfillmentRate,
                totalPaxDistributed: totalPaxDistributed
            }
        });
    } catch (error) {
        console.error("Locations Controller Pipeline Failure:", error);
        return res.status(500).json({ error: "Internal operational metrics pipeline failure" });
    }
};