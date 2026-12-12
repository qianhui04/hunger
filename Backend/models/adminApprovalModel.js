const supabase = require('../config/supabase');

exports.getAdminRequestById = async (id) => {
    return await supabase
        .from('admin_profiles')
        .select('id, name, email, status')
        .eq('id', id)
        .maybeSingle();
};

exports.getReviewerById = async (id) => {
    return await supabase
        .from('admin_profiles')
        .select('id, role, status')
        .eq('id', id)
        .maybeSingle();
};

exports.updateAdminRequestStatus = async (id, decision) => {
    return await supabase
        .from('admin_profiles')
        .update({ status: decision })
        .eq('id', id)
        .eq('status', 'pending')
        .select('id, status');
};