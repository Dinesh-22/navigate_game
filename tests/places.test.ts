import { describe, expect, it } from "vitest";
import { GARAGE } from "../src/game/garage";
import { facing, findArrival, findClearing } from "../src/world/arrival";
import { createAtlas, type Place } from "../src/world/atlas";
import type { Road } from "../src/world/chennai";
import { approach, FAMOUS, LANDMARKS, landmarkAt, local, replaced } from "../src/world/landmarks";
import { createNavigator } from "../src/world/navigation";

const raw: Place[] = [["T Nagar Boys Higher Secondary School", "", 5, 4, -5200, -8300], ["High Court", "", 3, 1, 420, -13300], ["Chennai Central", "", 3, 1, -1048, -13225], ["Corner Tea Stall", "", 6, 5, 10, 10]];
const atlas = createAtlas(raw, [["Mount Road"], [[1, 0, 0, 0, 400, 0]]]);
const first = (query: string) => atlas.search(query, 0, 0)[0]?.[0];

describe("choosing a place", () => {
  it("ranks the well-known place above partial matches", () => {
    expect(first("T. Nagar")).toBe("T. Nagar");
    expect(first("high court")).toBe("Madras High Court");
    expect(first("central railway")).toBe("Chennai Central");
    expect(first("chepauk stadium")).toBe("M. A. Chidambaram Stadium");
    expect(first("tea stall")).toBe("Corner Tea Stall");
    expect(first("mount road")).toBe("Mount Road");
  });

  it("lists a landmark once", () => {
    expect(atlas.places.filter(p => p[0] === "Chennai Central")).toHaveLength(1);
    expect(new Set(FAMOUS.map(p => p.name)).size).toBe(FAMOUS.length);
  });

  it("arrives outside every landmark, in front of its entrance and close by", () => {
    for (const l of LANDMARKS.filter(item => item.kind !== "bridge")) {
      const [x, z] = approach(l.x, l.z), [across, ahead] = local(l, x, z);
      expect(replaced(x, z, LANDMARKS), l.name).toBe(false);
      expect(ahead - l.depth / 2, l.name).toBeGreaterThan(10);
      expect(ahead - l.depth / 2, l.name).toBeLessThan(115);
      expect(Math.abs(across), l.name).toBeLessThan(l.width / 2 + 1);
    }
    expect(landmarkAt(-990, -13000)?.name).toBe("Chennai Central");
  });

  it("stops at the left kerb of the nearest street", () => {
    const roads: Road[] = [[0, 0, 0, -100, 8, 3, 0, 0, 0, 0], [60, 0, 60, -100, 8, 3, 0, 0, 0, 0]];
    const stop = findArrival(roads, -20, -50)!;
    expect(stop.x).toBeLessThan(0);
    expect(stop.x).toBeGreaterThan(-4);
    expect(Math.cos(stop.heading)).toBeCloseTo(1);
  });

  it("finds open ground facing a place that has no road", () => {
    const stop = findClearing([[6, 0, [[-8, 8], [8, 8], [8, 30], [-8, 30]]]], 0, 0)!;
    expect(stop.gap).toBeLessThan(30);
    expect(Math.abs(stop.x) > 12 || stop.z < 3.5).toBe(true);
    expect(stop.heading).toBeCloseTo(facing(stop.x, stop.z, 0, 0));
    expect(findClearing([], 0, 0, () => false)).toBeUndefined();
  });

  it("routes to the edge of a large park but never through a cut-off lane", () => {
    const navigate = createNavigator([[[0, 0], [1000, 0], [1000, 500], [1010, 900], [1010, 940]], [[0, 1, 2, 0], [1, 2, 2, 0], [3, 4, 5, 0]]]);
    expect(navigate([0, 0], [1000, 950])?.points.at(-1)).toEqual([1000, 500]);
    expect(navigate([0, 0], [1000, 5000])).toBeNull();
  });
});

it("opens the garage with cars and ends with the auto", () => {
  expect(GARAGE.slice(0, 4).every(item => item.kind === "car" && !item.model)).toBe(true);
  expect(GARAGE.at(-1)?.id).toBe("auto-rickshaw");
});
