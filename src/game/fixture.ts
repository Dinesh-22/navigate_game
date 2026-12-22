export const SPAWN = { x: -1.95, z: 75 };
export const NORTH = -220;
export const SOUTH = 220;
export const INLAND = -56;
export const SHORE = 48;

export type Footprint = {
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
};

export function seededRandom(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function buildFixture() {
  const random = seededRandom(37);
  const buildings: Footprint[] = [];

  for (let block = -201; block < 207; block += 51) {
    for (let lot = 0; lot < 3; lot++) {
      const z = block + lot * 13;
      buildings.push({
        x: -20 - random() * 4,
        z,
        width: 9 + random() * 5,
        depth: 9 + random() * 2,
        height: 6 + random() * 12,
      });
      buildings.push({
        x: -43,
        z,
        width: 11 + random() * 4,
        depth: 9,
        height: 10 + random() * 15,
      });
    }
  }

  const walls: Footprint[] = [
    { x: INLAND - 2, z: 0, width: 4, depth: 444, height: 6 },
    { x: SHORE + 2, z: 0, width: 4, depth: 444, height: 6 },
    { x: -4, z: NORTH - 2, width: 108, depth: 4, height: 6 },
    { x: -4, z: SOUTH + 2, width: 108, depth: 4, height: 6 },
  ];

  return { buildings, walls };
}
