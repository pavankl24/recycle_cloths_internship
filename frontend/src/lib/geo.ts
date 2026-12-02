/**
 * Device location → address suggestion.
 *
 * 1. The browser asks the user for permission (Geolocation API).
 * 2. The coordinates are turned into an address with OpenStreetMap's free
 *    Nominatim service (https://nominatim.org). Its usage policy allows light,
 *    user-initiated lookups like this one (at most 1 request per second, and
 *    the browser sends the site's Referer). Only the coordinates are sent.
 * The user always reviews and can edit the suggested address before saving.
 */

export interface LocatedAddress {
  line1: string;
  city: string;
  pincode: string;
  lat: number;
  lng: number;
}

export type GeoErrorCode = 'unsupported' | 'denied' | 'unavailable' | 'timeout' | 'lookup_failed';

export class GeoError extends Error {
  constructor(public readonly code: GeoErrorCode, message: string) {
    super(message);
  }
}

export const geoErrorMessage: Record<GeoErrorCode, string> = {
  unsupported: 'This browser cannot share your location. Please type the address instead.',
  denied: 'Location permission was blocked. You can allow it from the lock icon in the address bar, or type the address instead.',
  unavailable: 'We couldn’t get your location. Check that location (GPS) is turned on, or type the address.',
  timeout: 'Getting your location took too long. Please try again or type the address.',
  lookup_failed: 'We found your location but couldn’t look up the address. Please type it in.',
};

/** Current permission state without prompting ("prompt" when unknown). */
export async function locationPermission(): Promise<PermissionState | 'unsupported'> {
  if (!('geolocation' in navigator)) return 'unsupported';
  try {
    return (await navigator.permissions.query({ name: 'geolocation' })).state;
  } catch {
    return 'prompt';
  }
}

function currentPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new GeoError('unsupported', geoErrorMessage.unsupported));
    navigator.geolocation.getCurrentPosition(resolve, (err) => {
      const code: GeoErrorCode = err.code === err.PERMISSION_DENIED ? 'denied' : err.code === err.TIMEOUT ? 'timeout' : 'unavailable';
      reject(new GeoError(code, geoErrorMessage[code]));
    }, { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 });
  });
}

interface NominatimAddress {
  house_number?: string;
  building?: string;
  road?: string;
  neighbourhood?: string;
  suburb?: string;
  quarter?: string;
  city_district?: string;
  city?: string;
  town?: string;
  village?: string;
  county?: string;
  state_district?: string;
  postcode?: string;
}

/** Asks for location permission (if needed), then reverse-geocodes it. */
export async function locateAddress(): Promise<LocatedAddress> {
  const pos = await currentPosition();
  const lat = Number(pos.coords.latitude.toFixed(6));
  const lng = Number(pos.coords.longitude.toFixed(6));

  let a: NominatimAddress;
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=en&lat=${lat}&lon=${lng}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(String(res.status));
    a = ((await res.json()) as { address?: NominatimAddress }).address ?? {};
  } catch {
    throw new GeoError('lookup_failed', geoErrorMessage.lookup_failed);
  }

  const street = [a.house_number ?? a.building, a.road].filter(Boolean).join(' ');
  const area = a.neighbourhood ?? a.suburb ?? a.quarter ?? a.city_district;
  const line1 = [street, area].filter(Boolean).join(', ');
  const city = a.city ?? a.town ?? a.village ?? a.state_district ?? a.county ?? '';
  const pincode = (a.postcode ?? '').replace(/\s+/g, '');
  return { line1, city, pincode: /^[1-9]\d{5}$/.test(pincode) ? pincode : '', lat, lng };
}
