import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Bike, Home, Navigation, Store } from 'lucide-react';
import { haversineDistanceMeters } from '../utils/geo';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

interface LiveDeliveryMapProps {
  restaurant: LatLngPoint & { label?: string };
  customer?: (LatLngPoint & { label?: string; isApproximate?: boolean }) | null;
  rider?: (LatLngPoint & { label?: string; updatedAt?: number }) | null;
  orderKey: string;
  heightClass?: string;
  showNavigationLink?: boolean;
  onRouteMetrics?: (metrics: { distanceKm: number; durationMins: number }) => void;
}

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
const MAP_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

function isQuotaError(err: unknown): boolean {
  const msg = String(err instanceof Error ? err.message : err || '');
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QuotaExceeded') ||
    msg.includes('429')
  );
}

interface RouteOverlayProps {
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  fitKey: string;
  restaurantLat: number;
  restaurantLng: number;
  onMetricsRef: React.MutableRefObject<
    ((m: { distanceKm: number; durationMins: number }) => void) | undefined
  >;
}

interface PolylineLike {
  setMap: (map: unknown) => void;
}

const RouteAndBoundsController: React.FC<RouteOverlayProps> = ({
  originLat,
  originLng,
  destLat,
  destLng,
  fitKey,
  restaurantLat,
  restaurantLng,
  onMetricsRef,
}) => {
  const map = useMap();
  const coreLib = useMapsLibrary('core');
  const routesLib = useMapsLibrary('routes');
  const mapsLib = useMapsLibrary('maps');
  const polylinesRef = useRef<PolylineLike[]>([]);
  const lastFitKeyRef = useRef<string>('');
  const lastRouteKeyRef = useRef<string>('');

  // Fit bounds when active order changes (using core library per CF6)
  useEffect(() => {
    if (!map || !coreLib || lastFitKeyRef.current === fitKey) return;
    lastFitKeyRef.current = fitKey;
    const bounds = new coreLib.LatLngBounds();
    bounds.extend({ lat: restaurantLat, lng: restaurantLng });
    bounds.extend({ lat: originLat, lng: originLng });
    bounds.extend({ lat: destLat, lng: destLng });
    map.fitBounds(bounds, { top: 56, right: 44, bottom: 56, left: 44 });
  }, [map, coreLib, fitKey, restaurantLat, restaurantLng, originLat, originLng, destLat, destLng]);

  // Quantize coordinates (~100m buckets) to avoid calling Routes API on tiny GPS jitter
  const routeKey = `${originLat.toFixed(3)},${originLng.toFixed(3)}->${destLat.toFixed(3)},${destLng.toFixed(3)}`;

  useEffect(() => {
    if (!map || !mapsLib) return;
    if (lastRouteKeyRef.current === routeKey) return;

    let cancelled = false;
    const clearLines = () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };

    const drawFallbackLine = () => {
      clearLines();
      const fallback = new mapsLib.Polyline({
        path: [
          { lat: originLat, lng: originLng },
          { lat: destLat, lng: destLng },
        ],
        geodesic: true,
        strokeColor: '#2563EB',
        strokeOpacity: 0.75,
        strokeWeight: 4,
        map,
      });
      polylinesRef.current = [fallback];
      const meters = haversineDistanceMeters(originLat, originLng, destLat, destLng);
      const km = Math.max(0.1, Number((meters / 1000).toFixed(2)));
      const mins = Math.max(2, Math.round((km / 24) * 60));
      onMetricsRef.current?.({ distanceKm: km, durationMins: mins });
    };

    const run = async () => {
      // Modern Routes API: Route.computeRoutes (never legacy DirectionsService)
      // Doc: https://developers.google.com/maps/documentation/javascript/routes?utm_campaign=gmp_mcp_codeassist_v1_aistudio
      const RouteCtor = (
        routesLib as unknown as {
          Route?: {
            computeRoutes: (req: Record<string, unknown>) => Promise<{
              routes?: Array<{
                distanceMeters?: number;
                durationMillis?: number;
                createPolylines?: (opts?: Record<string, unknown>) => PolylineLike[];
              }>;
            }>;
          };
        }
      )?.Route;

      if (!RouteCtor || typeof RouteCtor.computeRoutes !== 'function') {
        lastRouteKeyRef.current = routeKey;
        drawFallbackLine();
        return;
      }

      try {
        const result = await RouteCtor.computeRoutes({
          origin: { lat: originLat, lng: originLng },
          destination: { lat: destLat, lng: destLng },
          travelMode: 'DRIVING',
          fields: ['path', 'distanceMeters', 'durationMillis'],
        });
        if (cancelled) return;
        lastRouteKeyRef.current = routeKey;
        const primary = result?.routes?.[0];
        if (!primary) {
          drawFallbackLine();
          return;
        }
        clearLines();
        if (typeof primary.createPolylines === 'function') {
          const lines = primary.createPolylines({
            polylineOptions: {
              strokeColor: '#2563EB',
              strokeOpacity: 0.9,
              strokeWeight: 5,
            },
          });
          lines.forEach((l) => l.setMap(map));
          polylinesRef.current = lines;
        } else {
          drawFallbackLine();
        }
        if (typeof primary.distanceMeters === 'number') {
          const km = Math.max(0.1, Number((primary.distanceMeters / 1000).toFixed(2)));
          const mins =
            typeof primary.durationMillis === 'number'
              ? Math.max(1, Math.round(primary.durationMillis / 60000))
              : Math.max(2, Math.round((km / 24) * 60));
          onMetricsRef.current?.({ distanceKm: km, durationMins: mins });
        }
      } catch (err) {
        if (cancelled) return;
        lastRouteKeyRef.current = routeKey;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        drawFallbackLine();
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [map, mapsLib, routesLib, routeKey, originLat, originLng, destLat, destLng, onMetricsRef]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
};

export const LiveDeliveryMap: React.FC<LiveDeliveryMapProps> = ({
  restaurant,
  customer,
  rider,
  orderKey,
  heightClass = 'h-[340px] sm:h-[390px]',
  showNavigationLink = false,
  onRouteMetrics,
}) => {
  const [routeMetrics, setRouteMetrics] = useState<{ distanceKm: number; durationMins: number } | null>(
    null
  );
  const metricsCallbackRef = useRef<
    ((m: { distanceKm: number; durationMins: number }) => void) | undefined
  >(undefined);

  metricsCallbackRef.current = (m) => {
    setRouteMetrics(m);
    onRouteMetrics?.(m);
  };

  const activeOrigin = rider || restaurant;
  const activeCenter = useMemo(
    () => ({
      lat: rider?.lat ?? restaurant.lat,
      lng: rider?.lng ?? restaurant.lng,
    }),
    [rider?.lat, rider?.lng, restaurant.lat, restaurant.lng]
  );

  const navUrl = customer
    ? `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
        `${activeOrigin.lat},${activeOrigin.lng}`
      )}&destination=${encodeURIComponent(`${customer.lat},${customer.lng}`)}&travelmode=driving`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${restaurant.lat},${restaurant.lng}`
      )}`;

  if (!MAPS_API_KEY) {
    return (
      <div
        className={`${heightClass} w-full rounded-xl border border-slate-200 bg-slate-100 flex flex-col items-center justify-center p-6 text-center`}
      >
        <Navigation className="w-7 h-7 text-slate-400 mb-2" />
        <p className="text-xs font-semibold text-slate-700">
          Google Maps API key not configured yet
        </p>
        <p className="text-[11px] text-slate-500 mt-1 max-w-xs">
          Enable Google Maps in app Settings to display the interactive live tracking map.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className={`relative ${heightClass} w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100`}>
        <APIProvider apiKey={MAPS_API_KEY} language="en" region="IN">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={MAP_ATTRIBUTION_IDS}
            defaultCenter={activeCenter}
            defaultZoom={14}
            gestureHandling="greedy"
            disableDefaultUI={false}
            streetViewControl={false}
            mapTypeControl={false}
            className="w-full h-full"
          >
            {/* Restaurant HQ Marker */}
            <AdvancedMarker
              position={{ lat: restaurant.lat, lng: restaurant.lng }}
              title={restaurant.label || 'Spicy Bite Restaurant'}
            >
              <div className="flex flex-col items-center">
                <div className="w-9 h-9 rounded-full bg-slate-900 text-white border-2 border-white shadow-lg flex items-center justify-center">
                  <Store className="w-4 h-4" />
                </div>
                <span className="mt-0.5 px-1.5 py-0.5 rounded bg-slate-900/90 text-white text-[10px] font-semibold shadow whitespace-nowrap">
                  Kitchen
                </span>
              </div>
            </AdvancedMarker>

            {/* Customer Drop-Off Marker */}
            {customer && (
              <AdvancedMarker
                position={{ lat: customer.lat, lng: customer.lng }}
                title={customer.label || 'Customer Delivery Pin'}
              >
                <div className="flex flex-col items-center">
                  <div className="w-9 h-9 rounded-full bg-emerald-600 text-white border-2 border-white shadow-lg flex items-center justify-center">
                    <Home className="w-4 h-4" />
                  </div>
                  <span className="mt-0.5 px-1.5 py-0.5 rounded bg-emerald-700 text-white text-[10px] font-semibold shadow whitespace-nowrap">
                    {customer.isApproximate ? 'Drop (Approx)' : 'Drop Pin'}
                  </span>
                </div>
              </AdvancedMarker>
            )}

            {/* Live Rider Bike Marker */}
            {rider && (
              <AdvancedMarker
                position={{ lat: rider.lat, lng: rider.lng }}
                title={rider.label || 'Delivery Partner'}
                zIndex={30}
              >
                <div className="flex flex-col items-center">
                  <div className="w-10 h-10 rounded-full bg-blue-600 text-white border-2 border-white shadow-xl ring-4 ring-blue-500/30 flex items-center justify-center">
                    <Bike className="w-5 h-5" />
                  </div>
                  <span className="mt-0.5 px-1.5 py-0.5 rounded bg-blue-700 text-white text-[10px] font-bold shadow whitespace-nowrap">
                    {rider.label || 'Rider Live'}
                  </span>
                </div>
              </AdvancedMarker>
            )}

            {customer && (
              <RouteAndBoundsController
                originLat={activeOrigin.lat}
                originLng={activeOrigin.lng}
                destLat={customer.lat}
                destLng={customer.lng}
                fitKey={orderKey}
                restaurantLat={restaurant.lat}
                restaurantLng={restaurant.lng}
                onMetricsRef={metricsCallbackRef}
              />
            )}
          </GoogleMap>
        </APIProvider>

        {/* Live ETA / Distance Overlay Chip */}
        {routeMetrics && customer && (
          <div className="absolute top-3 left-3 bg-white/95 backdrop-blur border border-slate-200 rounded-lg px-3 py-1.5 shadow-md text-xs flex items-center gap-2.5">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                Est. ETA
              </span>
              <span className="font-mono font-extrabold text-slate-900">
                {routeMetrics.durationMins} min
              </span>
            </div>
            <div className="w-px h-6 bg-slate-200" />
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                Distance
              </span>
              <span className="font-mono font-bold text-blue-700">
                {routeMetrics.distanceKm} km
              </span>
            </div>
          </div>
        )}

        {showNavigationLink && customer && (
          <a
            href={navUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold shadow-lg hover:bg-slate-800"
          >
            <Navigation className="w-3.5 h-3.5" />
            Open Google Maps Navigation
          </a>
        )}
      </div>

      {customer?.isApproximate && (
        <p className="text-[11px] text-slate-500">
          Approximate delivery area shown near Gopiganj because the guest did not share an exact GPS pin.
        </p>
      )}
    </div>
  );
};
