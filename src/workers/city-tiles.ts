import { CITY_URL, readPacked, type Tile, type TileRequest, type TileResponse } from "../world/chennai";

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
      if (!abort.signal.aborted) self.postMessage({ id, tile } satisfies TileResponse);
    },
    () => {
      if (!abort.signal.aborted) self.postMessage({ id, error: "Tile unavailable" } satisfies TileResponse);
    },
  ).finally(() => {
    if (jobs.get(id) === abort) jobs.delete(id);
  });
});
