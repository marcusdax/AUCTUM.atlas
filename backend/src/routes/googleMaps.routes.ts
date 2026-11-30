/**
 * Google Maps Platform proxy routes.
 *
 * All Google API calls go through the backend so the API key stays server-side.
 * Endpoints:
 *   GET /google-maps/autocomplete?input=...&sessiontoken=...
 *   GET /google-maps/place-details?place_id=...&sessiontoken=...
 *   GET /google-maps/geocode?address=...
 *   GET /google-maps/streetview?location=lat,lng | address=...&size=WxH
 *   GET /google-maps/tiles/session?mapType=roadmap|satellite
 *   GET /google-maps/tiles/:z/:x/:y?session=...
 */
import { Router, Request, Response, NextFunction } from 'express';
import { AuthRequest } from '../middleware/auth';

const router = Router();

const GOOGLE_API_KEY = process.env.GOOGLE_MAPS_API_KEY?.trim() ?? '';

function requireKey(_req: Request, res: Response, next: NextFunction) {
  if (!GOOGLE_API_KEY) {
    res.status(503).json({ error: 'Google Maps API key not configured' });
    return;
  }
  next();
}

router.use(requireKey);

/**
 * GET /google-maps/autocomplete — Places Autocomplete (New)
 * Proxies to Google Places Autocomplete and returns structured suggestions.
 */
router.get('/autocomplete', async (req: AuthRequest, res, next) => {
  try {
    const input = String(req.query.input ?? '').trim();
    if (!input) {
      res.json({ predictions: [] });
      return;
    }
    const sessiontoken = req.query.sessiontoken ? `&sessiontoken=${req.query.sessiontoken}` : '';
    const url =
      `https://maps.googleapis.com/maps/api/place/autocomplete/json` +
      `?input=${encodeURIComponent(input)}` +
      `&types=address` +
      `&components=country:us` +
      `&key=${GOOGLE_API_KEY}` +
      sessiontoken;

    const response = await fetch(url);
    const data = await response.json();
    res.json({
      predictions: ((data as { predictions?: Array<{ place_id: string; description: string; structured_formatting?: { main_text: string; secondary_text: string } }> }).predictions ?? []).map((p) => ({
        placeId: p.place_id,
        description: p.description,
        mainText: p.structured_formatting?.main_text ?? p.description,
        secondaryText: p.structured_formatting?.secondary_text ?? '',
      })),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /google-maps/place-details — Place Details (geometry + formatted address)
 */
router.get('/place-details', async (req: AuthRequest, res, next) => {
  try {
    const placeId = String(req.query.place_id ?? '').trim();
    if (!placeId) {
      res.status(400).json({ error: 'place_id is required' });
      return;
    }
    const sessiontoken = req.query.sessiontoken ? `&sessiontoken=${req.query.sessiontoken}` : '';
    const url =
      `https://maps.googleapis.com/maps/api/place/details/json` +
      `?place_id=${encodeURIComponent(placeId)}` +
      `&fields=geometry,formatted_address,address_components` +
      `&key=${GOOGLE_API_KEY}` +
      sessiontoken;

    const response = await fetch(url);
    const data = (await response.json()) as {
      result?: {
        geometry?: { location?: { lat: number; lng: number } };
        formatted_address?: string;
        address_components?: Array<{ long_name: string; short_name: string; types: string[] }>;
      };
    };
    const result = data.result;
    res.json({
      lat: result?.geometry?.location?.lat ?? null,
      lng: result?.geometry?.location?.lng ?? null,
      formattedAddress: result?.formatted_address ?? null,
      addressComponents: result?.address_components ?? [],
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /google-maps/geocode — Geocoding API
 */
router.get('/geocode', async (req: AuthRequest, res, next) => {
  try {
    const address = String(req.query.address ?? '').trim();
    const latlng = String(req.query.latlng ?? '').trim();
    if (!address && !latlng) {
      res.status(400).json({ error: 'address or latlng is required' });
      return;
    }
    const param = address
      ? `address=${encodeURIComponent(address)}`
      : `latlng=${encodeURIComponent(latlng)}`;
    const url = `https://maps.googleapis.com/maps/api/geocode/json?${param}&key=${GOOGLE_API_KEY}`;
    const response = await fetch(url);
    const data = (await response.json()) as {
      results?: Array<{
        geometry?: { location?: { lat: number; lng: number } };
        formatted_address?: string;
        address_components?: Array<{ long_name: string; short_name: string; types: string[] }>;
      }>;
    };
    const results = (data.results ?? []).map((r) => ({
      lat: r.geometry?.location?.lat ?? null,
      lng: r.geometry?.location?.lng ?? null,
      formattedAddress: r.formatted_address ?? null,
      addressComponents: r.address_components ?? [],
    }));
    res.json({ results });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /google-maps/streetview — Street View Static API (proxied image)
 * Returns the JPEG image directly so the frontend never sees the key.
 */
router.get('/streetview', async (req: AuthRequest, res, next) => {
  try {
    const size = String(req.query.size || '600x400');
    const location = String(req.query.location ?? '').trim();
    const address = String(req.query.address ?? '').trim();
    if (!location && !address) {
      res.status(400).json({ error: 'location (lat,lng) or address is required' });
      return;
    }
    const locParam = location
      ? `location=${encodeURIComponent(location)}`
      : `location=${encodeURIComponent(address)}`;
    const url =
      `https://maps.googleapis.com/maps/api/streetview` +
      `?size=${encodeURIComponent(size)}` +
      `&${locParam}` +
      `&key=${GOOGLE_API_KEY}` +
      `&return_error_code=true`;

    const response = await fetch(url);
    if (!response.ok) {
      res.status(response.status).json({ error: 'Street View image not available' });
      return;
    }
    const contentType = response.headers.get('content-type') ?? 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    const buffer = Buffer.from(await response.arrayBuffer());
    res.send(buffer);
  } catch (error) {
    next(error);
  }
});

/**
 * GET /google-maps/tiles/session — Create a Map Tiles API session token.
 * mapType: roadmap | satellite | terrain | streetview (default: roadmap)
 */
router.get('/tiles/session', async (req: AuthRequest, res, next) => {
  try {
    const mapType = String(req.query.mapType ?? 'roadmap');
    const allowed = ['roadmap', 'satellite', 'terrain', 'streetview'];
    if (!allowed.includes(mapType)) {
      res.status(400).json({ error: `mapType must be one of: ${allowed.join(', ')}` });
      return;
    }
    const url = `https://tile.googleapis.com/v1/createSession?key=${GOOGLE_API_KEY}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mapType,
        language: 'en-US',
        region: 'US',
      }),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      res.status(response.status).json({ error: `Map Tiles session creation failed`, detail: text.slice(0, 200) });
      return;
    }
    const data = (await response.json()) as { session?: string; expiry?: string };
    res.json({ session: data.session, expiry: data.expiry });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /google-maps/tiles/:z/:x/:y — Proxy a single map tile (raster).
 * Requires ?session=... from the /tiles/session endpoint.
 */
router.get('/tiles/:z/:x/:y', async (req: AuthRequest, res, next) => {
  try {
    const { z, x, y } = req.params;
    const session = String(req.query.session ?? '').trim();
    if (!session) {
      res.status(400).json({ error: 'session query parameter is required' });
      return;
    }
    if (!/^\d+$/.test(z) || !/^\d+$/.test(x) || !/^\d+$/.test(y)) {
      res.status(400).json({ error: 'z, x, y must be integers' });
      return;
    }
    const url = `https://tile.googleapis.com/v1/2dtiles/${z}/${x}/${y}?session=${encodeURIComponent(session)}&key=${GOOGLE_API_KEY}`;
    const response = await fetch(url);
    if (!response.ok) {
      res.status(response.status).end();
      return;
    }
    const contentType = response.headers.get('content-type') ?? 'image/png';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    const buffer = Buffer.from(await response.arrayBuffer());
    res.send(buffer);
  } catch (error) {
    next(error);
  }
});

export default router;
