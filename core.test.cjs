const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  c = require("./core.cjs");
function card(f) {
  let w = 40,
    h = 40,
    data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let i = (y * w + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = f(x, y);
      data[i + 3] = 255;
    }
  return { data, width: w, height: h };
}
function rec(
  id,
  region,
  date,
  mean = 110,
  edge = 30,
  confirmed = true,
  aspect = 1,
) {
  return {
    id,
    region,
    date,
    image: "data:image/jpeg;base64,AA",
    checks: {
      angle: confirmed,
      lighting: confirmed,
      hair: confirmed,
      distance: confirmed,
    },
    quality: { mean, edge, aspect, flags: [] },
    shedding: "More than usual",
    notes: "Observation",
  };
}
test("dark and bright cards flag lighting", () => {
  assert.ok(
    c
      .analyzePixels(
        card(() => 0),
        640,
        480,
      )
      .flags.includes("Very dark or underexposed"),
  );
  assert.ok(
    c
      .analyzePixels(
        card(() => 255),
        640,
        480,
      )
      .flags.includes("Very bright or overexposed"),
  );
});
test("flat card has lower detail than synthetic edges", () => {
  let a = c.analyzePixels(
      card(() => 110),
      640,
      480,
    ),
    b = c.analyzePixels(
      card((x, y) => ((x + y) % 2 ? 160 : 80)),
      640,
      480,
    );
  assert.ok(b.edge > a.edge);
  assert.ok(a.flags.includes("Low visible edge detail"));
});
test("small source flagged", () =>
  assert.ok(
    c
      .analyzePixels(
        card(() => 130),
        100,
        90,
      )
      .flags.includes("Small source image"),
  ));
test("bad buffer rejected", () =>
  assert.throws(() =>
    c.analyzePixels({ data: [], width: 0, height: 0 }, 1, 1),
  ));
test("matching same-region comparisons pass technical check", () =>
  assert.equal(
    c.compareRecords(
      rec("a", "crown", "2026-01-01"),
      rec("b", "crown", "2026-01-08"),
    ).comparable,
    true,
  ));
test("mismatched capture setup, view, brightness, aspect and edge signal flags", () => {
  let r = c.compareRecords(
    rec("a", "crown", "2026-01-01"),
    rec("b", "hairline", "2026-01-08", 175, 1, false, 1.6),
  );
  assert.equal(r.comparable, false);
  assert.ok(r.flags.length >= 4);
});
test("photo quality warning is comparison caution", () => {
  let a = rec("a", "crown", "2026-01-01"),
    b = rec("b", "crown", "2026-01-08");
  b.quality.flags = ["Low visible edge detail"];
  assert.equal(c.compareRecords(a, b).comparable, false);
});
test("default pair excludes other views, diary and same-date entries", () => {
  let p = c.defaultPair(
    [
      rec("a", "crown", "2026-01-01"),
      rec("b", "crown", "2026-01-08"),
      rec("x", "hairline", "2026-01-09"),
      { id: "d", date: "2026-01-10" },
      rec("z", "crown", "2026-01-08"),
    ],
    "crown",
  );
  assert.equal(p[0].id, "a");
  assert.ok(["b", "z"].includes(p[1].id));
});
test("export omits images unless explicitly chosen", () => {
  let r = [rec("x", "crown", "2026-01-01")];
  assert.equal(c.makeExport(r, false).records[0].image, undefined);
  assert.equal(c.makeExport(r, true).records[0].image, r[0].image);
  assert.equal(c.makeExport(r, false).containsPhotos, false);
});
test("summary explicit non-diagnostic, subjective and no photo payload", () => {
  let s = c.makeSummary([rec("x", "crown", "2026-01-01")]);
  assert.match(s, /not diagnostic/i);
  assert.match(s, /subjective/i);
  assert.doesNotMatch(s, /data:image/);
});
