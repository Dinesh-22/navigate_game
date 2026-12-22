import http from "node:http";

const api = "https://api.reclaim.city/traffic/v1/chennai/speeds";
const cache = new Map();
const originOverride = process.env.CHENNAI_WEB_ORIGIN;
let lastRequest = 0;
let pending = false;

const server = http.createServer(async (request, response) => {
  const origin = request.headers.origin;
  if (origin && !(originOverride ? origin === originOverride : /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))) {
    response.writeHead(403).end();
    return;
  }
  const reply = (status, value) => {
    response.writeHead(status, {
      "content-type": "application/json",
      "cache-control": "no-store",
      ...(origin ? { "access-control-allow-origin": origin, vary: "Origin" } : {}),
    }).end(JSON.stringify(value));
  };
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  if (request.method !== "GET" || url.pathname !== "/traffic") return reply(404, {});
  const lat = Number(url.searchParams.get("lat"));
  const lon = Number(url.searchParams.get("lon"));
  if (!(lat >= 12.80 && lat <= 13.29 && lon >= 80.08 && lon <= 80.38)) return reply(400, {});
  const location = [lat.toFixed(2), lon.toFixed(2)];
  const key = location.join(",");
  const existing = cache.get(key);
  const now = Date.now();
  if (existing && now - existing.at < 90_000) return reply(200, existing.data);
  if (pending || now - lastRequest < 30_000) return reply(429, { status: "retry" });
  lastRequest = now;
  pending = true;
  try {
    const query = new URLSearchParams({
      lat: location[0], lon: location[1], radius: "2300", when: "now", min_buses: "2", limit: "260",
    });
    const feed = await fetch(`${api}?${query}`, {
      signal: AbortSignal.timeout(8_000), headers: { "user-agent": "ChennaiDrive Chennai development preview" },
    });
    if (!feed.ok) return reply(503, {});
    const result = await feed.json();
    const updated = Number(result.freshness?.source_updated);
    if (!Number.isFinite(updated) || !result.freshness?.ok || !Array.isArray(result.features)) return reply(503, {});
    const data = {
      updated,
      segments: result.features.flatMap((feature) => {
        const kph = Number(feature.properties?.speed_kmph_now);
        const coordinates = feature.geometry?.coordinates;
        if (feature.geometry?.type !== "LineString" || !Array.isArray(coordinates) || !(kph > 0 && kph < 120)) return [];
        return [{ kph, coordinates }];
      }),
    };
    if (cache.size >= 32) cache.delete(cache.keys().next().value);
    cache.set(key, { at: now, data });
    reply(200, data);
  } catch {
    reply(503, {});
  } finally {
    pending = false;
  }
});
server.listen(Number(process.env.CHENNAI_TRAFFIC_PORT ?? 4317), "127.0.0.1", () => {
  console.log("Chennai Drive traffic relay listening on loopback.");
});
