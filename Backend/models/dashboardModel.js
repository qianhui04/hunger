// models/dashboardModel.js
const supabase = require('../config/supabase'); // Your initialized Supabase configuration

class DashboardModel {
    static async getDashboardData() {

        // 1. Food listing + checked-in claims
        const { data: listings, error: listingsError } = await supabase
            .from('food_listings')
            .select(`
                id,
                event_name,
                created_at,
                food_type,
                pax_total,
                pax_remaining,
                pickup_location,
                host_uid,
                pickup_start,
                pickup_end,
                status,
                claims (
                    id
                )
            `)
            .eq('claims.checked_in', true)
            .eq('claims.status', 'completed');

        if (listingsError) {
            throw new Error(listingsError.message);
        }

        // 2. Totle users registered 
        const { data: users, error: usersError } = await supabase
            .from('users')
            .select(`
                uid,
                sub_roles
            `)

        if (usersError) {
            throw new Error(usersError.message);
        }


        const { count: violatedListings, error: violatedError } = await supabase
            .from('food_listings')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'suspended');

        if (violatedError) {
            throw new Error(violatedError.message);
        }

        return {
            listings: listings || [],
            users: users || [],
            violatedListings: violatedListings || 0
        };
    }
}

module.exports = DashboardModel;