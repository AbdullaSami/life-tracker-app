import { describe, expect, it } from "vitest";
import { addPerson, equalRows, knownPeople, equalSplit, myShare, parseSplitRows, rowsFromShares, shareState, splitNames } from "./split";

describe("splitting a bill", () => {
  it("splits equally in whole pounds, the rest is yours", () => {
    expect(equalSplit(100_000, 4)).toEqual({ eachMinor: 25_000, mineMinor: 25_000 });
    expect(equalSplit(100_000, 3)).toEqual({ eachMinor: 33_300, mineMinor: 33_400 });
    expect(equalSplit(125_050, 2)).toEqual({ eachMinor: 62_500, mineMinor: 62_550 });
    // Too small for whole pounds: split to the piaster
    expect(equalSplit(250, 3)).toEqual({ eachMinor: 83, mineMinor: 84 });
    // Fewer than two people is still you and one more
    expect(equalSplit(1_000, 1)).toEqual({ eachMinor: 500, mineMinor: 500 });
  });

  it("works out your share", () => {
    expect(myShare(120_000, [30_000, 30_000, 30_000])).toBe(30_000);
    expect(myShare(120_000, [120_000])).toBe(0);
    expect(myShare(120_000, [100_000, 30_000])).toBe(0);
  });

  it("lists the names", () => {
    expect(splitNames([" Omar", "Ahmed ", ""])).toBe("Omar, Ahmed");
    expect(splitNames(Array.from({ length: 40 }, (_, i) => `Person ${i}`))).toHaveLength(120);
  });

  it("says where one person's share stands", () => {
    expect(shareState({ shareMinor: 30_000, paidBackMinor: 0, closed: null })).toEqual({ status: "open", remainingMinor: 30_000 });
    expect(shareState({ shareMinor: 30_000, paidBackMinor: 10_000, closed: null })).toEqual({ status: "open", remainingMinor: 20_000 });
    expect(shareState({ shareMinor: 30_000, paidBackMinor: 30_000, closed: null })).toEqual({ status: "paid", remainingMinor: 0 });
    expect(shareState({ shareMinor: 30_000, paidBackMinor: 0, closed: "forgiven" })).toEqual({ status: "forgiven", remainingMinor: 0 });
  });
});

describe("editing a split", () => {
  it("fills equal shares and keeps names", () => {
    expect(equalRows([], 3, 90_000)).toEqual([
      { name: "", amount: "300" },
      { name: "", amount: "300" },
    ]);
    expect(equalRows([{ id: "a", name: "Omar", amount: "500" }], 4, 100_000)).toEqual([
      { id: "a", name: "Omar", amount: "250" },
      { name: "", amount: "250" },
      { name: "", amount: "250" },
    ]);
    expect(equalRows([{ name: "Omar", amount: "5" }, { name: "Ali", amount: "5" }], 2, undefined)).toEqual([{ name: "Omar", amount: "5" }]);
  });

  it("reads the rows, or says what is wrong", () => {
    expect(parseSplitRows([{ name: " Omar ", amount: "300" }, { id: "b", name: "Ali", amount: "250.50" }], 100_000, "EGP")).toEqual({
      people: [
        { name: "Omar", shareMinor: 30_000 },
        { id: "b", name: "Ali", shareMinor: 25_050 },
      ],
      myShareMinor: 44_950,
    });
    expect(parseSplitRows([{ name: "", amount: "300" }], 100_000, "EGP")).toEqual({ error: "Write the name of person 2" });
    expect(parseSplitRows([{ name: "Omar", amount: "" }], 100_000, "EGP")).toEqual({ error: "Enter Omar's share" });
    expect(parseSplitRows([{ name: "Omar", amount: "1200" }], 100_000, "EGP")).toEqual({ error: "The others' shares add up to more than the bill" });
    expect(rowsFromShares([{ id: "x", name: "Omar", shareMinor: 33_350 }])).toEqual([{ id: "x", name: "Omar", amount: "333.5" }]);
  });
});

describe("known people", () => {
  it("splits names, keeps each once and puts the most frequent first", () => {
    expect(knownPeople(["Omar", "Islam, Ahmed and Omar", null, " omar ", "احمد و محمد"])).toEqual(["Omar", "Islam", "Ahmed", "احمد", "محمد"]);
  });
  it("adds a picked person once", () => {
    expect(addPerson("", "Omar")).toBe("Omar");
    expect(addPerson("Islam", "Omar")).toBe("Islam, Omar");
    expect(addPerson("Islam, omar", "Omar")).toBe("Islam, omar");
  });
});
