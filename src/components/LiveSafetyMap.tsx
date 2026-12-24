import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useLanguage } from '../context/LanguageContext';
import type { GeoLocationData } from '../types/safety';

interface LiveSafetyMapProps {
  currentLocation: GeoLocationData | null;
  lastKnownLocation: GeoLocationData | null;
  destination: { name: string; lat: number; lng: number } | null;
  isSharing: boolean;
  onSelectDestination?: (lat: number, lng: number) => void;
}

const INDIA_CENTER: [number, number] = [20.5937, 78.9629];

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function LiveSafetyMap({
  currentLocation,
  lastKnownLocation,
  destination,
  isSharing,
  onSelectDestination,
}: LiveSafetyMapProps) {
  const { t } = useLanguage();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const accuracyCircleRef = useRef<L.Circle | null>(null);
  const destMarkerRef = useRef<L.Marker | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);
  const callbackRef = useRef(onSelectDestination);
  callbackRef.current = onSelectDestination;

  const activePoint = currentLocation ?? lastKnownLocation;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: activePoint ? [activePoint.latitude, activePoint.longitude] : INDIA_CENTER,
      zoom: activePoint ? 15 : 5,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    }).addTo(map);

    map.on('click', (event: L.LeafletMouseEvent) => {
      callbackRef.current?.(event.latlng.lat, event.latlng.lng);
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      userMarkerRef.current = null;
      accuracyCircleRef.current = null;
      destMarkerRef.current = null;
      routeLineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update user marker, accuracy circle, destination marker, and route polyline
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (activePoint) {
      const latlng: [number, number] = [activePoint.latitude, activePoint.longitude];
      const isLive = Boolean(currentLocation);
      const color = isSharing ? '#EF4444' : isLive ? '#8B5CF6' : '#64748B';

      const userIcon = L.divIcon({
        className: 'abhaya-user-pin',
        html: `<div style="width:20px;height:20px;border-radius:9999px;background:${color};border:3px solid #ffffff;box-shadow:0 0 12px rgba(0,0,0,0.65);"></div>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      });

      if (!userMarkerRef.current) {
        userMarkerRef.current = L.marker(latlng, { icon: userIcon }).addTo(map);
      } else {
        userMarkerRef.current.setLatLng(latlng);
        userMarkerRef.current.setIcon(userIcon);
      }

      userMarkerRef.current.bindPopup(
        `<div style="font-size:12px;line-height:1.45;">
          <strong>${isSharing ? 'Live shared location' : isLive ? 'Current GPS location' : 'Last known location'}</strong><br/>
          ${activePoint.latitude.toFixed(5)}, ${activePoint.longitude.toFixed(5)}<br/>
          Accuracy: &plusmn;${activePoint.accuracy} m
        </div>`
      );

      if (!accuracyCircleRef.current) {
        accuracyCircleRef.current = L.circle(latlng, {
          radius: Math.max(15, Math.min(activePoint.accuracy, 2000)),
          color,
          fillColor: color,
          fillOpacity: 0.14,
          weight: 1.5,
        }).addTo(map);
      } else {
        accuracyCircleRef.current.setLatLng(latlng);
        accuracyCircleRef.current.setRadius(Math.max(15, Math.min(activePoint.accuracy, 2000)));
        accuracyCircleRef.current.setStyle({ color, fillColor: color });
      }
    }

    if (destination) {
      const destLatLng: [number, number] = [destination.lat, destination.lng];
      const destIcon = L.divIcon({
        className: 'abhaya-dest-pin',
        html: `<div style="width:18px;height:18px;border-radius:4px;transform:rotate(45deg);background:#10B981;border:2.5px solid #ffffff;box-shadow:0 0 10px rgba(0,0,0,0.6);"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      if (!destMarkerRef.current) {
        destMarkerRef.current = L.marker(destLatLng, { icon: destIcon }).addTo(map);
      } else {
        destMarkerRef.current.setLatLng(destLatLng);
      }
      const safeDestLabel = escapeHtml(
        destination.name || `${destination.lat.toFixed(4)}, ${destination.lng.toFixed(4)}`
      );
      destMarkerRef.current.bindPopup(
        `<div style="font-size:12px;"><strong>Destination</strong><br/>${safeDestLabel}</div>`
      );
    } else if (destMarkerRef.current) {
      destMarkerRef.current.remove();
      destMarkerRef.current = null;
    }

    if (activePoint && destination) {
      const points: [number, number][] = [
        [activePoint.latitude, activePoint.longitude],
        [destination.lat, destination.lng],
      ];
      if (!routeLineRef.current) {
        routeLineRef.current = L.polyline(points, {
          color: '#A78BFA',
          weight: 3,
          dashArray: '8 8',
          opacity: 0.85,
        }).addTo(map);
      } else {
        routeLineRef.current.setLatLngs(points);
      }
      map.fitBounds(L.latLngBounds(points), {
        padding: [48, 48],
        maxZoom: 15,
      });
    } else {
      if (routeLineRef.current) {
        routeLineRef.current.remove();
        routeLineRef.current = null;
      }
      if (activePoint) {
        map.setView([activePoint.latitude, activePoint.longitude], Math.max(map.getZoom(), 14));
      }
    }
  }, [activePoint, currentLocation, destination, isSharing]);

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    if (activePoint && destination) {
      map.fitBounds(
        [
          [activePoint.latitude, activePoint.longitude],
          [destination.lat, destination.lng],
        ],
        { padding: [48, 48], maxZoom: 15 }
      );
    } else if (activePoint) {
      map.setView([activePoint.latitude, activePoint.longitude], 15);
    } else {
      map.setView(INDIA_CENTER, 5);
    }
  };

  return (
    <div className="relative w-full h-full min-h-[380px] rounded-2xl overflow-hidden border border-white/10 bg-[#0F172A]">
      <div ref={containerRef} className="w-full h-full min-h-[380px]" />

      <button
        type="button"
        onClick={handleRecenter}
        title={t('mapRecenter')}
        aria-label={t('mapRecenter')}
        className="absolute top-3 end-3 z-[400] min-h-[40px] min-w-[40px] rounded-lg bg-[#131C31]/95 hover:bg-[#1C2742] text-white border border-white/15 flex items-center justify-center shadow-lg transition-colors"
      >
        <Crosshair className="w-4 h-4" />
      </button>

      {onSelectDestination && (
        <div className="pointer-events-none absolute bottom-7 start-3 z-[400] bg-[#0B1120]/85 border border-white/12 rounded-md px-2.5 py-1 text-[11px] text-slate-200 backdrop-blur-sm">
          {t('mapTapDestinationHint')}
        </div>
      )}
    </div>
  );
}
