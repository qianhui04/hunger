
const createReportSupabase = require('../config/reportSupabase');

async function reportAdminAuth(req, res, next) {
    try {
        const authorization = req.headers.authorization;

        if (!authorization || !authorization.startsWith('Bearer ')) {
            return res.status(401).json({
                success: false,
                message: 'Authentication required.'
            });
        }

        const accessToken = authorization.split(' ')[1];

        const reportSupabase = createReportSupabase(accessToken);

        // Verify the Supabase access token.
        const {
            data: { user },
            error: authError
        } = await reportSupabase.auth.getUser(accessToken);

        if (authError || !user) {
            return res.status(401).json({
                success: false,
                message: 'Invalid or expired access token.'
            });
        }

        // Verify that the user is an approved admin.
        const { data: profile, error: profileError } =
            await reportSupabase
                .from('admin_profiles')
                .select('id, role, status, name, email')
                .eq('id', user.id)
                .maybeSingle();

        if (profileError) {
            throw profileError;
        }

        if (
            !profile ||
            profile.status !== 'approved' ||
            !['admin', 'super_admin'].includes(profile.role)
        ) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to access reports.'
            });
        }

        req.reportSupabase = reportSupabase;
        req.adminProfile = profile;

        next();

    } catch (error) {
        console.error('Report authentication error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to authenticate report request.'
        });
    }
}

module.exports = reportAdminAuth;
