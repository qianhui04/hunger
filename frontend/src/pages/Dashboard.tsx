import { subscribeMonitoring } from '../lib/subscribeMonitoring';
import { useRecordPage } from '../lib/useRecordPage';
import { authFetch } from '../lib/authFetch';
import { useState, useEffect, useRef } from 'react';
import { StatCard } from '../components/StatCard';
import { Package, Users, TrendingUp, Calendar, AlertTriangle, RefreshCw, User, Clock, ChevronLeft, ChevronRight } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { useNavigate, useLocation } from 'react-router-dom';
import { formatTime } from '@/utils/dateFormatter';
import CardContainer from '@/components/CardContainer';
import Pagination from '../components/Pagination';

const COLORS = ['#2E7D32', '#66BB6A', '#338A3E', '#98EE99', '#4CAF50'];

const statusStyles = {
  available: { bg: '#E8F5E9', text: '#2E7D32', label: 'Available' },
  not_available: { bg: '#F5F5F5', text: '#9E9E9E', label: 'Not Available' },
  suspended: { bg: '#FFEBEE', text: '#C62828', label: 'Suspended' }
};

interface HeatmapRow {
  day: string;
  '08:00': number | null;
  '12:00': number | null;
  '17:00': number | null;
}

const getLocalDateString = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

const getWeekRangeLabel = (dateString: string) => {
  const selectedDate = new Date(`${dateString}T00:00:00`);

  const start = new Date(selectedDate);
  start.setDate(selectedDate.getDate() - selectedDate.getDay());

  const end = new Date(start);
  end.setDate(start.getDate() + 6);

  const options: Intl.DateTimeFormatOptions = {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  };

  return `${start.toLocaleDateString('en-GB', options)} – ${end.toLocaleDateString('en-GB', options)}`;
};

const formatLocalDate = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const parseLocalDate = (dateString: string) =>
  new Date(`${dateString}T00:00:00`);

const formatDisplayDate = (dateString: string) =>
  parseLocalDate(dateString).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

interface CalendarDatePickerProps {
  selectedDate: string;
  onDateChange: (date: string) => void;
}

function CalendarDatePicker({
  selectedDate,
  onDateChange,
}: CalendarDatePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [viewDate, setViewDate] = useState(() =>
    parseLocalDate(selectedDate)
  );

  const today = new Date();
  const currentYear = today.getFullYear();
  const selected = parseLocalDate(selectedDate);

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();

  const firstDay = new Date(year, month, 1);
  const startingDay = firstDay.getDay();

  // Six rows, Sunday to Saturday
  const calendarDays = Array.from({ length: 42 }, (_, index) =>
    new Date(year, month, index - startingDay + 1)
  );

  const changeMonth = (newMonth: number) => {
    setViewDate(new Date(year, newMonth, 1));
  };

  const changeYear = (newYear: number) => {
    setViewDate(new Date(newYear, month, 1));
  };

  const selectDate = (date: Date) => {
    if (date > today) return;

    onDateChange(formatLocalDate(date));
    setViewDate(date);
    setIsOpen(false);
  };

  return (
    <div className="relative">
      {/* Compact calendar trigger */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-[#2E7D32] transition-colors"
        aria-label="Select dashboard week"
        aria-expanded={isOpen}
      >
        <Calendar size={17} />
        <span>{formatDisplayDate(selectedDate)}</span>
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-2 z-50 w-72 rounded-xl border border-gray-200 bg-white p-4 shadow-lg">
          {/* Month and year selectors */}
          <div className="flex items-center justify-between gap-2 mb-4">
            <button
              type="button"
              onClick={() => setViewDate(new Date(year, month - 1, 1))}
              className="p-1.5 rounded-md hover:bg-gray-100 text-gray-600"
              aria-label="Previous month"
            >
              <ChevronLeft size={18} />
            </button>

            <div className="flex items-center gap-2">
              <select
                value={month}
                onChange={(e) => changeMonth(Number(e.target.value))}
                className="text-sm font-semibold text-gray-700 bg-transparent outline-none cursor-pointer"
                aria-label="Select month"
              >
                {Array.from({ length: 12 }, (_, index) => (
                  <option key={index} value={index}>
                    {new Date(2000, index, 1).toLocaleDateString('en-GB', {
                      month: 'long',
                    })}
                  </option>
                ))}
              </select>

              <select
                value={year}
                onChange={(e) => changeYear(Number(e.target.value))}
                className="text-sm font-semibold text-gray-700 bg-transparent outline-none cursor-pointer"
                aria-label="Select year"
              >
                {Array.from(
                  { length: currentYear - 1899 },
                  (_, index) => currentYear - index
                ).map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setViewDate(new Date(year, month + 1, 1))}
              disabled={
                year > currentYear ||
                (year === currentYear && month >= today.getMonth())
              }
              className="p-1.5 rounded-md hover:bg-gray-100 text-gray-600 disabled:opacity-30 disabled:cursor-not-allowed"
              aria-label="Next month"
            >
              <ChevronRight size={18} />
            </button>
          </div>

          {/* Weekday headings */}
          <div className="grid grid-cols-7 mb-2">
            {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => (
              <div
                key={day}
                className="text-center text-xs font-medium text-gray-400 py-1"
              >
                {day}
              </div>
            ))}
          </div>

          {/* Calendar dates */}
          <div className="grid grid-cols-7 gap-y-1">
            {calendarDays.map((date, index) => {
              const isCurrentMonth = date.getMonth() === month;
              const isSelected =
                formatLocalDate(date) === selectedDate;
              const isToday =
                formatLocalDate(date) === formatLocalDate(today);
              const isFuture = date > today;

              return (
                <button
                  key={index}
                  type="button"
                  disabled={isFuture}
                  onClick={() => selectDate(date)}
                  className={`h-9 w-9 mx-auto rounded-full text-xs transition-colors
                    ${isSelected
                      ? 'bg-[#2E7D32] text-white font-semibold'
                      : isToday
                        ? 'border border-[#2E7D32] text-[#2E7D32]'
                        : isCurrentMonth
                          ? 'text-gray-700 hover:bg-green-50'
                          : 'text-gray-300 hover:bg-gray-50'}
                    ${isFuture ? 'opacity-30 cursor-not-allowed' : ''}
                  `}
                >
                  {date.getDate()}
                </button>
              );
            })}
          </div>

          {/* Today Button */}
          <div className="flex justify-end mt-3 pt-3 border-t border-gray-100">
            <button
              type="button"
              onClick={() => selectDate(today)}
              className="text-sm font-medium text-[#2E7D32] hover:text-[#1B5E20] transition-colors"
            >
              Today
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const wrapLocationName = (name: string, maxChars = 20) => {
  const words = name.split(' ');
  const lines: string[] = [];
  let currentLine = '';

  words.forEach((word) => {
    const testLine = currentLine
      ? `${currentLine} ${word}`
      : word;

    if (testLine.length > maxChars && currentLine) {
      lines.push(currentLine);
      currentLine = word;
    } else {
      currentLine = testLine;
    }
  });

  if (currentLine) {
    lines.push(currentLine);
  }

  return lines;
};

const LocationAxisTick = ({ x, y, payload }: any) => {
  const lines = wrapLocationName(String(payload.value));

  return (
    <text
      x={x - 8}
      y={y}
      textAnchor="end"
      fill="#9E9E9E"
      fontSize={11}
    >
      {lines.map((line, index) => (
        <tspan
          key={index}
          x={x - 8}
          dy={
            index === 0
              ? `${-(lines.length - 1) * 6}px`
              : '12px'
          }
        >
          {line}
        </tspan>
      ))}
    </text>
  );
};

export function Dashboard() {
  const getMatrixCellColor = (value: number) => {
    if (value === 0) {
      return 'bg-slate-50 text-slate-300 border border-slate-200/60';
    }
    if (value >= 85) return 'bg-[#1B5E20] text-white font-extrabold';
    if (value >= 60) return 'bg-[#2E7D32] text-white';
    if (value >= 40) return 'bg-[#66BB6A] text-gray-900';
    return 'bg-[#E8F5E9] text-green-900 border border-green-200/40';
  };

  const [stats, setStats] = useState({
    total_listings: 0,
    pax_distributed: 0,
    food_saved: 0,
    total_users: 0,
    active_listings: 0,
    available_pax: 0,
    expiring_soon: 0,
    expiring_soon_listings: [],
    violated_listings: 0,
  });

  const [chartData, setChartData] = useState<{
    foodTypeDistribution: any[];
    locationActivity: any[];
    weeklyActivity: any[];
  }>({
    foodTypeDistribution: [],
    locationActivity: [],
    weeklyActivity: []
  });

  const [todayListings, setTodayListings] = useState<any[]>([]);
  const [matrixData, setMatrixData] = useState<HeatmapRow[]>([]);
  const [showExpiringListings, setShowExpiringListings] = useState(false);
  const [expiringSoonListings, setExpiringSoonListings] = useState([]);
  const expiringPage = useRecordPage(expiringSoonListings);
  const [selectedWeekDate, setSelectedWeekDate] = useState(
    () => getLocalDateString(new Date())
  );
  const [showAllLocations, setShowAllLocations] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const expiringListingsRef = useRef<HTMLDivElement>(null);

  const [todayListingsPage, setTodayListingsPage] = useState(1);

  const TODAY_LISTINGS_PAGE_SIZE = 10;

  const paginatedTodayListings = todayListings.slice(
    (todayListingsPage - 1) * TODAY_LISTINGS_PAGE_SIZE,
    todayListingsPage * TODAY_LISTINGS_PAGE_SIZE
  );

  useEffect(() => {
    setTodayListingsPage(1);
  }, [todayListings.length]);

  useEffect(() => {
    if (showExpiringListings) {
      requestAnimationFrame(() => {
        expiringListingsRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
        });
      });
    }
  }, [showExpiringListings]);

  const fetchDashboardMetrics = async (background = false) => {
    setError(null);
    try {
      const apiBaseUrl = (
        import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'
      ).replace(/\/$/, '');

      const response = await authFetch(
        `${apiBaseUrl}/api/dashboard-metrics?weekDate=${selectedWeekDate}`
      );
      if (!response.ok) throw new Error('Dashboard data could not be loaded.');

      const data = await response.json();
      setStats(data.stats);
      setChartData(data.chartData);
      setMatrixData(data.matrixData);
      setTodayListings(data.todayListings);
      setExpiringSoonListings(data.stats.expiring_soon_listings ?? []);
    } catch (err: any) {
      console.error('Error loading dashboard:', err);
      if (!background) setError('Failed to load dashboard information. Please refresh the page and try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardMetrics();
    return subscribeMonitoring(["food_listings","claims","users"], () => fetchDashboardMetrics(true));
  }, [location.key, selectedWeekDate]);

  const sortedLocationActivity = [...chartData.locationActivity].sort(
    (a, b) => b.value - a.value
  );

  const displayedLocations = showAllLocations
    ? sortedLocationActivity
    : sortedLocationActivity.slice(0, 8);

  const locationChartHeight = Math.max(
    320,
    displayedLocations.length * 65
  );

  return (
    <div className="min-h-screen bg-gray-50/70">
      <div className="mx-auto w-full max-w-[1600px] space-y-8 p-4 sm:p-6 lg:px-8">

        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl">Dashboard Overview</h1>
            <p className="text-sm leading-6 text-gray-500">Welcome back! Here's what's happening today.</p>
          </div>
          <div className="flex items-center gap-1.5 text-xs sm:text-sm text-gray-400 mt-1 sm:mt-0">
            <Calendar size={14} className="sm:w-4 sm:h-4" />
            <span>{new Date().toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}</span>
          </div>
        </div>

        {/* Error Alert Display */}
        {error && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <AlertTriangle className="h-5 w-5 text-red-500 flex-shrink-0 mt-0.5 sm:mt-0" />
              <div>
                <p className="font-medium text-sm sm:text-base">Error loading data</p>
                <p className="text-xs sm:text-sm opacity-90">{error}</p>
              </div>
            </div>
            <button
              onClick={() => fetchDashboardMetrics()}
              className="flex items-center justify-center gap-2 bg-white text-red-700 px-3 py-1.5 rounded-md border border-red-200 text-xs sm:text-sm font-medium hover:bg-red-100 transition-colors w-full sm:w-auto"
            >
              <RefreshCw size={14} />
              Retry
            </button>
          </div>
        )}

        {/* Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
          <StatCard
            title="Total Food Listings"
            value={loading ? "..." : error ? "—" : stats.total_listings.toString()}
            icon={Package}
            trend='All food listings created'
            color="#2E7D32"
          />
          <StatCard
            title="Total Pax Distributed"
            value={loading ? "..." : error ? "—" : stats.pax_distributed.toLocaleString()}
            icon={User}
            trend='Successful food pickups'
            color="#2E7D32"
          />
          <StatCard
            title="Total Users"
            value={loading ? "..." : error ? "—" : stats.total_users.toString()}
            icon={Users}
            trend='Registered providers and receivers'
            color="#2E7D32"
          />
          <StatCard
            title="Food Saved"
            value={loading ? "..." : error ? "—" : `${stats.food_saved.toLocaleString()} kg`}
            icon={TrendingUp}
            trend='Total weight rescued'
            color="#2E7D32"
          />
          <StatCard
            title="Violated Listings"
            value={loading ? "..." : error ? "—" : stats.violated_listings.toString()}
            icon={AlertTriangle}
            trend='Listings suspended for violations'
            color="#C62828"
          />
        </div>

        {loading ? (
          <div className='text-center py-20 text-sm text-[#9E9E9E] font-medium'>Calculating Cloud Database Metrics...</div>
        ) : (
          <>
            {/* TODAY */}
            <CardContainer title="Today's Overview" description="A quick summary of today's food-sharing activities.">

              <div className="grid grid-cols-1 divide-y divide-gray-200 sm:grid-cols-3 sm:divide-x sm:divide-y-0">

                {/* Active Listings */}
                <div className="px-5 py-4 sm:px-6">
                  <div className="flex items-center justify-between">
                    <div className="w-9 h-9 rounded-lg bg-[#E8F5E9] flex items-center justify-center">
                      <Package size={18} className="text-[#2E7D32]" />
                    </div>
                  </div>

                  <div className="mt-2">
                    <p className="text-sm font-medium text-gray-500">
                      Active Listings
                    </p>

                    <p className="mt-2 text-2xl font-semibold tracking-tight text-gray-900">
                      {loading ? "..." : error ? "—" : stats.active_listings}
                    </p>

                    <p className="mt-1 text-xs text-gray-500">
                      Currently available
                    </p>
                  </div>
                </div>


                {/* Available Pax */}
                <div className="px-5 py-4 sm:px-6">
                  <div className="flex items-center justify-between">
                    <div className="w-9 h-9 rounded-lg bg-[#E8F5E9] flex items-center justify-center">
                      <Users size={18} className="text-[#2E7D32]" />
                    </div>
                  </div>

                  <div className="mt-2">
                    <p className="text-sm font-medium text-gray-500">
                      Available Pax
                    </p>

                    <p className="mt-2 text-2xl font-semibold tracking-tight text-gray-900">
                      {loading ? "..." : error ? "—" : stats.available_pax}
                    </p>

                    <p className="text-xs text-gray-500 mt-1">
                      Portions remaining
                    </p>
                  </div>
                </div>


                {/* Expiring Soon */}
                <div className="px-5 py-4 sm:px-6">
                  <div className="flex items-center justify-between">
                    <div className="w-9 h-9 rounded-lg bg-orange-50 flex items-center justify-center">
                      <Clock size={18} className="text-orange-500" />
                    </div>
                  </div>

                  <div className="mt-2">
                    <p className="text-sm font-medium text-gray-500">
                      Expiring Soon
                    </p>

                    <p className="mt-2 text-2xl font-semibold tracking-tight text-gray-900">
                      {loading ? "..." : error ? "—" : stats.expiring_soon}
                    </p>

                    <p className="text-xs text-orange-500 mt-1">
                      Ending within 30 minutes
                    </p>

                    {stats.expiring_soon > 0 ? (
                      <button
                        type="button"
                        onClick={() => setShowExpiringListings((prev) => !prev)}
                        aria-expanded={showExpiringListings}
                        className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-cyan-700 transition-colors hover:text-cyan-900 hover:underline"
                      >
                        {showExpiringListings
                          ? 'Hide expiring listings'
                          : 'View expiring listings'}

                        <span aria-hidden="true">
                          {showExpiringListings ? '↓' : '→'}
                        </span>
                      </button>
                    ) : (
                      <p className="mt-2 text-xs text-gray-500">
                        No expiring listings
                      </p>
                    )}
                  </div>

                </div>

              </div>

              {/* Expiring Listings Table */}
              {showExpiringListings && stats.expiring_soon > 0 && (
                <div
                  ref={expiringListingsRef}
                  className="border-t border-gray-200 pt-2"
                >
                  {/* Table Header */}
                  <div className="border-b border-gray-200 px-5 py-4 sm:px-6">
                    <h2 className="text-base font-semibold text-gray-900">
                      Expiring Listings ({expiringSoonListings.length})
                    </h2>
                    <p className="mt-1 text-sm text-gray-500">
                      Food listings ending within the next 30 minutes.
                    </p>
                  </div>

                  {/* Empty State */}
                  {expiringSoonListings.length === 0 ? (
                    <div className="px-5 py-8 text-center text-sm text-gray-500">
                      No expiring listings.
                    </div>
                  ) : (
                    /* Listings Table */
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-gray-200 text-sm">
                        <thead className="bg-gray-50">
                          <tr>
                            <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                              Food Type
                            </th>
                            <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                              Total Pax
                            </th>
                            <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                              Remaining
                            </th>
                            <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                              Location
                            </th>
                            <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                              Pickup Ends
                            </th>
                          </tr>
                        </thead>

                        <tbody className="divide-y divide-gray-100 bg-white">
                          {expiringPage.items.map((listing: any) => (
                            <tr key={listing.id} className="cursor-pointer hover:bg-gray-50 transition-colors" onClick={() => navigate(`/food-listings/${listing.id}`)}>
                              <td className="whitespace-nowrap px-5 py-4 font-medium text-gray-900">
                                {listing.food_type || 'Others'}
                              </td>

                              <td className="whitespace-nowrap px-5 py-4 text-gray-600">
                                {listing.pax_total ?? 0} portions
                              </td>

                              <td className="whitespace-nowrap px-5 py-4 text-gray-600">
                                {listing.pax_remaining ?? 0} left
                              </td>

                              <td className="px-5 py-4 text-gray-600">
                                {listing.pickup_location
                                  ? listing.pickup_location.split(',')[0]
                                  : 'Campus'}
                              </td>

                              <td className="whitespace-nowrap px-5 py-4 text-gray-600">
                                {listing.pickup_end
                                  ? formatTime(listing.pickup_end)
                                  : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <div className="mt-4 border-t border-gray-100 pt-4">
                    <div className="px-3 py-3"><Pagination currentPage={expiringPage.page} totalItems={expiringPage.total} pageSize={10} onPageChange={expiringPage.setPage} itemLabel="listings" /></div>
                  </div>
                </div>
              )}
            </CardContainer>


            {/* Today's Active Listings Table */}
            <CardContainer title={`Today's Active Listings (${loading ? "..." : todayListings.length})`} description='Review available food, ramaining portions and expiry status.'>

              <div className="overflow-x-auto">
                {todayListings.length === 0 ? (
                  <div className="px-5 py-8 text-center text-sm text-gray-500">
                    No active food distributions posted yet today.
                  </div>
                ) : (
                  <table className="min-w-full divide-y divide-gray-200 text-sm">
                    <thead className='bg-gray-50'>
                      <tr>
                        <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">Event</th>
                        <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">Food Type</th>
                        <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">Total Pax</th>
                        <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">Remaining</th>
                        <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">Status</th>
                        <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">Location</th>
                        <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">Pickup Start</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 bg-white">
                      {paginatedTodayListings.map((listing, index) => {
                        const currentStatus = statusStyles[listing.status as keyof typeof statusStyles] || statusStyles.available;
                        const pickUpStart = formatTime(listing.pickup_start);
                        console.log('PICKUP DATE:', listing.pickup_start);

                        return (
                          <tr key={index} className="hover:bg-gray-50/80 transition-colors cursor-pointer hover:bg-gray-50 transition-colors"
                            onClick={() => {
                              navigate(`/food-listings/${listing.id}`, {
                                state: { from: '/dashboard' }
                              });
                            }}>
                            <td title={listing.event_name} className="whitespace-nowrap px-5 py-4 text-sm text-gray-700 max-w-[140px] truncate">{listing.event_name}</td>
                            <td className="whitespace-nowrap px-5 py-4 text-sm text-gray-700">{listing.food_type || 'Others'}</td>
                            <td className="whitespace-nowrap px-5 py-4 text-sm text-gray-700">{listing.pax_total} portions</td>
                            <td className="whitespace-nowrap px-5 py-4 text-sm text-gray-700">{listing.pax_remaining || 0} left</td>
                            <td className="whitespace-nowrap px-5 py-4">
                              <span
                                className="inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                                style={{ backgroundColor: currentStatus.bg, color: currentStatus.text }}
                              >
                                {currentStatus.label}
                              </span>
                            </td>
                            <td title={listing.pickup_location || 'Campus'}
                              className="py-3.5 px-3 text-xs sm:text-sm text-[#9E9E9E] max-w-[140px] truncate">
                              {listing.pickup_location ? listing.pickup_location.split(',')[0] : 'Campus'}
                            </td>
                            <td className="py-3.5 px-5 text-xs sm:text-sm text-[#9E9E9E] whitespace-nowrap">{pickUpStart}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
              <Pagination
                      currentPage={todayListingsPage}
                      totalItems={todayListings.length}
                      pageSize={TODAY_LISTINGS_PAGE_SIZE}
                      onPageChange={setTodayListingsPage}
                      itemLabel="listings"
                    />
            </CardContainer>

            {/* Charts Grid */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">


              {/* Weekly Distribution */}
              <div className="min-w-0 rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
                <div className="mb-5">

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
                    <div>
                      <h2 className="text-base sm:text-lg font-semibold text-[#212121]">
                        Weekly Food Distribution
                      </h2>

                      <p className="text-xs text-gray-400 mt-1">
                        {getWeekRangeLabel(selectedWeekDate)} (Sun – Sat)
                      </p>
                    </div>

                    <CalendarDatePicker
                      selectedDate={selectedWeekDate}
                      onDateChange={setSelectedWeekDate}
                    />
                  </div>

                  <div className="w-full h-[260px] sm:h-[300px]">
                    <ResponsiveContainer width="100%" height="100%">
                      {chartData.weeklyActivity.every(
                        day => day.listings === 0 &&
                          day.shared === 0 &&
                          day.claimed === 0
                      ) ? (
                        <div className="flex h-full items-center justify-center text-sm text-gray-400">
                          No food distribution activity recorded for this week.
                        </div>
                      ) : (
                        <BarChart
                          data={chartData.weeklyActivity}
                          margin={{ left: -20, right: 10 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#F1F8E9" />

                          <XAxis
                            dataKey="name"
                            stroke="#9E9E9E"
                            tick={{ fontSize: 11 }}
                          />

                          <YAxis
                            stroke="#9E9E9E"
                            allowDecimals={false}
                            tick={{ fontSize: 11 }}
                          />

                          <Tooltip
                            contentStyle={{
                              backgroundColor: 'white',
                              border: '1px solid #E0E0E0',
                              borderRadius: '8px',
                              fontSize: '12px',
                            }}
                          />

                          <Bar
                            dataKey="listings"
                            fill="#2E7D32"
                            name="Listing Events"
                            radius={[6, 6, 0, 0]}
                          />

                          <Bar
                            dataKey="shared"
                            fill="#66BB6A"
                            name="Portions Shared"
                            radius={[6, 6, 0, 0]}
                          />

                          <Bar
                            dataKey="claimed"
                            fill="#338A3E"
                            name="Portions Claimed"
                            radius={[6, 6, 0, 0]}
                          />
                        </BarChart>
                      )}
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Food Type Distribution */}
              <div className="min-w-0 rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
                <h2 className="text-base sm:text-lg font-semibold text-[#212121] mb-4">Food Type Proportions</h2>
                <div className="w-full h-[260px] sm:h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    {chartData.foodTypeDistribution.length === 0 ? (
                      <div className='flex items-center justify-center h-full text-sm text-gray-400'>No category entries tracked this week</div>
                    ) : (
                      <PieChart>
                        <Pie
                          data={chartData.foodTypeDistribution}
                          cx="50%"
                          cy="50%"
                          labelLine={false}
                          label={({ name, percent }) => `${name}: ${(percent * 100).toFixed(0)}%`}
                          outerRadius={80}
                          dataKey="value"
                          style={{ fontSize: '11px', fontWeight: '500' }}
                        >
                          {chartData.foodTypeDistribution.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </div>
            </div>


            {/* Location Activity */}
            <div className="min-w-0 rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base sm:text-lg font-semibold text-[#212121]">
                    Most Active Locations
                  </h2>
                  <p className="mt-1 text-xs text-gray-500">
                    Food listings created this week
                  </p>
                </div>

                {sortedLocationActivity.length > 8 && (
                  <button
                    type="button"
                    onClick={() => setShowAllLocations(prev => !prev)}
                    aria-expanded={showAllLocations}
                    className="self-start sm:self-auto text-xs font-medium text-green-700 hover:text-green-900 hover:underline"
                  >
                    {showAllLocations ? 'Show Top 8 ↑' : 'View All Locations ↓'}
                  </button>
                )}
              </div>

              {sortedLocationActivity.length === 0 ? (
                <div className="flex h-[300px] items-center justify-center text-sm text-gray-400">
                  No listings positions tracked this week
                </div>
              ) : (
                <div
                  className={
                    showAllLocations
                      ? "max-h-[420px] overflow-y-auto overflow-x-hidden pr-2"
                      : ""
                  }
                >
                  <div
                    style={{ height: `${locationChartHeight}px` }}
                    className="w-full"
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={displayedLocations}
                        layout="vertical"
                        margin={{ left: 0, right: 20, top: 5, bottom: 5 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="#F1F8E9"
                        />

                        <XAxis
                          type="number"
                          stroke="#9E9E9E"
                          allowDecimals={false}
                          tick={{ fontSize: 11 }}
                        />

                        <YAxis
                          dataKey="name"
                          type="category"
                          stroke="#9E9E9E"
                          width={140}
                          tick={<LocationAxisTick />}
                          interval={0}
                        />

                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'white',
                            border: '1px solid #E0E0E0',
                            borderRadius: '8px',
                            fontSize: '12px',
                          }}
                          formatter={(value) => [`${value} listings`, 'Food Listings']}
                        />

                        <Bar
                          dataKey="value"
                          name="Food Listings"
                          fill="#66BB6A"
                          radius={[0, 6, 6, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>

            {/* Food Pickup Success Heatmap Component */}
            <div className="min-w-0 rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
              <div>
                <div className="flex items-center gap-2 text-[#2E7D32] mb-1.5">
                  <Clock size={22} />
                  <h2 className="text-base sm:text-lg font-bold text-[#212121]">Collection Success by Day and Time</h2>
                </div>
                <p className="text-xs sm:text-sm text-[#9E9E9E]">
                  Shows the percentage of offered portions successfully collected, grouped by scheduled pickup day and time.
                </p>
              </div>

              {/* RESPONSIVE SCROLL-BOX: Safely prevents horizontal breakage on mobile formats */}
              <div className="mt-6 overflow-x-auto min-w-full inline-block align-middle">
                <div className="space-y-3 min-w-[460px] pb-1">

                  {/* HEADERS: Fixed layout tracking with responsive text additions */}
                  <div className="grid grid-cols-[75px_1fr_1fr_1fr] sm:grid-cols-[90px_1fr_1fr_1fr] gap-1.5 sm:gap-2 items-center text-xs sm:text-sm font-semibold text-gray-400 mb-2">
                    <div className="text-left pl-1">Day</div>
                    <div className="text-center w-full truncate">
                      Morning <span className="hidden md:inline text-[11px] font-normal opacity-75">(Before 11AM)</span>
                    </div>
                    <div className="text-center w-full truncate">
                      Afternoon <span className="hidden md:inline text-[11px] font-normal opacity-75">(11AM - 3PM)</span>
                    </div>
                    <div className="text-center w-full truncate">
                      Evening <span className="hidden md:inline text-[11px] font-normal opacity-75">(After 3PM)</span>
                    </div>
                  </div>

                  {/* DATA GRID BLOCK */}
                  <div className="space-y-2">
                    {matrixData.map((row) => (
                      <div key={row.day} className="grid grid-cols-[75px_1fr_1fr_1fr] sm:grid-cols-[90px_1fr_1fr_1fr] gap-1.5 sm:gap-2 items-center">
                        <div className="text-xs sm:text-sm font-bold text-gray-600 text-left pl-1 truncate">{row.day}</div>

                        <div title={row['08:00'] === null ? 'No distribution records' : `${row['08:00']}% collected`} className={`py-2.5 sm:py-3 rounded-lg text-xs sm:text-sm font-bold tracking-wide text-center transition-all ${getMatrixCellColor(row['08:00'] ?? 0)}`}>
                          {row['08:00'] === null ? '—' : `${row['08:00']}%`}
                        </div>
                        <div title={row['12:00'] === null ? 'No distribution records' : `${row['12:00']}% collected`} className={`py-2.5 sm:py-3 rounded-lg text-xs sm:text-sm font-bold tracking-wide text-center transition-all ${getMatrixCellColor(row['12:00'] ?? 0)}`}>
                          {row['12:00'] === null ? '—' : `${row['12:00']}%`}
                        </div>
                        <div title={row['17:00'] === null ? 'No distribution records' : `${row['17:00']}% collected`} className={`py-2.5 sm:py-3 rounded-lg text-xs sm:text-sm font-bold tracking-wide text-center transition-all ${getMatrixCellColor(row['17:00'] ?? 0)}`}>
                          {row['17:00'] === null ? '—' : `${row['17:00']}%`}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* LEGEND ROW: Wrap badges fluidly */}
              <div className="flex flex-wrap items-center gap-2 sm:gap-3 mt-6 pt-4 border-t border-gray-100 text-[11px] sm:text-xs text-gray-500 font-medium justify-center">
                {/* 0% Box */}
                <div className="flex items-center gap-1.5 px-2 py-0.5 bg-slate-50 rounded border border-slate-200">
                  <span className="w-2.5 h-2.5 rounded-sm bg-slate-100 border border-slate-300" />
                  <span>— (No data) / 0%</span>
                </div>

                {/* 1%-39% Box */}
                <div className="flex items-center gap-1.5 px-2 py-0.5 bg-[#E8F5E9]/40 rounded border border-green-100">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#E8F5E9] border border-green-300" />
                  <span>1%-39% (Low)</span>
                </div>

                {/* 40%-59% Box */}
                <div className="flex items-center gap-1.5 px-2 py-0.5 bg-[#66BB6A]/10 rounded border border-[#66BB6A]/30">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#66BB6A] border border-[#66BB6A]/40" />
                  <span>40%-59%</span>
                </div>

                {/* 60%-84% Box */}
                <div className="flex items-center gap-1.5 px-2 py-0.5 bg-[#2E7D32]/10 rounded border border-[#2E7D32]/30">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#2E7D32] border border-[#2E7D32]/40" />
                  <span>60%-84%</span>
                </div>

                {/* 85%+ Box */}
                <div className="flex items-center gap-1.5 px-2 py-0.5 bg-[#1B5E20]/10 rounded border border-[#1B5E20]/30">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#1B5E20] border border-[#1B5E20]/40" />
                  <span>85%+: High</span>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

    </div>
  );
}