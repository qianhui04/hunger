import { supabase } from './supabaseClient';
let sequence = 0;
export function subscribeMonitoring(tables: string[], refresh: () => Promise<void>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active = true, running = false, pending = false;
  const run = async () => {
    if (!active) return;
    if (running) { pending = true; return; }
    running = true;
    try { await refresh(); } catch (error) { console.error('Monitoring refresh failed', error); }
    finally { running = false; if (active && pending) { pending = false; schedule(); } }
  };
  const schedule = () => {
    if (!active) return;
    clearTimeout(timer);
    timer = setTimeout(() => { void run(); }, 500);
  };
  const channel = supabase.channel('monitoring-' + (++sequence));
  for (const table of tables) channel.on('postgres_changes', {event:'*',schema:'public',table}, schedule);
  channel.subscribe(status => { if (status === 'SUBSCRIBED') schedule(); });
  window.addEventListener('focus', schedule);
  return () => { active = false; clearTimeout(timer); window.removeEventListener('focus', schedule); void supabase.removeChannel(channel); };
}
