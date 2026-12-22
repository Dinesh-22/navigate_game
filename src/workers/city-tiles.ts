import { CITY_URL, readPacked, type Tile, type TileRequest, type TileResponse } from "../world/chennai";
import { buildTileMesh, transferables } from "../world/tile-mesh";

const jobs = new Map<string, AbortController>();
self.addEventListener("message", (event: MessageEvent<TileRequest>) => {
  const { kind, id } = event.data;
  if (kind === "cancel") {
    jobs.get(id)?.abort();
    jobs.delete(id);
    return;
  }
  const abort = new AbortController();
  jobs.set(id, abort);
  void readPacked<Tile>(`${CITY_URL}${id}.json.gz`, abort.signal).then(
    (tile) => {
      if (abort.signal.aborted) return;
      const mesh = buildTileMesh(tile, id.split("_").map(n => Number(n) * 512) as [number, number]);
      self.postMessage({ id, tile, mesh } satisfies TileResponse, { transfer: transferables(mesh) });
    },
    () => {
      if (!abort.signal.aborted) self.postMessage({ id, error: "Tile unavailable" } satisfies TileResponse);
    },
  ).finally(() => {
    if (jobs.get(id) === abort) jobs.delete(id);
  });
});
