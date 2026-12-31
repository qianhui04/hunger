import { supabase } from './supabaseClient';

export async function authFetch(
    input: string | URL,
    init: RequestInit = {}
): Promise<Response> {
    const { data: { session }, error } = await supabase.auth.getSession();

    if (error || !session?.access_token) {
        throw new Error('Your session has expired. Please log in again.');
    }

    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${session.access_token}`);

    return fetch(input, { ...init, headers });
}
