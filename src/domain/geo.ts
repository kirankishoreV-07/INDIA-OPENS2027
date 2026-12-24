import type { City } from "./types";

/** Average scooter speed in city traffic. */
const KMPH = 20;

/** Default delivery point per city: the middle of that city's restaurants in the dataset. */
export const CITY_CENTRES: Record<City, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (x: number) => (x * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** ETA = preparation time + travel time from restaurant to address. */
export function etaMinutes(prepMinutes: number, from: { lat: number; lng: number }, to: { lat: number; lng: number }) {
  return prepMinutes + Math.ceil((distanceKm(from, to) / KMPH) * 60);
}
