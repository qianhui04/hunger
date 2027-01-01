import { MonthlyActivityChart, type TrendByYear } from '../components/MonthlyActivityChart';
import { subscribeMonitoring } from '../lib/subscribeMonitoring';
import { authFetch } from '../lib/authFetch';
import { useState, useEffect } from 'react';
import { Search, Filter, Trash2, Eye, AlertCircle, Lock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { formatDateTime } from '../utils/dateFormatter';
import Pagination from '../components/Pagination';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

type StatusKey = 'available' | 'not_available' | 'suspended';

const statusStyles: Record<StatusKey, { bg: string; text: string; label: string }> = {
  available: { bg: '#E8F5E9', text: '#2E7D32', label: 'Available' },
  not_available: { bg: '#F5F5F5', text: '#9E9E9E', label: 'Unavailable' },
  suspended: { bg: '#FFEBEE', text: '#C62828', label: 'Suspended' },
};

const fallbackStatusStyle = { bg: '#FFF3E0', text: '#E65100', label: 'Unknown' };

export function FoodListings() {
  const [activityByYear, setActivityByYear] = useState<TrendByYear | null>(null);
  const [trendError, setTrendError] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const response = await authFetch(`${API_BASE_URL}/api/user-activity`);
        if (!response.ok) throw new Error('Unable to load monthly food sharing trend.');
        const data = await response.json();
        if (active) { setActivityByYear(data.monthlyActivityByYear || {}); setTrendError(false); }
      } catch (error) { if (active) setTrendError(true); console.error('Food sharing trend refresh failed', error); }
    };
    void refresh();
    const cleanup = subscribeMonitoring(['food_listings','claims'], refresh);
    return () => { active = false; cleanup(); };
  }, []);
  const [listings, setListings] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const navigate = useNavigate();

  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  useEffect(() => {
    const fetchListings = async (background = false) => {
      if (!background) setLoading(true);
      setErrorMessage(null);

      try {
        const response = await authFetch(`${API_BASE_URL}/api/food-listings`);
        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.error || 'Unable to retrieve food listings.'
          );
        }

        setListings(data);

      } catch (error) {
        console.error('Error fetching food listings:', error);

        const message = error instanceof Error
          ? error.message
          : 'Unable to retrieve food listings.';

        if (!background) setErrorMessage(message);

      } finally {
        setLoading(false);
      }
    };

    fetchListings();
    return subscribeMonitoring(["food_listings","users"], () => fetchListings(true));
  }, []);

  const handleRemoveListing = async (id: string) => {
    if (!window.confirm(
      "Are you sure you want to delete this food listing? It will be removed from active listings, while historical records will be retained."
    )) {
      return;
    }

    try {
      const response = await authFetch(
        `${API_BASE_URL}/api/food-listings/${id}`,
        { method: 'DELETE' }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || 'Unable to delete this food listing.'
        );
      }

      setListings((prevListings) =>
        prevListings.filter((listing) => listing.id !== id)
      );

      alert(result.message || 'Food listing deleted successfully.');

    } catch (error) {
      console.error('Error deleting food listing:', error);

      const message = error instanceof Error
        ? error.message
        : 'Unable to delete this food listing.';

      alert(message);
    }
  };

  const handleHideListing = async (
    id: string,
    currentStatus: string,
    pickup_end: string,
    pax_remaining: number
  ) => {
    const cleanStatus = currentStatus?.trim();

    const newStatus =
      cleanStatus === 'not_available' ? 'available' : 'not_available';

    const actionWord =
      newStatus === 'not_available' ? 'hide' : 'unhide';

    if (newStatus === 'available') {
      const pickupEndTimestamp = new Date(pickup_end).getTime();

      if (Date.now() >= pickupEndTimestamp) {
        alert(
          "This listing can no longer be made available because its collection time has ended."
        );
        return;
      }

      if (pax_remaining <= 0) {
        alert(
          "This listing can no longer be made available because all portions have been claimed."
        );
        return;
      }
    }

    if (!window.confirm(
      `Are you absolutely sure you want to ${actionWord} this listing?`
    )) {
      return;
    }

    try {
      const response = await authFetch(
        `${API_BASE_URL}/api/food-listings/${id}/status`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: newStatus }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || 'Unable to update this listing’s availability.'
        );
      }

      setListings((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, status: newStatus }
            : item
        )
      );

      alert(
        result.message ||
        (newStatus === 'available'
          ? 'Food listing is now available.'
          : 'Food listing is now unavailable.')
      );

    } catch (error) {
      console.error('Error updating food listing:', error);

      const message = error instanceof Error
        ? error.message
        : 'Unable to update this food listing.';

      alert(message);
    }
  };

  const statusCounts = {
    all: listings.length,
    available: listings.filter(l => l.status === 'available').length,
    'not_available': listings.filter(l => l.status === 'not_available').length,
    'suspended': listings.filter(l => l.status === 'suspended').length,
  };

  const filteredListings = listings.filter((listing) => {
    const matchesStatus = selectedStatus === 'all' || listing.status === selectedStatus;
    const targetSearch = searchTerm.toLowerCase();
    const matchesSearch =
      (listing.event_name || '').toLowerCase().includes(targetSearch) ||
      (listing.food_type || '').toLowerCase().includes(targetSearch) ||
      (listing.pickup_location || '').toLowerCase().includes(targetSearch);

    return matchesStatus && matchesSearch;
  });

  // Reset to page 1 when search or status filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedStatus]);

  // Calculate pagination
  const totalPages = Math.ceil(filteredListings.length / pageSize);

  // Keep current page valid when listings are deleted or filtered
  useEffect(() => {
    if (totalPages === 0) {
      setCurrentPage(1);
    } else if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  // Get listings for the current page
  const paginatedListings = filteredListings.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold text-[#212121]">Food Listings Monitor</h1>
        <p className="text-[#9E9E9E] mt-1">Monitor and manage all food sharing records in real-time</p>
      </div>

      {errorMessage && (
        <div className="p-4 bg-red-50 text-red-700 rounded-lg text-sm flex items-center gap-2">
          <AlertCircle size={18} />
          <span>{errorMessage}</span>
        </div>
      )}

      {activityByYear && <MonthlyActivityChart activityByYear={activityByYear} mode="food" />}
      {trendError && <p className="text-sm text-red-600">Unable to refresh monthly food sharing trend.</p>}
      {/* Filters */}
      <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
        <div className="flex flex-col lg:flex-row gap-4">
          {/* Search */}
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9E9E9E]" size={20} />
            <input
              type="text"
              placeholder="Search by event name, food type, or location"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-3 border border-gray-200 rounded-lg bg-[#F5FAF5] focus:outline-none focus:ring-2 focus:ring-[#2E7D32] focus:border-transparent"
            />
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-2">
            <Filter size={20} className="text-[#9E9E9E]" />
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="px-4 py-3 border border-gray-200 rounded-lg bg-[#F5FAF5] focus:outline-none focus:ring-2 focus:ring-[#2E7D32] focus:border-transparent"
            >
              <option value="all">All Status ({statusCounts.all})</option>
              <option value="available">Available ({statusCounts.available})</option>
              <option value="not_available">Unavailable ({statusCounts.not_available})</option>
              <option value="suspended">Suspended ({statusCounts.suspended})</option>
            </select>
          </div>
        </div>
      </div>

      {filteredListings.length > 0 && (
        <div className="pt-4">
          <Pagination
            currentPage={currentPage}
            totalItems={filteredListings.length}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            itemLabel="food listings"
          />
        </div>
      )}

      {/* Listings Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-[#F9FBF9]">
              <tr>
                <th className="text-left py-4 px-6 text-sm font-medium text-[#9E9E9E]">Event Name</th>
                <th className="text-left py-4 px-6 text-sm font-medium text-[#9E9E9E]">Provider</th>
                <th className="text-left py-4 px-6 text-sm font-medium text-[#9E9E9E]">Food Type</th>
                <th className="text-left py-4 px-6 text-sm font-medium text-[#9E9E9E]">Total Pax</th>
                <th className="text-left py-4 px-6 text-sm font-medium text-[#9E9E9E]">Remaining Pax</th>
                <th className="text-left py-4 px-6 text-sm font-medium text-[#9E9E9E]">Status</th>
                <th className="text-left py-4 px-6 text-sm font-medium text-[#9E9E9E]">Pickup Location</th>
                <th className="text-left py-4 px-6 text-sm font-medium text-[#9E9E9E]">Pickup Start</th>
                <th className="text-left py-4 px-6 text-sm font-medium text-[#9E9E9E]">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-sm text-gray-500">
                    Loading food listings...
                  </td>
                </tr>
              ) : errorMessage ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-sm text-gray-500">
                    Food listings could not be displayed.
                  </td>
                </tr>
              ) : filteredListings.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center">
                    <AlertCircle className="mx-auto mb-2 text-[#9E9E9E]" size={48} />
                    <p className="text-[#9E9E9E]">No listings found</p>
                  </td>
                </tr>
              ) : (
                paginatedListings.map((listing) => {
                  const status = statusStyles[listing.status as StatusKey] || fallbackStatusStyle;

                  const formattedDateTime = formatDateTime(listing.created_at)
                  return (
                    <tr key={listing.id} className="border-b border-gray-100 hover:bg-[#F9FBF9] transition-colors cursor-pointer" onClick={() => navigate(`/food-listings/${listing.id}`)}>
                      <td className="py-4 px-6">
                        <p className="text-sm font-medium text-[#212121]">{listing.event_name}</p>
                      </td>
                      <td className="py-4 px-6 text-sm text-[#9E9E9E]">{listing.users?.name || 'Anonymous'}</td>
                      <td className="py-4 px-6 text-sm text-[#9E9E9E]">{listing.food_type}</td>
                      <td className="py-4 px-6 text-sm text-[#212121] font-medium">{listing.pax_total}</td>
                      <td className="py-4 px-6 text-sm text-[#212121]">{listing.pax_remaining}</td>
                      <td className="py-4 px-6">
                        <span
                          className="px-3 py-1 rounded-full text-xs font-medium inline-block"
                          style={{ backgroundColor: status.bg, color: status.text }}
                        >
                          {status.label}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-sm text-[#9E9E9E]">{listing.pickup_location}</td>
                      <td className="py-4 px-6 text-sm text-[#9E9E9E]">{formattedDateTime}</td>
                      <td className="py-4 px-6">
                        <div className="flex items-center gap-2">
                          {listing.status === 'suspended' ? (
                            <button
                              title="Suspended listing cannot be restored."
                              disabled
                              className="p-2 rounded-lg text-gray-400 bg-gray-100 cursor-not-allowed"
                            >
                              <Lock size={18} />
                            </button>
                          ) : (
                            <button
                              title={listing.status === 'not_available' ? 'Unhide' : 'Hide'}
                              onClick={(event) => {
                                event.stopPropagation();
                                handleHideListing(
                                  listing.id,
                                  listing.status,
                                  listing.pickup_end,
                                  listing.pax_remaining
                                );
                              }}
                              className={`p-2 rounded-lg transition-colors ${listing.status === 'not_available'
                                ? 'text-[#9E9E9E] bg-gray-100 hover:bg-gray-200'
                                : 'text-[#2E7D32] hover:bg-[#E8F5E9]'
                                }`}
                            >
                              <Eye size={18} />
                            </button>
                          )}

                          <button
                            title='Delete Food Listing'
                            onClick={(event) => { event.stopPropagation(); handleRemoveListing(listing.id) }}
                            className="p-2 text-[#D32F2F] hover:bg-[#FFEBEE] rounded-lg transition-colors"
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}