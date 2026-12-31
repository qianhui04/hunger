// models/foodListingModel.js
const supabase = require('../config/supabase');

async function readAll(buildQuery) {
    const rows = [];
    const size = 500;
    for (let offset = 0; ; offset += size) {
        const {data,error} = await buildQuery().range(offset,offset+size-1);
        if(error) throw error;
        rows.push(...(data||[]));
        if(!data || data.length<size) return rows;
    }
}
class FoodListingModel {
    /**
     * Fetches all food listings with joined user profile details
     */
    static async getAll() {
        return readAll(() => supabase
            .from('food_listings')
            .select(`
            *,
            users (
                name
            )
        `)
            .is('deleted_at', null)
            .order('created_at', { ascending: false }).order('id', { ascending: true }));
    }

    static async getById(id) {
        const { data, error } = await supabase
            .from('food_listings')
            .select(`
      *,
      users (
        uid,
        name,
        email,
        student_id,
        created_at,
        phone_number,
        lat,
        lng,
        is_restricted,
        restriction_reason
      )
    `)
            .eq('id', id)
            .maybeSingle();

        if (error) throw error;
        return data;
    }

    static async getListingForStatusUpdate(id) {
        const { data, error } = await supabase
            .from('food_listings')
            .select('pickup_end, pax_remaining, status')
            .eq('id', id)
            .is('deleted_at', null)
            .single();

        if (error) throw error;
        return data;
    }

    static async updateStatus(id, status) {
        if (status === 'suspended') {
            throw new Error(
                'Use suspendListing() to suspend a listing.'
            );
        }

        let query = supabase
            .from('food_listings')
            .update({ status })
            .eq('id', id)
            .neq('status', 'suspended')
            .is('deleted_at', null);
        if (status === 'available') query = query.gt('pickup_end', new Date().toISOString()).gt('pax_remaining', 0);
        const {data,error} = await query.select();

        if (error) throw error;

        if (!data || data.length === 0) {
            return null;
        }

        return data;
    }

    static async suspendListing(id) {
        const { data, error } = await supabase.rpc(
            'suspend_listing_and_resolve_ticket',
            {
                p_listing_id: id
            }
        );

        if (error) throw error;

        return data;
    }

    static async getClaimsByListingId(listingId) {
        return readAll(() => supabase
            .from('claims')
            .select(`
            id,
            user_uid,
            claimed_at,
            checked_in,
            checkin_at,
            status,
            users (
                uid,
                name,
                email,
                student_id,
                phone_number
            )
        `)
            .eq('listing_id', listingId)
            .order('claimed_at', { ascending: false });

        if (error) throw error;

        return data || [];
    }

    static async delete(id) {
        const listing = await this.getListingForStatusUpdate(id);
        if (!listing) return false;
        const { data, error } = await supabase
            .from('food_listings')
            .update({
                status: listing.status === 'suspended' ? 'suspended' : 'not_available',
                deleted_at: new Date().toISOString()
            })
            .eq('id', id)
            .is('deleted_at', null)
            .eq('status', listing.status)
            .select('id')
            .maybeSingle();

        if (error) throw error;

        if (!data) {
            return false;
        }

        return true;
    }
}

module.exports = FoodListingModel;