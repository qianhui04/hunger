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

// Check whether an admin profile already exists for this email.
exports.getAdminProfileByEmail = async (email) => {
    return await supabase
        .from('admin_profiles')
        .select('id, email')
        .eq('email', email)
        .maybeSingle();
};

// Create an approved Super Admin profile.
exports.createSuperAdminProfile = async ({
    id,
    email,
    name,
    studentId
}) => {
    const { data, error } = await supabase
        .from('admin_profiles')
        .insert({
            id,
            email,
            name,
            student_id: studentId,
            role: 'super_admin',
            status: 'approved',
            invitation_completed_at: null
        })
        .select(`
            id,
            email,
            name,
            student_id,
            role,
            status,
            invitation_completed_at,
            created_at
        `)
        .single();

    if (error) throw error;

    return data;
};

// Retrieve all admin applications and accounts.
exports.getAdminApplications = async () => {
    return await supabase
        .from('admin_profiles')
        .select('id, name, email, role, status, created_at, student_id, invitation_completed_at').in('status', ['pending', 'approved', 'rejected'])
        .order('created_at', { ascending: false });
};

// Get an admin account by ID.
exports.getAdminProfileById = async (id) => {
    return await supabase
        .from('admin_profiles')
        .select('id, name, email, role, status, invitation_completed_at').eq('id', id)
        .maybeSingle();
};

// Count approved Super Admin accounts.
exports.countApprovedSuperAdmins = async () => {
    return await supabase
        .from('admin_profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'super_admin')
        .eq('status', 'approved');
};

// Delete an admin profile.
exports.deleteAdminProfile = async (id) => {
    return await supabase
        .from('admin_profiles')
        .delete()
        .eq('id', id)
        .select('id')
        .maybeSingle();
};

// Check whether an email is already in the Super Admin registry.
exports.getSuperAdminRegistryByEmail = async (email) => {
    return await supabase
        .from('super_admin_registry')
        .select('email')
        .eq('email', email)
        .maybeSingle();
};

// Add an email to the Super Admin registry.
exports.addSuperAdminToRegistry = async (email) => {
    return await supabase
        .from('super_admin_registry')
        .insert({ email: email.toLowerCase() })
        .select('email')
        .single();
};

// Remove an email added by the current invitation process.
exports.removeSuperAdminFromRegistry = async (email) => {
    return await supabase
        .from('super_admin_registry')
        .delete()
        .eq('email', email.toLowerCase());
};