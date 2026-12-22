import { CITY_URL, readPacked, type Point } from "../world/chennai";
import { createNavigator, type GraphData } from "../world/navigation";

let graph: Promise<ReturnType<typeof createNavigator>> | undefined;
self.addEventListener("message", async (event: MessageEvent<{ id: number; from: Point; to: Point }>) => {
  const { id, from, to } = event.data;
  try {
    graph ??= readPacked<GraphData>(`${CITY_URL}navigation.json.gz`).then(createNavigator);
    const navigate = await graph;
    self.postMessage({ id, route: navigate(from, to) });
  } catch {
    graph = undefined;
    self.postMessage({ id, route: null });
  }
});
