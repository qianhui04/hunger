import { useState, useEffect, useRef } from 'react';
import { Calendar } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';

export type TrendRow = { month: string; foodListed: number; foodClaimed: number; activeProviders: number; activeReceivers: number };
export type TrendByYear = Record<string, TrendRow[]>;
export function MonthlyActivityChart({ activityByYear, mode, loading = false, error = false }: { activityByYear: TrendByYear; mode: 'users' | 'food'; loading?: boolean; error?: boolean }) {
  const currentYear = String(new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCFullYear());
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [yearPickerOpen, setYearPickerOpen] = useState(false);
  const yearPickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!yearPickerOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (!yearPickerRef.current?.contains(event.target as Node)) setYearPickerOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setYearPickerOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [yearPickerOpen]);
  const years = Array.from(new Set([currentYear, ...Object.keys(activityByYear)])).sort((a,b) => Number(b)-Number(a));
  const displayedYear = years.includes(selectedYear) ? selectedYear : currentYear;
  const rows = activityByYear[displayedYear] ?? ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].map(month => ({month,foodListed:0,foodClaimed:0,activeProviders:0,activeReceivers:0}));
  return (
      <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
          <h2 className="text-lg font-semibold text-[#212121]">{mode === 'users' ? 'Monthly User Activity Trend' : 'Monthly Food Sharing Trend'}</h2>
          <div className="relative" ref={yearPickerRef}>
            <button type="button" onClick={() => setYearPickerOpen(open => !open)}
              className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-[#2E7D32] transition-colors"
              aria-label="Select activity year" aria-expanded={yearPickerOpen}>
              <Calendar size={17} />
              <span>{displayedYear}</span>
            </button>
            {yearPickerOpen && (
              <div className="absolute right-0 top-full mt-2 z-50 w-[200px] rounded-xl border border-gray-200 bg-white p-2 shadow-lg">
                <div className="grid grid-cols-3 gap-1 max-h-[116px] overflow-y-auto">
                  {years.map(year => (
                    <button key={year} type="button" aria-pressed={year === displayedYear}
                      onClick={() => { setSelectedYear(year); setYearPickerOpen(false); }}
                      className={`rounded-md px-2 py-2 text-sm font-medium transition-colors ${year === displayedYear ? 'bg-[#2E7D32] text-white' : 'text-gray-700 hover:bg-green-50 hover:text-[#2E7D32]'}`}>
                      {year}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="h-[240px]">
        {loading ? (
          <div role="status" aria-label="Loading monthly activity" className="h-full animate-pulse rounded-lg bg-gray-100" />
        ) : error && !Object.keys(activityByYear).length ? (
          <div className="flex h-full items-center justify-center text-sm text-gray-500">Unable to load monthly activity.</div>
        ) : rows.every(row => mode === 'users' ? !row.activeProviders && !row.activeReceivers : !row.foodListed && !row.foodClaimed) ? (
          <div className="flex h-full items-center justify-center text-sm text-gray-400">No activity recorded for this year</div>
        ) : (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows}>
            <CartesianGrid strokeDasharray="3 3" stroke="#F1F8E9" />
            <XAxis dataKey="month" stroke="#9E9E9E" />
            <YAxis stroke="#9E9E9E" allowDecimals={false} />
            <Tooltip
              contentStyle={{ backgroundColor: 'white', border: '1px solid #E0E0E0', borderRadius: '8px' }}
            />
            <Legend />
            <Bar dataKey={mode === "users" ? "activeProviders" : "foodListed"} fill="#2E7D32" radius={[8, 8, 0, 0]} name={mode === "users" ? "Active Providers" : "Food Listings"} />
            <Bar dataKey={mode === "users" ? "activeReceivers" : "foodClaimed"} fill="#66BB6A" radius={[8, 8, 0, 0]} name={mode === "users" ? "Active Receivers" : "Successful Pickups"} />
          </BarChart>
        </ResponsiveContainer>
        )}
        </div>
      </div>
  );
}
