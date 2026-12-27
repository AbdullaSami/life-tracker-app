import { describe, expect, it } from "vitest";
import { bySortOrder, mergeOrder, moveId, placeInProject } from "./order";

describe("manual order", () => {
  it("sorts by sortOrder and keeps ties as they came", () => {
    const list = [
      { id: "a", sortOrder: 2 },
      { id: "b", sortOrder: 0 },
      { id: "c", sortOrder: 2 },
    ];
    expect([...list].sort(bySortOrder).map((x) => x.id)).toEqual(["b", "a", "c"]);
  });

  it("moves an id to a new index", () => {
    expect(moveId(["a", "b", "c", "d"], "d", 0)).toEqual(["d", "a", "b", "c"]);
    expect(moveId(["a", "b", "c", "d"], "a", 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveId(["a", "b"], "a", 99)).toEqual(["b", "a"]);
    expect(moveId(["a", "b"], "x", 0)).toEqual(["a", "b"]);
  });

  it("puts a partly reordered list back into the whole order", () => {
    // d and b are hidden (older done tasks); a, c, e were reordered on screen
    expect(mergeOrder(["a", "b", "c", "d", "e"], ["e", "a", "c"])).toEqual(["e", "b", "a", "d", "c"]);
    expect(mergeOrder(["a", "b", "c"], ["c", "x", "c", "a", "b"])).toEqual(["c", "a", "b"]);
    expect(mergeOrder(["a", "b"], [])).toEqual(["a", "b"]);
  });

  it("places a task dropped on a board column among its project's tasks", () => {
    const order = ["p1", "p2", "p3", "p4"];
    const col = (ids: string[]) => ids.map((id) => ({ id, projectId: id.startsWith("p") ? "P" : "Q" }));
    // dropped above p2, with another project's task between
    expect(placeInProject(order, col(["p4", "q1", "p2"]), "p4")).toEqual(["p1", "p4", "p2", "p3"]);
    // dropped at the bottom: just after p2
    expect(placeInProject(order, col(["p2", "q1", "p1"]), "p1")).toEqual(["p2", "p1", "p3", "p4"]);
    // alone in the column: no change
    expect(placeInProject(order, col(["q1", "p3"]), "p3")).toEqual(order);
  });
});
