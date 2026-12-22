import assert from "node:assert/strict";
import { test } from "node:test";
import { splitInitialAuf } from "./initialAuf";

test("removes opening U and y adjustments and retains their source spelling", () => {
  const raw = "y’ (U2) U↑ R U' R' U";
  const parts = splitInitialAuf("333", "PLL", raw);
  assert.deepEqual(parts, {
    formula: "R U' R' U",
    beforeAuf: "",
    leadingAuf: "y’ (U2) U↑",
    afterAuf: " R U' R' U",
  });
  assert.equal(splitInitialAuf("333", "PLL", "U’2R U").formula, "R U");
  assert.equal(splitInitialAuf("222", "LS", "y'R U").formula, "R U");
  assert.equal(splitInitialAuf("333", "PLL", raw, false).formula, raw);
});

test("preserves wide and inner turns, and other axes while normalizing last-slot cases", () => {
  for (const raw of ["Uw R", "u R", "2U R", "x U R", "z' U R", "(U R)2", "R U'", "U"]) {
    assert.equal(splitInitialAuf("333", "PLL", raw).formula, raw);
  }
  for (const classId of ["F2L", "Advanced F2L", "PS-F2L", "Pseudoslotting", "ZBLS", "VLS", "CLS", "SBLS", "WV", "SV"]) {
    assert.equal(splitInitialAuf("333", classId, "U y2 (y U’) R").formula, "R", classId);
  }
  for (const classId of ["LS", "LS-9", "EGLS1", "EG2LS"]) {
    assert.equal(splitInitialAuf("222", classId, "U y2 (y U’) R").formula, "R", classId);
  }
  assert.equal(splitInitialAuf("special", "Pyraminx L4E", "U R").formula, "U R");
});

test("starts Square-1 formulas at the first slice while retaining source annotations", () => {
  assert.deepEqual(splitInitialAuf("sq1", "PBL", "[FL FR] (3,3)/(-3,3)"), {
    formula: "[FL FR] /(-3,3)",
    beforeAuf: "[FL FR] ",
    leadingAuf: "(3,3)",
    afterAuf: "/(-3,3)",
  });
  for (const raw of ["3, 3 / (-3, 3)", "（3，3）/（-3，3）", "e -33"]) {
    const { formula, leadingAuf } = splitInitialAuf("square1", "CP", raw);
    assert.ok(leadingAuf, raw);
    assert.equal(formula.replace(/\s/g, ""), "/(-3,3)", raw);
  }
  for (const raw of ["/ (3,3) /", "(3,3)", "[unknown] (3,3) /", "not a formula / (3,3)"]) {
    assert.equal(splitInitialAuf("sq1", "CP", raw).formula, raw);
  }
});

test("CSP retains the initial turn that aligns the reference grip", () => {
  const raw = "(-3,0)/(-3,-3)/";
  assert.equal(splitInitialAuf("sq1", "CSP", raw).formula, raw);
});
