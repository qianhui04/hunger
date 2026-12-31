// models/locationModel.js
const supabase = require('../config/supabase');

class LocationModel {

    static async getAllLocations() {
        const records = [];
        const pageSize = 500;
        for (let offset = 0; ; offset += pageSize) {
            const { data, error } = await supabase
                .from('location_operational_metrics_table')
                .select('id, event_name, location, pax_total, pax_remaining, status, lat, lng, pax_reserved, pax_collected, reservation_rate, fulfillment_rate')
                .order('id', { ascending: true })
                .range(offset, offset + pageSize - 1);
            if (error) throw new Error(error.message);
            records.push(...(data || []));
            if (!data || data.length < pageSize) break;
        }
        return records;
    }

    static async getOperationalMetrics({ search, filter }) {
        let query = supabase
            .from('location_operational_metrics_table')
            .select('id, event_name, location, pax_total, pax_remaining, status, lat, lng, pax_reserved, pax_collected, reservation_rate, fulfillment_rate')
            .not('lat', 'is', null)
            .not('lng', 'is', null);

        // Inject dynamic search conditions
        if (search) {
            query = query.or(`event_name.ilike.%${search}%,location.ilike.%${search}%`);
        }

        // Inject database level threshold filters
        if (filter === 'high') {
            query = query.gte('fulfillment_rate', 70);
        } else if (filter === 'low') {
            query = query.lt('fulfillment_rate', 70);
        }

        // Keep order consistent
        query = query.order('pax_total', { ascending: false });

        const { data: records, error } = await query;

        if (error) throw new Error(error.message);
        return records || [];
    }
}

module.exports = LocationModel;