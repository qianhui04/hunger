const supabase = require('../config/supabase');

exports.getAdminRequestById = async (id) => {
    return await supabase
        .from('admin_profiles')
        .select('id, name, email, status, role')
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

// Approve as Admin or Super Admin, or reject.
// Only pending applications can be processed.
exports.updateAdminRequestDecision = async (id, decision, role) => {
    return await supabase
        .from('admin_profiles')
        .update({
            status: decision,
            role: decision === 'approved' ? role : 'admin'
        })
        .eq('id', id)
        .eq('status', 'pending')
        .select('id, name, email, status, role')
        .maybeSingle();
};

// Reopen a previously rejected application.
exports.reopenAdminRequest = async (id) => {
    return await supabase
        .from('admin_profiles')
        .update({ status: 'pending' })
        .eq('id', id)
        .eq('status', 'rejected')
        .select('id, name, email, status, role')
        .maybeSingle();
};
