import { useCallback, useEffect, useRef, useState } from 'react';
import type { GeoLocationData } from '../types/safety';
import {
  classifyLocationAccuracy,
  getGeoErrorInfo,
  validateCoordinates,
} from '../utils/locationHelpers';

export type LocationStatus = 'idle' | 'locating' | 'active' | 'denied' | 'unavailable' | 'error';

const LAST_KNOWN_KEY = 'abhaya2_last_known_location';

function loadLastKnown(): GeoLocationData | null {
  try {
    const raw = localStorage.getItem(LAST_KNOWN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GeoLocationData>;
    const check = validateCoordinates(parsed.latitude, parsed.longitude, parsed.accuracy);
    if (check.valid) {
      return {
        latitude: parsed.latitude as number,
        longitude: parsed.longitude as number,
        accuracy: check.accuracy,
        speed: typeof parsed.speed === 'number' && Number.isFinite(parsed.speed) ? parsed.speed : null,
        heading:
          typeof parsed.heading === 'number' && Number.isFinite(parsed.heading)
            ? parsed.heading
            : null,
        timestamp:
          typeof parsed.timestamp === 'number' && Number.isFinite(parsed.timestamp)
            ? parsed.timestamp
            : Date.now(),
      };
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
  const mountedRef = useRef(true);

  const clearWatchInternal = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      try {
        navigator.geolocation.clearWatch(watchIdRef.current);
      } catch {
        // ignore geolocation cleanup errors
      }
      watchIdRef.current = null;
    }
  }, []);

  const handleSuccess = useCallback((position: GeolocationPosition): GeoLocationData => {
    const next: GeoLocationData = {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracy: Math.max(0, Math.round(position.coords.accuracy)),
      speed: position.coords.speed,
      heading: position.coords.heading,
      timestamp: position.timestamp || Date.now(),
    };
    try {
      localStorage.setItem(LAST_KNOWN_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    if (mountedRef.current) {
      setLocation(next);
      setLastKnownLocation(next);
      setStatus('active');
      setErrorMessage('');
    }
    return next;
  }, []);

  const handleError = useCallback(
    (err: GeolocationPositionError, stopActiveWatch = true) => {
      if (stopActiveWatch) {
        clearWatchInternal();
      }
      if (!mountedRef.current) return;
      const info = getGeoErrorInfo(err.code);
      setStatus(info.status);
      setErrorMessage(info.message);
      if (stopActiveWatch) {
        setIsWatching(false);
      }
    },
    [clearWatchInternal]
  );

  const requestOnce = useCallback((): Promise<GeoLocationData | null> => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      if (mountedRef.current) {
        setStatus('unavailable');
        setErrorMessage('Geolocation is not supported on this device or browser.');
      }
      return Promise.resolve(null);
    }
    if (mountedRef.current) {
      setStatus('locating');
      setErrorMessage('');
    }
    return new Promise((resolve) => {
      try {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            resolve(handleSuccess(pos));
          },
          (err) => {
            handleError(err, false);
            resolve(null);
          },
          { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
        );
      } catch {
        if (mountedRef.current) {
          setStatus('error');
          setErrorMessage('Could not access GPS on this device or browser.');
        }
        resolve(null);
      }
    });
  }, [handleError, handleSuccess]);

  const stopWatching = useCallback(() => {
    clearWatchInternal();
    if (mountedRef.current) {
      setIsWatching(false);
    }
  }, [clearWatchInternal]);

  const startWatching = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      if (mountedRef.current) {
        setStatus('unavailable');
        setErrorMessage('Geolocation is not supported on this device or browser.');
      }
      return;
    }
    clearWatchInternal();
    if (mountedRef.current) {
      setStatus('locating');
      setErrorMessage('');
    }
    try {
      const id = navigator.geolocation.watchPosition(
        (pos) => {
          handleSuccess(pos);
        },
        (err) => {
          handleError(err, true);
        },
        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 3000,
        }
      );
      watchIdRef.current = id;
      if (mountedRef.current) {
        setIsWatching(true);
      }
    } catch {
      if (mountedRef.current) {
        setStatus('error');
        setErrorMessage('Could not start live GPS tracking on this device or browser.');
        setIsWatching(false);
      }
    }
  }, [clearWatchInternal, handleError, handleSuccess]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearWatchInternal();
    };
  }, [clearWatchInternal]);

  const clearLastKnownLocation = useCallback(() => {
    try {
      localStorage.removeItem(LAST_KNOWN_KEY);
    } catch {
      // ignore storage errors
    }
    if (mountedRef.current) {
      setLocation(null);
      setLastKnownLocation(null);
      setStatus('idle');
      setErrorMessage('');
    }
  }, []);

  const accuracyLevel = classifyLocationAccuracy((location ?? lastKnownLocation)?.accuracy);
  const isLowAccuracy = accuracyLevel === 'poor';

  return {
    location,
    lastKnownLocation,
    status,
    errorMessage,
    isWatching,
    accuracyLevel,
    isLowAccuracy,
    requestOnce,
    startWatching,
    stopWatching,
    clearLastKnownLocation,
  };
}
