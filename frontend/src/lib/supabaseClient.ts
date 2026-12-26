import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

const AUTH_STORAGE_KEY = 'zero-hunger-um-auth-token';
const REMEMBER_ME_KEY = 'zero-hunger-um-remember-me';

// Select storage according to the user's Remember Me preference.
const getAuthStorage = () => {
    if (typeof window === 'undefined') {
        throw new Error('Browser storage is unavailable.');
    }

    const rememberMe = localStorage.getItem(REMEMBER_ME_KEY) === 'true';

    return rememberMe ? localStorage : sessionStorage;
};

// Supabase custom storage adapter
const customAuthStorage = {
    getItem: async (key: string) => {
        return getAuthStorage().getItem(key);
    },

    setItem: async (key: string, value: string) => {
        getAuthStorage().setItem(key, value);
    },

    removeItem: async (key: string) => {
        // Remove the session from both storages to prevent stale sessions.
        localStorage.removeItem(key);
        sessionStorage.removeItem(key);
    },
};

// Set Remember Me preference before authentication.
export const setRememberMePreference = (rememberMe: boolean) => {
    localStorage.setItem(REMEMBER_ME_KEY, String(rememberMe));
};

// Clear the saved preference after logout.
export const clearRememberMePreference = () => {
    localStorage.removeItem(REMEMBER_ME_KEY);
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'implicit',
        storageKey: AUTH_STORAGE_KEY,
        storage: customAuthStorage,
    },
});

export const getAuthenticatedSupabase = async () => {
    try {
        const authenticatedSupabase = createClient(
            supabaseUrl,
            supabaseAnonKey,
        );

        return authenticatedSupabase;
    } catch (error) {
        console.error(
            'Critical failure during token exchange with Firebase Auth service:',
            error
        );

        throw new Error(
            'Unable to retrieve Firebase authentication token. Please ensure you are logged in and try again.'
        );
    }
};

export const invitationSupabase = createClient(
    supabaseUrl,
    supabaseAnonKey,
    {
        auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: false,
            flowType: 'implicit',
            storageKey: 'zero-hunger-um-invitation-auth-token',
            storage: localStorage,
        },
    }
);