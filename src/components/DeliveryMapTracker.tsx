import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Navigation } from 'lucide-react';

export interface RouteSummaryInfo {
  distanceMeters: number;
  durationMillis: number;
  etaMinutes: number;
  etaText: string;
  distanceText: string;
}

interface LatLngPoint {
  lat: number;
  lng: number;
}

interface DeliveryMapTrackerProps {
  driverPosition?: LatLngPoint | null;
  destinationPosition?: LatLngPoint | null;
  driverName?: string;
  destinationLabel?: string;
  pickMode?: 'none' | 'customer' | 'driver';
  onPickLocation?: (lat: number, lng: number) => void;
  onRouteSummary?: (summary: RouteSummaryInfo) => void;
  heightClassName?: string;
}

const DEFAULT_GT_CENTER: LatLngPoint = { lat: 14.6349, lng: -90.5069 };

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatEtaText(durationMillis: number): {
  etaMinutes: number;
  etaText: string;
} {
  const mins = Math.max(1, Math.round(durationMillis / 60000));
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return {
      etaMinutes: mins,
      etaText: rem > 0 ? `${hrs} h ${rem} min` : `${hrs} h`,
    };
  }
  return {
    etaMinutes: mins,
    etaText: `${mins} min`,
  };
}

function formatDistanceText(distanceMeters: number): string {
  if (distanceMeters < 1000) {
    return `${Math.max(1, Math.round(distanceMeters))} m`;
  }
  return `${(distanceMeters / 1000).toFixed(1)} km`;
}

function haversineMeters(a: LatLngPoint, b: LatLngPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function buildDriverIcon(driverName?: string): L.DivIcon {
  const firstWord = escapeHtml((driverName?.trim() || 'Repartidor').split(/\s+/)[0].slice(0, 14));
  return L.divIcon({
    className: 'kiosko-driver-marker',
    iconSize: [120, 44],
    iconAnchor: [60, 42],
    html: `
      <div style="display:flex;flex-direction:column;align-items:center;pointer-events:auto;">
        <div style="background:#124E3F;color:#FCD34D;border:2px solid #FFFFFF;border-radius:12px;padding:4px 10px;display:inline-flex;align-items:center;gap:5px;box-shadow:0 6px 14px rgba(17,24,21,0.28);font-family:inherit;font-size:11px;font-weight:800;white-space:nowrap;">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/>
            <path d="M15 18H9"/>
            <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/>
            <circle cx="17" cy="18" r="2"/>
            <circle cx="7" cy="18" r="2"/>
          </svg>
          <span>${firstWord}</span>
        </div>
        <div style="width:10px;height:10px;background:#124E3F;border-right:2px solid #FFFFFF;border-bottom:2px solid #FFFFFF;transform:rotate(45deg);margin-top:-5px;"></div>
      </div>
    `,
  });
}

function buildDestinationIcon(): L.DivIcon {
  return L.divIcon({
    className: 'kiosko-dest-marker',
    iconSize: [32, 42],
    iconAnchor: [16, 40],
    html: `
      <svg width="32" height="42" viewBox="0 0 32 42" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 4px 8px rgba(17,24,21,0.32));">
        <path d="M16 1C7.716 1 1 7.716 1 16C1 27.25 16 40.5 16 40.5C16 40.5 31 27.25 31 16C31 7.716 24.284 1 16 1Z" fill="#DC2626" stroke="#FFFFFF" stroke-width="2.2"/>
        <circle cx="16" cy="16" r="5.5" fill="#FFFFFF"/>
      </svg>
    `,
  });
}

export const DeliveryMapTracker: React.FC<DeliveryMapTrackerProps> = ({
  driverPosition,
  destinationPosition,
  driverName,
  destinationLabel,
  pickMode = 'none',
  onPickLocation,
  onRouteSummary,
  heightClassName = 'h-64 sm:h-72',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const driverMarkerRef = useRef<L.Marker | null>(null);
  const destMarkerRef = useRef<L.Marker | null>(null);
  const routeLayerRef = useRef<L.Polyline | null>(null);

  const pickModeRef = useRef(pickMode);
  const onPickLocationRef = useRef(onPickLocation);
  const onRouteSummaryRef = useRef(onRouteSummary);
  const lastRouteKeyRef = useRef<string | null>(null);
  const lastSingleCameraKeyRef = useRef<string | null>(null);

  const [routeNotice, setRouteNotice] = useState<string | null>(null);

  useEffect(() => {
    pickModeRef.current = pickMode;
    onPickLocationRef.current = onPickLocation;
    onRouteSummaryRef.current = onRouteSummary;
  });

  const driverLat =
    driverPosition && Number.isFinite(driverPosition.lat)
      ? driverPosition.lat
      : null;
  const driverLng =
    driverPosition && Number.isFinite(driverPosition.lng)
      ? driverPosition.lng
      : null;
  const destLat =
    destinationPosition && Number.isFinite(destinationPosition.lat)
      ? destinationPosition.lat
      : null;
  const destLng =
    destinationPosition && Number.isFinite(destinationPosition.lng)
      ? destinationPosition.lng
      : null;

  // Quantize to ~11m (4 decimals) so tiny GPS jitter doesn't spam OSRM
  const originKey =
    driverLat !== null && driverLng !== null
      ? `${driverLat.toFixed(4)},${driverLng.toFixed(4)}`
      : '';
  const destinationKey =
    destLat !== null && destLng !== null
      ? `${destLat.toFixed(4)},${destLng.toFixed(4)}`
      : '';

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const initialCenter: [number, number] =
      driverLat !== null && driverLng !== null
        ? [driverLat, driverLng]
        : destLat !== null && destLng !== null
          ? [destLat, destLng]
          : [DEFAULT_GT_CENTER.lat, DEFAULT_GT_CENTER.lng];

    const initialZoom =
      (driverLat !== null && driverLng !== null) ||
      (destLat !== null && destLng !== null)
        ? 15
        : 12;

    const map = L.map(el, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    map.on('click', (ev: L.LeafletMouseEvent) => {
      if (pickModeRef.current === 'none' || !onPickLocationRef.current) return;
      onPickLocationRef.current(ev.latlng.lat, ev.latlng.lng);
    });

    mapRef.current = map;

    const timerId = window.setTimeout(() => {
      map.invalidateSize();
    }, 180);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.invalidateSize();
          })
        : null;
    resizeObserver?.observe(el);

    return () => {
      window.clearTimeout(timerId);
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      driverMarkerRef.current = null;
      destMarkerRef.current = null;
      routeLayerRef.current = null;
      lastRouteKeyRef.current = null;
      lastSingleCameraKeyRef.current = null;
    };
    // Intentionally initialize once; coordinate updates are handled in dedicated effects
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update cursor hint when pickMode changes
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.style.cursor = pickMode !== 'none' ? 'crosshair' : '';
  }, [pickMode]);

  // Update driver marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (driverLat === null || driverLng === null) {
      if (driverMarkerRef.current) {
        driverMarkerRef.current.remove();
        driverMarkerRef.current = null;
      }
      return;
    }

    const icon = buildDriverIcon(driverName);
    if (!driverMarkerRef.current) {
      driverMarkerRef.current = L.marker([driverLat, driverLng], {
        icon,
        zIndexOffset: 500,
        title: driverName ? `Repartidor: ${driverName}` : 'Repartidor',
      }).addTo(map);
    } else {
      driverMarkerRef.current.setLatLng([driverLat, driverLng]);
      driverMarkerRef.current.setIcon(icon);
    }
  }, [driverLat, driverLng, driverName]);

  // Update destination marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (destLat === null || destLng === null) {
      if (destMarkerRef.current) {
        destMarkerRef.current.remove();
        destMarkerRef.current = null;
      }
      return;
    }

    if (!destMarkerRef.current) {
      destMarkerRef.current = L.marker([destLat, destLng], {
        icon: buildDestinationIcon(),
        title: destinationLabel || 'Destino de entrega',
      }).addTo(map);
    } else {
      destMarkerRef.current.setLatLng([destLat, destLng]);
    }
  }, [destLat, destLng, destinationLabel]);

  // Pan cleanly when only one endpoint exists
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (originKey && destinationKey) return;

    const singleKey = originKey || destinationKey;
    if (!singleKey || lastSingleCameraKeyRef.current === singleKey) return;

    const targetLat = driverLat ?? destLat;
    const targetLng = driverLng ?? destLng;
    if (targetLat !== null && targetLng !== null) {
      lastSingleCameraKeyRef.current = singleKey;
      const nextZoom = Math.max(map.getZoom() || 12, 15);
      map.setView([targetLat, targetLng], nextZoom, { animate: true });
    }
  }, [originKey, destinationKey, driverLat, driverLng, destLat, destLng]);

  // Compute free road route with OSRM + Haversine fallback when both endpoints exist
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!originKey || !destinationKey || driverLat === null || driverLng === null || destLat === null || destLng === null) {
      if (routeLayerRef.current) {
        routeLayerRef.current.remove();
        routeLayerRef.current = null;
      }
      lastRouteKeyRef.current = null;
      setRouteNotice(null);
      return;
    }

    const requestKey = `${originKey}->${destinationKey}`;
    if (lastRouteKeyRef.current === requestKey) return;
    lastRouteKeyRef.current = requestKey;

    const controller = new AbortController();
    const startPt: LatLngPoint = { lat: driverLat, lng: driverLng };
    const endPt: LatLngPoint = { lat: destLat, lng: destLng };

    const drawRoute = (
      latLngs: Array<[number, number]>,
      isFallback: boolean
    ) => {
      if (routeLayerRef.current) {
        routeLayerRef.current.remove();
      }
      const line = L.polyline(latLngs, {
        color: '#124E3F',
        weight: 5,
        opacity: isFallback ? 0.72 : 0.92,
        dashArray: isFallback ? '8 8' : undefined,
      }).addTo(map);
      routeLayerRef.current = line;
      map.fitBounds(line.getBounds(), { padding: [44, 44], maxZoom: 16 });
    };

    const applyHaversineFallback = () => {
      const straightMeters = haversineMeters(startPt, endPt);
      const estimatedRoadMeters = Math.round(straightMeters * 1.3);
      // Assume ~25 km/h (~6.94 m/s) average urban delivery speed
      const estimatedDurationMs = Math.max(
        60000,
        (estimatedRoadMeters / 6.94) * 1000
      );
      const { etaMinutes, etaText } = formatEtaText(estimatedDurationMs);
      const distanceText = formatDistanceText(estimatedRoadMeters);

      drawRoute(
        [
          [startPt.lat, startPt.lng],
          [endPt.lat, endPt.lng],
        ],
        true
      );
      setRouteNotice(
        'Ruta estimada en línea directa (servidor de calles ocupado).'
      );
      onRouteSummaryRef.current?.({
        distanceMeters: estimatedRoadMeters,
        durationMillis: estimatedDurationMs,
        etaMinutes,
        etaText,
        distanceText,
      });
    };

    const url = `https://router.project-osrm.org/route/v1/driving/${encodeURIComponent(
      String(startPt.lng)
    )},${encodeURIComponent(String(startPt.lat))};${encodeURIComponent(
      String(endPt.lng)
    )},${encodeURIComponent(
      String(endPt.lat)
    )}?overview=full&geometries=geojson`;

    fetch(url, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
        return res.json();
      })
      .then(
        (data: {
          code?: string;
          routes?: Array<{
            distance?: number;
            duration?: number;
            geometry?: { coordinates?: Array<[number, number]> };
          }>;
        }) => {
          if (controller.signal.aborted) return;
          const primary = data.routes?.[0];
          const coords = primary?.geometry?.coordinates;
          if (!primary || !coords || coords.length < 2) {
            applyHaversineFallback();
            return;
          }

          const latLngs: Array<[number, number]> = coords.map(([lng, lat]) => [
            lat,
            lng,
          ]);
          const distanceMeters = Math.max(0, Number(primary.distance) || 0);
          const durationMillis = Math.max(
            60000,
            (Number(primary.duration) || 0) * 1000
          );
          const { etaMinutes, etaText } = formatEtaText(durationMillis);
          const distanceText = formatDistanceText(distanceMeters);

          drawRoute(latLngs, false);
          setRouteNotice(null);
          onRouteSummaryRef.current?.({
            distanceMeters,
            durationMillis,
            etaMinutes,
            etaText,
            distanceText,
          });
        }
      )
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        applyHaversineFallback();
      });

    return () => {
      controller.abort();
    };
  }, [originKey, destinationKey, driverLat, driverLng, destLat, destLng]);

  return (
    <div className="space-y-1.5">
      <div
        className={`relative isolate z-0 ${heightClassName} w-full rounded-2xl overflow-hidden border border-[#124E3F]/15 bg-[#F4F7F4]`}
      >
        <div ref={containerRef} className="w-full h-full" />

        {pickMode !== 'none' && (
          <div className="pointer-events-none absolute bottom-3 left-2.5 right-2.5 z-[500] flex justify-center">
            <div className="rounded-xl bg-[#111815]/88 backdrop-blur-xs text-white px-3 py-1.5 text-[11px] font-semibold flex items-center gap-1.5 shadow-md">
              <Navigation className="w-3.5 h-3.5 text-[#FCD34D] shrink-0" />
              <span>
                {pickMode === 'driver'
                  ? 'Toca cualquier punto del mapa para ajustar la ubicación del repartidor'
                  : 'Toca el mapa para fijar el punto exacto de entrega'}
              </span>
            </div>
          </div>
        )}
      </div>

      {routeNotice && (
        <p className="text-[11px] font-medium text-[#124E3F]/80">
          {routeNotice}
        </p>
      )}
    </div>
  );
};
