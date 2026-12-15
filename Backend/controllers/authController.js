// controllers/authController.js
const AuthModel = require('../models/authModel');
const supabase = require('../config/supabase');
const { createClient } = require('@supabase/supabase-js');

const registrationAuth = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_ANON_KEY,
    {
        auth: {
            autoRefreshToken: false,
            persistSession: false,
            detectSessionInUrl: false
        }
    }
);

exports.getRootStatus = (req, res) => {
    return res.status(200).json({ message: "FYP Dashboard Food Rescue Backend is active." });
};


exports.register = async (req, res) => {
    try {
        const { name, email, studentId, password } = req.body;

        // 1. Validate required fields
        if (
            typeof name !== 'string' ||
            typeof email !== 'string' ||
            typeof studentId !== 'string' ||
            typeof password !== 'string' ||
            !name.trim() ||
            !email.trim() ||
            !studentId.trim() ||
            !password
        ) {
            return res.status(400).json({
                error: "Please fill in all required fields."
            });
        }

        const normalizedEmail = email.toLowerCase().trim();

        // 2. Validate UM email domain
        if (
            !normalizedEmail.endsWith('@um.edu.my') &&
            !normalizedEmail.endsWith('@siswa.um.edu.my')
        ) {
            return res.status(403).json({
                error: "Please use your official UM email address (@um.edu.my OR @siswa.um.edu.my)."
            });
        }

        // 3. Validate password strength
        const passwordRegex = /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z]).{8,}$/;

        if (!passwordRegex.test(password)) {
            return res.status(400).json({
                error: "Password must be at least 8 characters long, containing at least one uppercase letter, one lowercase letter, and one number."
            });
        }

        // 4. Create Supabase Auth account and send confirmation email
        const { data: authData, error: authError } =
            await registrationAuth.auth.signUp({
                email: normalizedEmail,
                password: password,
                options: {
                    emailRedirectTo:
                        `${process.env.FRONTEND_URL}/login?emailVerified=true`
                }
            });

        if (authError) {
            return res.status(400).json({
                error: authError.message
            });
        }

        if (!authData?.user) {
            return res.status(500).json({
                error: "Unable to create user account."
            });
        }

        const newUserId = authData.user.id;

        // 5. Create admin profile
        try {
            await AuthModel.registerAdminAccount({
                id: newUserId,
                email: normalizedEmail,
                name: name.trim(),
                studentId: studentId.trim()
            });

        } catch (profileError) {
            console.error("ADMIN PROFILE INSERT FAILED:", profileError);

            // Roll back Auth account if profile creation fails
            const { error: rollbackError } =
                await supabase.auth.admin.deleteUser(newUserId);

            if (rollbackError) {
                console.error("Registration rollback failed:", rollbackError);
            }

            throw profileError;
        }

        // 6. Return registration response
        return res.status(201).json({
            message: "Registration submitted successfully! Please check your UM email and click the confirmation link to verify your email address. Your account will remain pending until Super Admin approval.",
            uid: newUserId
        });

    } catch (error) {
        console.error("Registration Pipeline Error:", error);

        return res.status(500).json({
            error: "An error occurred during registration. Please try again."
        });
    }
};

exports.handleAuthActionRedirect = (req, res) => {
    // 1. Extract security tokens generated out of the action click query string
    const { mode, oobCode, apiKey } = req.query;

    // 2. If a password reset is requested, bounce straight to the Vite client engine
    if (mode === 'resetPassword' && oobCode) {
        return res.redirect(`http://localhost:5173/reset-password?oobCode=${oobCode}&apiKey=${apiKey}`);
    }

    return res.status(400).send("Invalid or expired authentication action parameters.");
};

exports.forgotPassword = async (req, res) => {
    try {
        const { email } = req.body;

        // Structural Email Format Expression Validation
        if (!email || !/\S+@\S+\.\S+/.test(email)) {
            return res.status(400).json({ error: "Invalid email syntax format provided." });
        }

        const normalizedEmail = email.toLowerCase().trim();

        // Structural Campus Domain Isolation Boundary Check
        if (!normalizedEmail.endsWith('@um.edu.my') && !normalizedEmail.endsWith('@siswa.um.edu.my')) {
            return res.status(403).json({
                error: "Access Denied. You must use an official UM email address (@um.edu.my or @siswa.um.edu.my)"
            });
        }

        // Check if an admin profile exists matching this address
        const adminProfile = await AuthModel.findAdminByEmail(normalizedEmail);

        // Security Protocol Option Flow: Return a generic response to prevent user enumeration
        if (!adminProfile) {
            return res.status(200).json({ message: "If the email is registered, a reset link has been sent." });
        }

        // Trigger secure lifecycle recovery token link generation
        await AuthModel.generateRecoveryLink(normalizedEmail);

        return res.status(200).json({ message: "If the email is registered, a reset link has been sent." });

    } catch (error) {
        console.error("Exception Flow - Forgot Password Pipeline Interrupted:", error);
        return res.status(500).json({ error: "Database Connection / Query Failure. Operation stopped." });
    }
};

exports.resetPassword = async (req, res) => {
    try {
        const { token, newPassword } = req.body;

        if (!token || !newPassword || newPassword.length < 8) {
            return res.status(400).json({ error: "Missing verification criteria parameters or password too short (min 8 characters)." });
        }

        // Exchange incoming token hash for an authenticated user session
        const { data: sessionData, error: sessionError } = await AuthModel.verifyRecoveryToken(token);

        if (sessionError) {
            return res.status(410).json({
                error: "Reset Link Expired or invalid token. Please request a new password reset link."
            });
        }

        // Overwrite user row matching target user UUID
        const targetUserUid = sessionData.user.id;
        await AuthModel.updateUserPassword(targetUserUid, newPassword);

        return res.status(200).json({ message: "Password updated successfully." });

    } catch (error) {
        console.error("Exception Flow - Critical Reset Pipeline Interrupted:", error);
        return res.status(500).json({ error: "Database Connection / Query Failure during core mutation execution." });
    }
};