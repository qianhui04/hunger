import Pagination from '../components/Pagination';
import { useRecordPage } from '../lib/useRecordPage';
import { authFetch } from '../lib/authFetch';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  MapPin, Users, Calendar, Search, AlertTriangle, CheckCircle,
  BarChart3, Layers, Loader2, BookmarkCheck, X, RotateCcw
} from 'lucide-react';
import MarkerClusterGroup from 'react-leaflet-cluster';
import 'react-leaflet-cluster/dist/assets/MarkerCluster.css';
import 'react-leaflet-cluster/dist/assets/MarkerCluster.Default.css';
import {
  MapContainer, TileLayer, Marker, useMap
} from 'react-leaflet';

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

// @ts-ignore
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

type LocationMarkerOptions = L.MarkerOptions & {
  fulfillmentTotal?: number;
  fulfillmentCount?: number;
};

interface LocationItem {
  id: string;
  event_name: string;
  location: string;
  pax_total: number;
  pax_remaining: number;
  pax_reserved: number;
  pax_collected: number;
  reservation_rate: number;
  fulfillment_rate: number;
  lat: number | null;
  lng: number | null;
  color: string;
  status: string;
}

interface MetricSet {
  availableEvent: number;
  totalPaxDistributed: number;
  avgFulfillmentRate: number;
  avgReservationRate: number;
  // topHub: string;
}

interface LocationGroup {
  key: string;
  lat: number;
  lng: number;
  listings: LocationItem[];
}

const getCoordinateKey = (lat: number, lng: number) =>
  `${lat},${lng}`;

const createLocationIcon = (
  color: string,
  count: number,
  selected: boolean
) => {
  const isGroup = count > 1;

  return L.divIcon({
    className: 'custom-location-marker',
    html: `
      <div class="location-marker-pin ${selected ? 'selected-marker' : ''}"
           style="--marker-color: ${color}">
        ${isGroup
        ? `<span class="location-marker-count">${count}</span>`
        : '<span class="location-marker-dot"></span>'
      }
      </div>
    `,
    iconSize: isGroup ? [38, 38] : [30, 30],
    iconAnchor: isGroup ? [19, 19] : [15, 15],
  });
};

function MapResizeTrigger() {
  const map = useMap();
  useEffect(() => {
    const timer = setTimeout(() => { map.invalidateSize(); }, 200);
    return () => clearTimeout(timer);
  }, [map]);
  return null;
}

function MapViewportController({
  focusLocation,
  resetKey,
  locations,
  fallbackCenter,
}: {
  focusLocation: LocationItem | null;
  resetKey: number;
  locations: LocationItem[];
  fallbackCenter: [number, number];
}) {
  const map = useMap();
  const hasInitialFit = useRef(false);
  const locationsRef = useRef(locations);

  // Keep the latest locations available for Reset Map.
  useEffect(() => {
    locationsRef.current = locations;
  }, [locations]);

  // Fit the map only once when locations first load.
  useEffect(() => {
    if (locations.length === 0 || hasInitialFit.current) return;

    const bounds = L.latLngBounds(
      locations.map(
        loc => [loc.lat!, loc.lng!] as [number, number]
      )
    );

    map.fitBounds(bounds, {
      padding: [40, 40],
      maxZoom: 15,
    });

    hasInitialFit.current = true;
  }, [locations, map]);

  // Focus the selected location without being overridden by Reset Map.
  useEffect(() => {
    if (!focusLocation) return;

    map.flyTo(
      [focusLocation.lat!, focusLocation.lng!],
      18,
      {
        animate: true,
        duration: 1,
      }
    );
  }, [focusLocation?.lat, focusLocation?.lng, map]);

  // Only run this when Reset Map is clicked.
  useEffect(() => {
    if (resetKey === 0) return;

    const currentLocations = locationsRef.current;

    if (currentLocations.length === 0) {
      map.flyTo(fallbackCenter, 14, {
        animate: true,
        duration: 1,
      });
      return;
    }

    const bounds = L.latLngBounds(
      currentLocations.map(
        loc => [loc.lat!, loc.lng!] as [number, number]
      )
    );

    map.flyToBounds(bounds, {
      padding: [40, 40],
      maxZoom: 15,
      duration: 1,
    });
  }, [resetKey, map, fallbackCenter]);

  return null;
}

export function AutoFitBounds({
  locations,
  fallbackCenter,
}: {
  locations: LocationItem[];
  fallbackCenter: [number, number];
}) {
  const map = useMap();

  useEffect(() => {
    const validLocations = locations.filter(
      (loc) =>
        loc.lat !== null &&
        loc.lng !== null &&
        Number.isFinite(loc.lat) &&
        Number.isFinite(loc.lng)
    );

    if (validLocations.length === 0) {
      map.setView(fallbackCenter, 14);
      return;
    }

    const bounds = L.latLngBounds(
      validLocations.map((loc) => [loc.lat!, loc.lng!] as [number, number])
    );

    map.fitBounds(bounds, {
      padding: [40, 40],
      maxZoom: 16,
      animate: true,
      duration: 1.0,
    });
  }, [locations, map, fallbackCenter]);

  return null;
}

function MapInteractionScroll({
  onInteract,
}: {
  onInteract: () => void;
}) {
  const map = useMap();

  useEffect(() => {
    const handleInteraction = () => {
      onInteract();
    };

    map.on('click', handleInteraction);
    map.on('dragstart', handleInteraction);
    map.on('zoomstart', handleInteraction);

    return () => {
      map.off('click', handleInteraction);
      map.off('dragstart', handleInteraction);
      map.off('zoomstart', handleInteraction);
    };
  }, [map, onInteract]);

  return null;
}

export function LocationActivity() {
  const [locationData, setLocationData] = useState<LocationItem[]>([]);
  const [metrics, setMetrics] = useState<MetricSet>({
    availableEvent: 0,
    totalPaxDistributed: 0,
    avgFulfillmentRate: 0,
    avgReservationRate: 0,
    // topHub: 'N/A'
  });
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [viewFilter, setViewFilter] = useState<'all' | 'high' | 'low'>('all');
  const [selectedLocationKey, setSelectedLocationKey] = useState<string | null>(null);
  const [selectedViaTable, setSelectedViaTable] = useState(false);
  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);
  const liveDistributionRef = useRef<HTMLDivElement>(null);
  const selectedListingRef = useRef<HTMLDivElement>(null);
  const [resetMapKey, setResetMapKey] = useState(0);

  const scrollToLiveDistribution = useCallback(() => {
    liveDistributionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  }, []);

  const defaultMapCenter: [number, number] = [3.1254, 101.6542]; // Centered around UM Campus region base

  // Unified Server-Side Data Synchronizer
  useEffect(() => {
    async function fetchBackendAnalytics() {
      try {
        setIsLoadingData(true);
        const apiBaseUrl = (
          import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'
        ).replace(/\/$/, '');

        const response = await authFetch(`${apiBaseUrl}/api/locations/analytics`); if (!response.ok) throw new Error("API Channel error connection exception");

        const payload = await response.json();
        setLocationData(payload.locations);
        setMetrics({
          availableEvent: payload.metrics?.availableEvent || 0,
          totalPaxDistributed: payload.metrics?.totalPaxDistributed || 0,
          avgFulfillmentRate: Number(payload.metrics?.avgFulfillmentRate) || 0,
          avgReservationRate: Number(payload.metrics?.avgReservationRate) || 0,
        });
      } catch (err) {
        console.error("Error connecting with backend runtime cluster engine:", err);
        setLocationData([]);
      } finally {
        setIsLoadingData(false);
      }
    }

    const debounceTimer = setTimeout(() => {
      fetchBackendAnalytics();
    }, 300);

    return () => clearTimeout(debounceTimer);
  }, [searchTerm]);

  const filteredLocations = locationData.filter((loc) => {
    // 1. Filter by fulfillment rate
    const matchesFulfillment =
      viewFilter === 'high'
        ? loc.fulfillment_rate >= 70
        : viewFilter === 'low'
          ? loc.fulfillment_rate < 70
          : true;

    // 2. Filter by event name or location
    const keyword = searchTerm.trim().toLowerCase();

    const matchesSearch =
      (loc.event_name ?? '').toLowerCase().includes(keyword) ||
      (loc.location ?? '').toLowerCase().includes(keyword);

    // 3. Both conditions must match
    return matchesFulfillment && matchesSearch;
  });

  const tablePage = useRecordPage(filteredLocations, 1, `${searchTerm}:${viewFilter}`);
  const mapLocations = filteredLocations.filter(
    (loc) =>
      loc.lat !== null &&
      loc.lng !== null &&
      Number.isFinite(loc.lat) &&
      Number.isFinite(loc.lng)
  );

  const locationGroups = useMemo(() => {
    const groups = new Map<string, LocationGroup>();

    mapLocations.forEach((listing) => {
      const key = getCoordinateKey(listing.lat!, listing.lng!);

      if (!groups.has(key)) {
        groups.set(key, {
          key,
          lat: listing.lat!,
          lng: listing.lng!,
          listings: [],
        });
      }

      groups.get(key)!.listings.push(listing);
    });

    return Array.from(groups.values());
  }, [mapLocations]);

  const selectedGroup =
    locationGroups.find(
      group => group.key === selectedLocationKey
    ) ?? null;

  const selectedListing =
    selectedGroup?.listings.find(
      listing => listing.id === selectedListingId
    ) ?? null;

  useEffect(() => {
    if (!selectedListing) {
      setSelectedLocationKey(null);
      setSelectedListingId(null);
      setSelectedViaTable(false);
    }
  }, [selectedListing]);

  useEffect(() => {
    if (selectedViaTable && selectedListingId) {
      // Wait for the selected listing to render before scrolling.
      requestAnimationFrame(() => {
        selectedListingRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
        });
      });
    }
  }, [selectedViaTable, selectedListingId, selectedGroup]);

  const visibleMapLocations = useMemo(() => {
    // Only hide the other listings when a table row is selected.
    if (selectedViaTable && selectedListing) {
      return [selectedListing];
    }

    // Marker selection keeps the other markers visible.
    return mapLocations;
  }, [selectedViaTable, selectedListing, mapLocations]);

  const visibleLocationGroups = useMemo(() => {
    const groups = new Map<string, LocationGroup>();

    visibleMapLocations.forEach((listing) => {
      const key = getCoordinateKey(listing.lat!, listing.lng!);

      if (!groups.has(key)) {
        groups.set(key, {
          key,
          lat: listing.lat!,
          lng: listing.lng!,
          listings: [],
        });
      }

      groups.get(key)!.listings.push(listing);
    });

    return Array.from(groups.values());
  }, [visibleMapLocations]);

  const mapFocusLocation = selectedGroup
    ? selectedListing ?? selectedGroup.listings[0]
    : null;

  const handleMarkerSelect = (group: LocationGroup) => {
    setSelectedViaTable(false);
    setSelectedLocationKey(group.key);

    setSelectedListingId(
      group.listings.length === 1
        ? group.listings[0].id
        : null
    );
  };

  const handleTableRowSelect = (listing: LocationItem) => {
    if (
      listing.lat === null ||
      listing.lng === null ||
      !Number.isFinite(listing.lat) ||
      !Number.isFinite(listing.lng)
    ) {
      return;
    }

    // If the same row is clicked again, clear the selection.
    if (selectedViaTable && selectedListingId === listing.id) {
      setSelectedViaTable(false);
      setSelectedLocationKey(null);
      setSelectedListingId(null);
      setResetMapKey(previous => previous + 1);
      return;
    }

    // Otherwise, select the clicked listing.
    setSelectedViaTable(true);

    setSelectedLocationKey(
      getCoordinateKey(listing.lat, listing.lng)
    );

    setSelectedListingId(listing.id);
  };

  const handleClearSelection = () => {
    setSelectedViaTable(false);
    setSelectedLocationKey(null);
    setSelectedListingId(null);
    setResetMapKey(previous => previous + 1);
  };

  const handleResetMap = () => {
    setSearchTerm('');
    setViewFilter('all');
    setSelectedViaTable(false);
    setSelectedLocationKey(null);
    setSelectedListingId(null);
    setResetMapKey(previous => previous + 1);
  };

  const getMarkerColor = (fulfillmentRate: number) => {
    if (fulfillmentRate >= 70) return '#16A34A'; // High
    if (fulfillmentRate >= 40) return '#EAB308'; // Medium
    return '#DC2626'; // Low
  };

  const fallbackMapFocus = useMemo((): [number, number] => {
    const firstValidLocation = locationData.find(
      (loc) =>
        loc.lat !== null &&
        loc.lng !== null &&
        Number.isFinite(loc.lat) &&
        Number.isFinite(loc.lng)
    );

    if (firstValidLocation) {
      return [firstValidLocation.lat!, firstValidLocation.lng!];
    }

    return defaultMapCenter;
  }, [locationData]);

  if (isLoadingData && locationData.length === 0) {
    return (
      <div className="h-[60vh] w-full flex flex-col items-center justify-center gap-3">
        <Loader2 className="animate-spin text-[#2E7D32]" size={36} />
        <p className="text-sm font-medium text-[#616161]">Compiling Live Metrics...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-full overflow-x-hidden p-1">
      <style>
        {`
          .leaflet-container {
            width: 100%;
            height: 100%;
            border-radius: 0.75rem;
            z-index: 1;
          }

          .custom-location-marker {
            background: transparent;
            border: none;
          }
          
          .marker-cluster-fulfillment-green {
            background-color: rgba(22, 163, 74, 0.35);
          }

          .marker-cluster-fulfillment-green div {
            background-color: rgba(22, 163, 74, 0.75);
          }

          .marker-cluster-fulfillment-yellow {
            background-color: rgba(234, 179, 8, 0.35);
          }

          .marker-cluster-fulfillment-yellow div {
            background-color: rgba(234, 179, 8, 0.75);
          }

          .marker-cluster-fulfillment-red {
            background-color: rgba(220, 38, 38, 0.35);
          }

          .marker-cluster-fulfillment-red div {
            background-color: rgba(220, 38, 38, 0.75);
          }

          .location-marker-pin {
            width: 30px;
            height: 30px;
            border: 3px solid white;
            border-radius: 50%;
            background: var(--marker-color);
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
            display: flex;
            align-items: center;
            justify-content: center;
            position: relative;
          }

          .location-marker-dot {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            background: white;
          }

          .location-marker-count {
            color: white;
            font-size: 12px;
            font-weight: 700;
          }

          .selected-marker {
            animation: marker-bounce 0.65s infinite alternate ease-in-out;
            outline: 3px solid rgba(46, 125, 50, 0.35);
            outline-offset: 3px;
            z-index: 1000;
          }

          @keyframes marker-bounce {
            from {
              transform: translateY(0);
            }
            to {
              transform: translateY(-12px);
            }
          }
        `}
      </style>

      <div>
        <h1 className="text-2xl font-semibold text-[#212121]">Location Activity Monitor</h1>
        <p className="text-[#9E9E9E] mt-1">Real-time event distribution and attendance tracking overview</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { title: 'Active Listings', value: metrics.availableEvent, icon: MapPin, color: 'text-[#2E7D32]', bg: 'bg-[#E8F5E9]' },
          { title: 'Avg. Reservation Rate', value: `${metrics.avgReservationRate}%`, icon: BookmarkCheck, color: 'text-[#1565C0]', bg: 'bg-[#E3F2FD]' },
          { title: 'Avg. Pickup Rate', value: `${metrics.avgFulfillmentRate}%`, icon: Calendar, color: 'text-[#66BB6A]', bg: 'bg-[#E8F5E9]' },
          { title: 'Total Pax Distributed', value: (metrics.totalPaxDistributed || 0).toLocaleString(), icon: Users, color: 'text-[#338A3E]', bg: 'bg-[#E8F5E9]' },
        ].map((card, i) => (
          <div key={i} className="bg-white rounded-xl p-6 shadow-sm border border-gray-100 flex items-center justify-between">
            <div className="truncate pr-2 w-full">
              <p className="text-sm text-[#9E9E9E] truncate">{card.title}</p>
              <p className="font-semibold text-[#212121] mt-1 text-3xl">
                {card.value}
              </p>
            </div>
            <div className={`w-12 h-12 rounded-lg ${card.bg} flex items-center justify-center shrink-0`}>
              <card.icon size={24} className={card.color} />
            </div>
          </div>
        ))}
      </div>

      {/* Main Unified Workspace */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col">

        {/* Navigation & Controls */}
        <div className="p-4 bg-gray-50/50 border-b border-gray-100 flex flex-col md:flex-row gap-4 items-center justify-between">
          <div className="flex bg-[#F5FAF5] p-1 rounded-xl w-full md:w-auto border border-gray-100 overflow-x-auto">
            {[
              { id: 'all', label: 'All Listings', icon: BarChart3, color: 'text-[#2E7D32]' },
              { id: 'high', label: 'High Fulfillment (≥70%)', icon: CheckCircle, color: 'text-[#2E7D32]' },
              { id: 'low', label: 'Low Fulfillment (<70%)', icon: AlertTriangle, color: 'text-[#F57C00]' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setViewFilter(tab.id as any)}
                className={`flex-1 md:flex-none px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center justify-center gap-2 whitespace-nowrap ${viewFilter === tab.id ? 'bg-white text-[#2E7D32] shadow-sm' : 'text-[#616161] hover:text-[#212121]'}`}
              >
                <tab.icon size={16} className={viewFilter === tab.id ? tab.color : 'text-[#616161]'} />
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-80">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9E9E9E]" size={18} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search event name or location text..."
              className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#2E7D32] transition-all"
            />
          </div>
        </div>

        {/* Map Workspace Section */}
        <div
          ref={liveDistributionRef}
          className="p-4 sm:p-6 border-b border-gray-100 flex flex-col scroll-mt-6"
        >          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-[#212121]">
                Food Distribution Map
              </h2>
              <p className="text-xs text-[#9E9E9E] mt-0.5">
                Overview of active sharing and claiming spots across the campus
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetMap}
                className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-600 transition hover:bg-gray-50 hover:text-green-700"
              >
                <RotateCcw size={14} />
                Reset Map
              </button>

              <span className="p-2 bg-[#F5FAF5] rounded-lg text-[#2E7D32]">
                <Layers size={18} />
              </span>
            </div>
          </div>

          <div className="h-[400px] w-full rounded-xl overflow-hidden border border-gray-100 relative shadow-inner">
            <MapContainer
              center={fallbackMapFocus}
              zoom={14}
              minZoom={3}
              maxZoom={18}
              scrollWheelZoom={true}
              style={{ height: '100%', width: '100%' }}
            >
              <TileLayer
                attribution='&copy; OpenStreetMap contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />

              <MapResizeTrigger />

              <MapInteractionScroll
                onInteract={scrollToLiveDistribution}
              />

              <MarkerClusterGroup
                chunkedLoading
                showCoverageOnHover={false}
                zoomToBoundsOnClick
                spiderfyOnMaxZoom
                maxClusterRadius={50}
                iconCreateFunction={(cluster: any) => {
                  const childMarkers = cluster.getAllChildMarkers() as L.Marker[];
                  console.log(
                    'CLUSTER CHILD MARKERS:',
                    childMarkers.map((marker) => {
                      const options = marker.options as LocationMarkerOptions;

                      return {
                        fulfillmentTotal: options.fulfillmentTotal,
                        fulfillmentCount: options.fulfillmentCount,
                      };
                    })
                  );

                  // Calculate average fulfilment across all underlying listings.
                  const totals = childMarkers.reduce(
                    (acc, marker) => {
                      const options = marker.options as LocationMarkerOptions;

                      return {
                        fulfillmentTotal:
                          acc.fulfillmentTotal + (options.fulfillmentTotal ?? 0),
                        fulfillmentCount:
                          acc.fulfillmentCount + (options.fulfillmentCount ?? 0),
                      };
                    },
                    {
                      fulfillmentTotal: 0,
                      fulfillmentCount: 0,
                    }
                  );

                  const averageFulfillment =
                    totals.fulfillmentCount > 0
                      ? totals.fulfillmentTotal / totals.fulfillmentCount
                      : 0;

                  // Determine cluster colour.
                  const clusterClass =
                    averageFulfillment >= 70
                      ? 'marker-cluster-fulfillment-green'
                      : averageFulfillment >= 40
                        ? 'marker-cluster-fulfillment-yellow'
                        : 'marker-cluster-fulfillment-red';

                  return L.divIcon({
                    html: `<div><span>${cluster.getChildCount()}</span></div>`,
                    className: `marker-cluster ${clusterClass}`,
                    iconSize: new L.Point(40, 40),
                  });
                }}
              >
                {visibleLocationGroups.map((group) => {
                  // Calculate the total fulfilment rate for this location.
                  const fulfillmentTotal = group.listings.reduce(
                    (total, listing) => total + listing.fulfillment_rate,
                    0
                  );

                  const fulfillmentCount = group.listings.length;

                  const averageFulfillment =
                    fulfillmentCount > 0
                      ? fulfillmentTotal / fulfillmentCount
                      : 0;

                  const markerColor = getMarkerColor(averageFulfillment);

                  console.log('LOCATION GROUP:', {
                    listings: group.listings.map((listing) => ({
                      event: listing.event_name,
                      fulfillmentRate: listing.fulfillment_rate,
                      type: typeof listing.fulfillment_rate,
                    })),
                    fulfillmentTotal,
                    fulfillmentCount,
                    averageFulfillment,
                    markerColor,
                  });

                  const isSelected =
                    group.key === selectedLocationKey;

                  return (
                    <Marker
                      key={group.key}
                      position={[group.lat, group.lng]}
                      icon={createLocationIcon(
                        markerColor,
                        group.listings.length,
                        isSelected
                      )}
                      ref={(marker) => {
                        if (marker) {
                          const options =
                            marker.options as LocationMarkerOptions;

                          // Store the underlying listing totals for cluster calculations.
                          options.fulfillmentTotal = fulfillmentTotal;
                          options.fulfillmentCount = fulfillmentCount;
                        }
                      }}
                      eventHandlers={{
                        click: () => handleMarkerSelect(group),
                      }}
                    />
                  );
                })}
              </MarkerClusterGroup>

              <MapViewportController
                focusLocation={mapFocusLocation}
                resetKey={resetMapKey}
                locations={mapLocations}
                fallbackCenter={fallbackMapFocus}
              />
            </MapContainer>
            <div className="absolute left-3 top-3 z-[1000] w-[320px] max-w-[calc(100%-24px)] rounded-xl border border-gray-200 bg-white p-4 shadow-lg">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-semibold text-gray-800">
                  Location Details
                </h3>

                {selectedGroup && (
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                    title="Close location details"
                  >
                    <X size={18} />
                  </button>
                )}
              </div>

              {!selectedGroup ? (
                <div className="py-5 text-center">
                  <MapPin className="mx-auto mb-2 text-gray-400" size={25} />
                  <p className="text-sm text-gray-500">
                    Select a location marker to view listing details.
                  </p>
                </div>
              ) : (
                <div className="max-h-[300px] space-y-3 overflow-y-auto">
                  <div className="text-xs text-gray-500">
                    {selectedGroup.listings.length} listing(s) at this location
                  </div>

                  {selectedGroup.listings.map((listing) => {
                    const isActive =
                      selectedListingId === listing.id;

                    return (
                      <div
                        key={listing.id}
                        ref={
                          selectedListingId === listing.id
                            ? selectedListingRef
                            : null
                        }
                        onClick={() => {
                          setSelectedListingId(listing.id);
                          setSelectedViaTable(false);
                        }}
                        className={`cursor-pointer rounded-lg border p-3 transition ${isActive
                          ? 'border-green-600 bg-green-50'
                          : 'border-gray-200 hover:border-green-300'
                          }`}
                      >
                        <div className="mb-2 flex items-start justify-between gap-2">
                          <h4 className="text-sm font-semibold text-gray-800">
                            {listing.event_name}
                          </h4>

                          <span className="shrink-0 rounded-full bg-gray-100 px-2 py-1 text-xs text-gray-600">
                            {listing.status}
                          </span>
                        </div>

                        <p className="mb-3 text-xs text-gray-500">
                          {listing.location}
                        </p>

                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div>
                            <p className="text-gray-500">Total Pax</p>
                            <p className="font-semibold text-gray-800">
                              {listing.pax_total}
                            </p>
                          </div>

                          <div>
                            <p className="text-gray-500">Remaining Pax</p>
                            <p className="font-semibold text-gray-800">
                              {listing.pax_remaining}
                            </p>
                          </div>

                          <div>
                            <p className="text-gray-500">Reserved Pax</p>
                            <p className="font-semibold text-gray-800">
                              {listing.pax_reserved}
                            </p>
                          </div>

                          <div>
                            <p className="text-gray-500">Collected Pax</p>
                            <p className="font-semibold text-gray-800">
                              {listing.pax_collected}
                            </p>
                          </div>

                          <div>
                            <p className="text-gray-500">Reservation Rate</p>
                            <p className="font-semibold text-gray-800">
                              {listing.reservation_rate}%
                            </p>
                          </div>

                          <div>
                            <p className="text-gray-500">Fulfilment Rate</p>
                            <p className="font-semibold text-gray-800">
                              {listing.fulfillment_rate}%
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Dynamic Ledger Grid Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50/70 border-b border-gray-100">
                <th className="py-4 px-6 text-xs font-semibold text-[#9E9E9E] uppercase tracking-wider">Event Information</th>
                <th className="py-4 px-6 text-xs font-semibold text-[#9E9E9E] uppercase tracking-wider">Distribution Location</th>
                <th className="py-4 px-6 text-xs font-semibold text-[#9E9E9E] uppercase tracking-wider">Total Pax</th>
                <th className="py-4 px-6 text-xs font-semibold text-[#9E9E9E] uppercase tracking-wider">Remaining Pax</th>
                <th className="py-4 px-6 text-xs font-semibold text-[#9E9E9E] uppercase tracking-wider">Reservation Rate</th>
                <th className="py-4 px-6 text-xs font-semibold text-[#9E9E9E] uppercase tracking-wider">Fulfillment Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredLocations.length > 0 ? (
                tablePage.items.map((loc) => {
                  const isSelected = selectedListingId === loc.id;

                  const hasCoordinates =
                    loc.lat !== null &&
                    loc.lng !== null &&
                    Number.isFinite(loc.lat) &&
                    Number.isFinite(loc.lng);

                  return (
                    <tr
                      key={loc.id}
                      onClick={() => handleTableRowSelect(loc)}
                      className={`
                        transition-colors duration-150
                        ${hasCoordinates ? 'cursor-pointer' : 'cursor-not-allowed'}
                        ${isSelected
                          ? 'bg-green-50 ring-1 ring-inset ring-green-200'
                          : 'hover:bg-[#F9FBF9]'
                        }
                      `}
                    >
                      {/* Event Information */}
                      <td className="px-6 py-4">
                        <div className="flex flex-col items-start gap-2">
                          <span className="text-sm font-semibold text-gray-800 leading-5">
                            {loc.event_name}
                          </span>

                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ${loc.status === 'available'
                              ? 'bg-green-50 text-green-700'
                              : loc.status === 'not_available'
                                ? 'bg-gray-100 text-gray-600'
                                : loc.status === 'suspended'
                                  ? 'bg-red-50 text-red-700'
                                  : 'bg-gray-100 text-gray-600'
                              }`}
                          >
                            {loc.status === 'not_available'
                              ? 'Not Available'
                              : loc.status === 'suspended'
                                ? 'Suspended'
                                : loc.status === 'available'
                                  ? 'Available'
                                  : loc.status}
                          </span>
                        </div>
                      </td>

                      {/* Distribution Location */}
                      <td className="px-6 py-4">
                        <div className="flex flex-col gap-2">
                          <span className="text-sm font-medium text-gray-700 leading-5">
                            {loc.location}
                          </span>

                          <span className="text-xs text-gray-400 font-medium tabular-nums">
                            {loc.lat != null && loc.lng != null
                              ? `${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}`
                              : 'Coordinates unavailable'}
                          </span>
                        </div>
                      </td>

                      {/* Total Pax */}
                      <td className="px-6 py-4">
                        <span className="text-sm font-semibold text-gray-800 tabular-nums">
                          {loc.pax_total} Pax
                        </span>
                      </td>


                      {/* Remaining Pax */}
                      <td className="px-6 py-4">
                        <span className="text-sm font-semibold text-gray-800 tabular-nums">
                          {loc.pax_remaining} Pax
                        </span>
                      </td>

                      {/* Reservation Rate */}
                      <td className="px-6 py-4">
                        <div className="flex flex-col gap-1">
                          <span className="text-sm font-semibold text-blue-700 tabular-nums">
                            {loc.pax_reserved} Claims
                          </span>
                          <span className="text-xs text-blue-400 font-medium tabular-nums">
                            {loc.reservation_rate}% reserved
                          </span>
                        </div>
                      </td>

                      {/* Fulfillment Rate */}
                      <td className="px-6 py-4">
                        <div className="flex flex-col gap-2 min-w-[140px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-green-700 tabular-nums">
                              {loc.pax_collected} Checked In
                            </span>
                            <span className="text-xs font-semibold text-green-500 tabular-nums">
                              {loc.fulfillment_rate}%
                            </span>
                          </div>

                          <div className="w-full h-1.5 bg-gray-100 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${Math.min(Math.max(loc.fulfillment_rate, 0), 100)}%`,
                                backgroundColor: getMarkerColor(loc.fulfillment_rate),
                              }}
                            />
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-[#9E9E9E] text-sm font-medium">
                    No listings found. Try adjusting your search or filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
<div className="px-3 py-3"><Pagination currentPage={tablePage.page} totalItems={tablePage.total} pageSize={10} onPageChange={tablePage.setPage} itemLabel="listings" /></div>

      </div>
    </div>
  );
}