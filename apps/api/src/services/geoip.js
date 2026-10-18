import { isIP } from 'node:net';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import maxmind from 'maxmind';
const require = createRequire(import.meta.url);
const { find: findTimezones } = require('geo-tz');
let reader = null;
export async function initGeoip() {
  if (process.env.GEOIP_ENABLED === 'false') return;
  const path = process.env.GEOIP_DB_PATH
    ? resolve(process.env.GEOIP_DB_PATH)
    : fileURLToPath(new URL('../../data/geoip/city.mmdb', import.meta.url));
  try {
    reader = await maxmind.open(path);
    console.info('[geoip] Local database ready');
  } catch {
    reader = null;
    console.warn('[geoip] Database unavailable; geolocation disabled until restart');
  }
}
function lookup(ip) {
  if (!reader || !isIP(ip)) return null;
  try {
    const data = reader.get(ip);
    if (!data) return null;
    const name = x => x?.names?.ru || x?.names?.en || null;
    const latitude = data.location?.latitude ?? null;
    const longitude = data.location?.longitude ?? null;
    let timezone = data.location?.time_zone || null;
    let timezoneSource = timezone ? 'database' : null;
    let timezoneCandidates = timezone ? [timezone] : [];
    if (!timezone && Number.isFinite(latitude) && Number.isFinite(longitude)
        && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
      try {
        timezoneCandidates = findTimezones(latitude, longitude);
        if (timezoneCandidates.length === 1) {
          timezone = timezoneCandidates[0];
          timezoneSource = 'coordinates';
        }
      } catch { /* Optional enrichment must not interrupt the lookup. */ }
    }
    const radius = data.location?.accuracy_radius;
    const accuracyRadiusKm = Number.isFinite(radius) && radius >= 0 ? radius : null;
    return {
      countryCode: data.country?.iso_code || null,
      country: name(data.country),
      region: name(data.subdivisions?.[0]),
      city: name(data.city),
      latitude, longitude,
      timezone, timezoneSource, timezoneCandidates,
      accuracyRadiusKm,
      accuracyRadiusSource: accuracyRadiusKm !== null ? 'database' : null,
      accuracyRadiusStatus: accuracyRadiusKm !== null ? 'available' : 'not_provided'
    };
  } catch { return null; }
}
export function geoipMiddleware(req, _res, next) {
  let loaded = false;
  let result = null;
  Object.defineProperty(req, 'geoip', {
    configurable: true,
    get() {
      if (!loaded) {
        loaded = true;
        let ip = req.ip || '';
        if (ip.startsWith('::ffff:') && isIP(ip.slice(7)) === 4) ip = ip.slice(7);
        result = lookup(ip);
      }
      return result;
    }
  });
  next();
}
