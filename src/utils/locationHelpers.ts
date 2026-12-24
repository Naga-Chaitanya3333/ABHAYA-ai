export const POOR_ACCURACY_THRESHOLD_METERS = 150;
export const VERY_POOR_ACCURACY_THRESHOLD_METERS = 500;

export type LocationAccuracyLevel = 'good' | 'fair' | 'poor' | 'unknown';
export type GeoErrorStatus = 'denied' | 'unavailable' | 'error';

export function validateCoordinates(
  latitude: unknown,
  longitude: unknown,
  accuracy?: unknown
): { valid: boolean; accuracy: number } {
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return { valid: false, accuracy: 0 };
  }
  const normalizedAccuracy =
    typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy >= 0
      ? Math.min(100_000, Math.round(accuracy))
      : 0;
  return { valid: true, accuracy: normalizedAccuracy };
}

export function classifyLocationAccuracy(accuracyMeters: number | undefined | null): LocationAccuracyLevel {
  if (typeof accuracyMeters !== 'number' || !Number.isFinite(accuracyMeters) || accuracyMeters <= 0) {
    return 'unknown';
  }
  if (accuracyMeters <= 35) return 'good';
  if (accuracyMeters <= POOR_ACCURACY_THRESHOLD_METERS) return 'fair';
  return 'poor';
}

export function getGeoErrorInfo(code: number): { status: GeoErrorStatus; message: string } {
  // Standard W3C GeolocationPositionError codes: 1=PERMISSION_DENIED, 2=POSITION_UNAVAILABLE, 3=TIMEOUT
  if (code === 1) {
    return {
      status: 'denied',
      message:
        'Location access was denied. Enable location permissions in your browser settings to share live GPS coordinates.',
    };
  }
  if (code === 2) {
    return {
      status: 'unavailable',
      message:
        'GPS signal is currently unavailable or disabled. Check device Location Services or move near an open area.',
    };
  }
  return {
    status: 'error',
    message: 'Location request timed out. Please retry in a moment.',
  };
}
