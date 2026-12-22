import { useCallback, useEffect, useRef, useState } from 'react';
import type { GeoLocationData } from '../types/safety';

export type LocationStatus = 'idle' | 'locating' | 'active' | 'denied' | 'unavailable' | 'error';

const LAST_KNOWN_KEY = 'abhaya2_last_known_location';

function loadLastKnown(): GeoLocationData | null {
  try {
    const raw = localStorage.getItem(LAST_KNOWN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GeoLocationData;
    if (typeof parsed.latitude === 'number' && typeof parsed.longitude === 'number') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function useLocationTracker() {
  const [location, setLocation] = useState<GeoLocationData | null>(null);
  const [lastKnownLocation, setLastKnownLocation] = useState<GeoLocationData | null>(() =>
    loadLastKnown()
  );
  const [status, setStatus] = useState<LocationStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isWatching, setIsWatching] = useState(false);
  const watchIdRef = useRef<number | null>(null);

  const handleSuccess = useCallback((position: GeolocationPosition) => {
    const next: GeoLocationData = {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracy: Math.round(position.coords.accuracy),
      speed: position.coords.speed,
      heading: position.coords.heading,
      timestamp: position.timestamp || Date.now(),
    };
    setLocation(next);
    setLastKnownLocation(next);
    try {
      localStorage.setItem(LAST_KNOWN_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    setStatus('active');
    setErrorMessage('');
  }, []);

  const handleError = useCallback((err: GeolocationPositionError) => {
    if (err.code === err.PERMISSION_DENIED) {
      setStatus('denied');
      setErrorMessage(
        'Location access was denied. Enable location permissions in your browser settings to share live GPS coordinates.'
      );
    } else if (err.code === err.POSITION_UNAVAILABLE) {
      setStatus('unavailable');
      setErrorMessage('GPS signal is currently unavailable. Try moving near a window or open area.');
    } else {
      setStatus('error');
      setErrorMessage('Location request timed out. Please retry in a moment.');
    }
    setIsWatching(false);
  }, []);

  const requestOnce = useCallback((): Promise<GeoLocationData | null> => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('unavailable');
      setErrorMessage('Geolocation is not supported on this device or browser.');
      return Promise.resolve(null);
    }
    setStatus('locating');
    setErrorMessage('');
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const data: GeoLocationData = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy),
            speed: pos.coords.speed,
            heading: pos.coords.heading,
            timestamp: pos.timestamp || Date.now(),
          };
          handleSuccess(pos);
          resolve(data);
        },
        (err) => {
          handleError(err);
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
      );
    });
  }, [handleError, handleSuccess]);

  const stopWatching = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsWatching(false);
  }, []);

  const startWatching = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('unavailable');
      setErrorMessage('Geolocation is not supported on this device or browser.');
      return;
    }
    stopWatching();
    setStatus('locating');
    setErrorMessage('');
    const id = navigator.geolocation.watchPosition(handleSuccess, handleError, {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 3000,
    });
    watchIdRef.current = id;
    setIsWatching(true);
  }, [handleError, handleSuccess, stopWatching]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  return {
    location,
    lastKnownLocation,
    status,
    errorMessage,
    isWatching,
    requestOnce,
    startWatching,
    stopWatching,
  };
}
