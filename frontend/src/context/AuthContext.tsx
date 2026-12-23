
import { createContext, useContext, useEffect, useState } from "react";
import {
    supabase,
    clearRememberMePreference
} from "../lib/supabaseClient";

export interface CustomUser {
    id: string;
    email: string;
    name?: string;
    role: 'super_admin' | 'admin';
    status: 'pending' | 'approved' | 'rejected';
    invitationCompletedAt: string | null;
}

interface AuthContextType {
    user: CustomUser | null;
    loading: boolean;
    logout: () => Promise<void>;
    refreshUser: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<CustomUser | null>(null);
    const [loading, setLoading] = useState(true);

    // 1. Fetch administrator profile from Supabase
    const fetchUserProfile = async (authUser: any): Promise<CustomUser | null> => {
        const { data, error } = await supabase
            .from('admin_profiles')
            .select('*')
            .eq('id', authUser.id)
            .maybeSingle();

        // Do not treat database/network errors as missing profiles
        if (error) {
            throw error;
        }

        if (!data) {
            return null;
        }

        return {
            id: data.id,
            email: data.email,
            name: data.name,
            role: data.role as 'admin' | 'super_admin',
            status: data.status as 'pending' | 'approved' | 'rejected',
            invitationCompletedAt: data.invitation_completed_at ?? null,
        };
    };

    // 2. Verify administrator authorization
    const handleProfileAuthorization = async (
        profile: CustomUser | null
    ): Promise<boolean> => {

        const isAuthorized =
            profile !== null &&
            profile.status === 'approved' &&
            (profile.role === 'admin' || profile.role === 'super_admin');

        if (!isAuthorized) {
            setUser(null);

            if (profile?.status === 'pending') {
                alert(
                    "Access Pending: Your registration application is awaiting Super Admin verification."
                );
            } else if (profile?.status === 'rejected') {
                alert(
                    "Access Denied: Your admin application access has been rejected."
                );
            } else {
                alert(
                    "Access Denied: No authorized administrator profile was found."
                );
            }

            // Sign out users who are not authorized
            const { error } = await supabase.auth.signOut({
                scope: 'local',
            });

            if (error) {
                console.error('Failed to sign out unauthorized user:', error);
            }

            return false;
        }

        setUser(profile);
        return true;
    };

    // 3. Refresh authenticated user and authorization status
    const refreshUser = async (): Promise<boolean> => {
        const { data: { session }, error } = await supabase.auth.getSession();

        if (error) {
            throw error;
        }

        if (!session?.user) {
            setUser(null);
            return false;
        }

        const profile = await fetchUserProfile(session.user);

        return handleProfileAuthorization(profile);
    };

    // 4. Logout
    const logout = async (): Promise<void> => {
        const { error } = await supabase.auth.signOut({
            scope: 'local',
        });

        if (error) {
            console.error("Logout failed:", error);
            throw error;
        }

        clearRememberMePreference();
        setUser(null);
    };

    // 5. Initialize authentication when the application loads
    useEffect(() => {
        let mounted = true;

        const initializeAuth = async () => {
            try {
                const { data: { session }, error } = await supabase.auth.getSession();

                if (error) {
                    throw error;
                }

                if (session?.user) {
                    const profile = await fetchUserProfile(session.user);

                    if (mounted) {
                        await handleProfileAuthorization(profile);
                    }
                } else {
                    setUser(null);
                }

            } catch (err) {
                console.error("Auth initialization error:", err);
            } finally {
                if (mounted) {
                    setLoading(false);
                }
            }
        };

        initializeAuth();

        // Listen for authentication state changes
        const { data: { subscription } } = supabase.auth.onAuthStateChange(
            (event) => {
                if (event === 'SIGNED_OUT') {
                    setUser(null);
                    setLoading(false);
                }
            }
        );

        return () => {
            mounted = false;
            subscription.unsubscribe();
        };
    }, []);

    return (
        <AuthContext.Provider value={{ user, loading, logout, refreshUser }}>
            {!loading && children}
        </AuthContext.Provider>
    );
}

export const useAuth = () => {
    const context = useContext(AuthContext);

    if (!context) {
        throw new Error("useAuth must be used within AuthProvider");
    }

    return context;
};
