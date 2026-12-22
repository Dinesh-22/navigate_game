import { describe, expect, it } from "vitest";
import { createNavigator, routeCue } from "../src/world/navigation";

describe("city navigation", () => {
  it("finds a path through intersections without traversing a one-way edge backwards", () => {
    const navigate=createNavigator([
      [[0,0],[500,0],[1000,0],[1000,600]],
      [[0,1,2,1],[1,2,2,0],[2,3,2,0]],
    ]);
    expect(navigate([0,0],[1000,600])?.metres).toBe(1600);
    expect(navigate([1000,600],[0,0])).toBeNull();
  });

  it("gives a right-turn cue from a northbound approach", () => {
    expect(routeCue([[0,0],[0,-100],[100,-100]],[1,-5])).toMatchObject({text:"Turn right",metres:95});
    expect(routeCue([[0,0],[0,-100]],[200,0])).toBeNull();
  });
});
