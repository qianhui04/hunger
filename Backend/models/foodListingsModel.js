// models/foodListingModel.js
const supabase = require('../config/supabase');

class FoodListingModel {
    /**
     * Fetches all food listings with joined user profile details
     */
    static async getAll() {
        const { data, error } = await supabase
            .from('food_listings')
            .select(`
            *,
            users (
                name
            )
        `)
            .is('deleted_at', null)
            .order('created_at', { ascending: false });

        if (error) throw error;
        return data || [];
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
            .single();

        if (error) throw error;
        return data;
    }

    static async getListingForStatusUpdate(id) {
        const { data, error } = await supabase
            .from('food_listings')
            .select('pickup_end, pax_remaining')
            .eq('id', id)
            .single();

        if (error) return null;
        return data;
    }

    static async updateStatus(id, status) {
        if (status === 'suspended') {
            throw new Error(
                'Use suspendListing() to suspend a listing.'
            );
        }

        const { data, error } = await supabase
            .from('food_listings')
            .update({ status })
            .eq('id', id)
            .neq('status', 'suspended')
            .select();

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
        const { data, error } = await supabase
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
        const { data, error } = await supabase
            .from('food_listings')
            .update({
                status: 'not_available',
                deleted_at: new Date().toISOString()
            })
            .eq('id', id)
            .is('deleted_at', null)
            .select('id')
            .maybeSingle();

        if (error) throw error;

        if (!data) {
            throw new Error(
                'Food listing not found or has already been deleted.'
            );
        }

        return true;
    }
}

module.exports = FoodListingModel;