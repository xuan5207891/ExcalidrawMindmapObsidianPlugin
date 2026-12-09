import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BRANCH_ENDS, BRANCH_LINE_STYLES, BRANCH_PATHS, BRANCH_WIDTHS, DEFAULT_BRANCH_SETTINGS,
  branchArrowhead, branchGeometry, branchLineProperties, branchPreview, branchRoundness,
  branchSettingsFromData, defaultBranchPath, normalizeBranchSettings, stripBranchSettings,
} from "../src/branches.ts";

const PATHS = Object.keys(BRANCH_PATHS) as (keyof typeof BRANCH_PATHS)[];
const absolutePoints = (path: keyof typeof BRANCH_PATHS, start: { x: number; y: number }, end: { x: number; y: number }) => {
  const geometry = branchGeometry(start, end, path);
  return geometry.points.map(([x, y]) => [x + geometry.x, y + geometry.y]);
};

test("the picker offers the backup's nine connector paths in Chinese", () => {
  assert.deepEqual(PATHS, ["bracket", "bracket-near-child", "angle", "bezier", "bezier-vertical", "curly", "curly-near-child", "rounded-elbow", "straight"]);
  assert.deepEqual(Object.values(BRANCH_PATHS), ["括号", "括号（靠近子节点）", "斜线", "贝塞尔曲线", "竖向曲线", "花括号", "花括号（靠近子节点）", "圆角折线", "直线"]);
  assert.equal(BRANCH_LINE_STYLES.dotted, "点线");
  assert.equal(BRANCH_ENDS.circleOutline, "空心圆");
  assert.equal(BRANCH_ENDS.diamond, "菱形");
  assert.equal(BRANCH_WIDTHS.thin, "细");
});

test("the default connector is the backup's structure-independent Bezier path", () => {
  for (const structure of ["balanced", "clockwise", "logicRight", "braceLeft", "orgDown", "treeRight", "timelineVertical", "fishboneRight", "matrix", "treeTable"] as const) {
    assert.equal(defaultBranchPath(structure), "bezier");
  }
  assert.equal(DEFAULT_BRANCH_SETTINGS.path, "bezier");
});

test("current and legacy connector ids normalize to the backup's canonical paths", () => {
  const aliases: Record<string, string> = {
    roundedElbow: "rounded-elbow", elbow: "bracket", straight: "straight", arc: "bezier",
    brace: "curly", zigzag: "angle", smooth: "bezier", curve: "bezier",
  };
  for (const [saved, canonical] of Object.entries(aliases)) {
    assert.equal(normalizeBranchSettings({ path: saved }).path, canonical, saved);
  }
  assert.equal(normalizeBranchSettings({ path: "bracket-near-child" }).path, "bracket-near-child");
  assert.equal(normalizeBranchSettings({ path: "not-a-path" }).path, "bezier");
});

test("settings read old root-level branch fields and let modern settings take precedence", () => {
  assert.deepEqual(branchSettingsFromData({
    connector: "curly-near-child", edgeArrow: "triangle", edgeWidth: "thin", rainbow: false, branchColor: "#123456",
  }), {
    path: "curly-near-child", lineStyle: "solid", end: "triangle", width: "thin", rainbow: false,
    color: "#123456", legacyWidthPreset: "thin",
  });
  assert.deepEqual(branchSettingsFromData({
    connector: "bracket", edgeWidth: "thick", branchStyle: { path: "smooth", width: "bold", rainbow: true },
  }), {
    path: "bezier", lineStyle: "solid", end: "none", width: "bold", rainbow: true, color: "#495057",
  });
  assert.deepEqual(stripBranchSettings({ self: "root", branchStyle: {}, connector: "bezier", edgeArrow: "none", edgeWidth: "medium", rainbow: true, branchColor: "#123456", theme: "x" }), {
    self: "root", theme: "x",
  });
});

test("settings normalize color and ignore malformed values", () => {
  assert.deepEqual(normalizeBranchSettings({ path: "curly", lineStyle: "dotted", end: "diamond", width: "bold", rainbow: false, color: "rgb(1, 2, 3)" }), {
    path: "curly", lineStyle: "dotted", end: "diamond", width: "bold", rainbow: false, color: "#010203",
  });
  assert.deepEqual(normalizeBranchSettings({ path: "unknown", color: "red", rainbow: 1 }), DEFAULT_BRANCH_SETTINGS);
  assert.equal(normalizeBranchSettings({ legacyWidthPreset: "thin", width: "bold" }).legacyWidthPreset, undefined);
});

test("all nine routes start and end on their bound anchors", () => {
  const starts = [{ x: 10, y: 20 }, { x: 210, y: 110 }, { x: 40, y: 220 }];
  const ends = [{ x: 210, y: 110 }, { x: 10, y: 20 }, { x: -100, y: -20 }];
  for (const path of PATHS) {
    for (let i = 0; i < starts.length; i++) {
      const points = absolutePoints(path, starts[i], ends[i]);
      assert.deepEqual(points[0], [starts[i].x, starts[i].y], `${path} start`);
      assert.deepEqual(points.at(-1), [ends[i].x, ends[i].y], `${path} end`);
      assert.ok(points.length >= 2, path);
    }
  }
});

test("the bracket family uses the backup's exact bar positions", () => {
  const start = { x: 0, y: 0 }, end = { x: 200, y: 80 };
  const factors = new Map([
    ["bracket", 0.5], ["bracket-near-child", 0.8], ["curly", 0.3],
    ["curly-near-child", 0.7], ["rounded-elbow", 0.5],
  ]);
  for (const [path, factor] of factors) {
    const g = branchGeometry(start, end, path as keyof typeof BRANCH_PATHS);
    assert.equal(g.points.length, 4, path);
    assert.deepEqual(g.points, [[0, 0], [200 * factor, 0], [200 * factor, 80], [200, 80]], path);
  }
  assert.equal(branchGeometry(start, end, "bracket").roundness, null);
  assert.deepEqual(branchGeometry(start, end, "rounded-elbow").roundness, { type: 2 });
  assert.deepEqual(branchGeometry(start, end, "curly").roundness, { type: 2 });
});

test("Bezier branches use smooth axis-aligned curves while other routes retain their geometry", () => {
  const start = { x: 0, y: 0 }, end = { x: 240, y: 120 };
  assert.deepEqual(branchGeometry(start, end, "angle").points, [[0, 0], [120, 0], [240, 120]]);
  const horizontal = branchGeometry(start, end, "bezier", "horizontal").points;
  const vertical = branchGeometry(start, end, "bezier-vertical").points;
  assert.equal(horizontal.length, 33);
  assert.equal(vertical.length, 33);
  assert.deepEqual([horizontal[0], horizontal.at(-1)], [[0, 0], [240, 120]]);
  assert.deepEqual([vertical[0], vertical.at(-1)], [[0, 0], [240, 120]]);
  assert.ok(horizontal.slice(1, -1).every((point, i, points) => i === 0 || point[0] >= points[i - 1][0]));
  assert.ok(vertical.slice(1, -1).every((point, i, points) => i === 0 || point[1] >= points[i - 1][1]));
  assert.deepEqual(branchGeometry(start, end, "straight").points, [[0, 0], [240, 120]]);
  for (const path of ["bezier", "bezier-vertical"] as const) assert.deepEqual(branchRoundness(path), { type: 2 });
  assert.equal(branchRoundness("angle"), null);
  assert.equal(branchRoundness("straight"), null);
});

test("zero-offset bar routes only collapse adjacent duplicate points, as in the backup", () => {
  for (const path of ["bracket", "bracket-near-child", "curly", "curly-near-child", "rounded-elbow"] as const) {
    const horizontal = branchGeometry({ x: 0, y: 0 }, { x: 120, y: 0 }, path);
    assert.equal(horizontal.points.length, 3, `${path} horizontal`);
    const vertical = branchGeometry({ x: 0, y: 0 }, { x: 0, y: 120 }, path);
    assert.equal(vertical.points.length, 2, `${path} vertical`);
  }
});

test("picker previews fit their boxes and differ including the rounded spline styles", () => {
  const w = 64, h = 40, pad = 4;
  const drawn = PATHS.map((path) => {
    const points = branchPreview(path, w, h, pad);
    for (const [x, y] of points) {
      assert.ok(x >= pad - 1e-6 && x <= w - pad + 1e-6, `${path} x`);
      assert.ok(y >= pad - 1e-6 && y <= h - pad + 1e-6, `${path} y`);
    }
    return `${branchRoundness(path) ? "smooth" : "polyline"}:${points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ")}`;
  });
  assert.equal(new Set(drawn).size, PATHS.length, "no two paths should render alike");
});

test("endpoint choices map to Excalidraw's own arrowheads", () => {
  assert.equal(branchArrowhead("none"), null);
  assert.equal(branchArrowhead("bar"), "bar");
  assert.equal(branchArrowhead("arrow"), "arrow");
  assert.equal(branchArrowhead("triangle"), "triangle");
  assert.equal(branchArrowhead("dot"), "dot");
  assert.equal(branchArrowhead("circleOutline"), "circle_outline");
  assert.equal(branchArrowhead("diamond"), "diamond");
});

test("line styles, current width settings, and legacy depth widths map correctly", () => {
  const defaults = normalizeBranchSettings(undefined);
  const defaultMain = branchLineProperties(defaults, 1, "#ff0000");
  const defaultSub = branchLineProperties(defaults, 2, "#ff0000");
  assert.equal(defaultMain.roughness, 0);
  assert.equal(defaultMain.strokeWidth, 2);
  assert.equal(defaultSub.strokeWidth, 1.5);
  assert.equal(defaultMain.endArrowhead, null);

  const legacy = branchSettingsFromData({ edgeWidth: "thick" });
  assert.equal(branchLineProperties(legacy, 1, "#ff0000").strokeWidth, 3);
  assert.equal(branchLineProperties(legacy, 2, "#ff0000").strokeWidth, 2.5);

  const dashed = branchLineProperties({ ...defaults, lineStyle: "handDrawnDashed", end: "triangle", width: "thick", rainbow: false, color: "#abcdef" }, 2, "#ff0000");
  assert.deepEqual({ strokeColor: dashed.strokeColor, strokeWidth: dashed.strokeWidth, strokeStyle: dashed.strokeStyle, roughness: dashed.roughness, endArrowhead: dashed.endArrowhead }, {
    strokeColor: "#abcdef", strokeWidth: 3, strokeStyle: "dashed", roughness: 1.5, endArrowhead: "triangle",
  });
  const dotted = branchLineProperties({ ...defaults, lineStyle: "dotted", width: "hairline" }, 2, "#ff0000");
  assert.equal(dotted.strokeStyle, "dotted");
  assert.equal(dotted.strokeWidth, 0.5);
});

test("Bezier routes follow the layout axis with smooth endpoints", () => {
  const start = { x: 10, y: 20 };
  const end = { x: 180, y: 620 };
  const horizontal = branchGeometry(start, end, "bezier", "horizontal");
  assert.equal(horizontal.points.length, 33);
  assert.deepEqual(horizontal.points[0], [0, 0]);
  assert.deepEqual(horizontal.points.at(-1), [170, 600]);
  assert.ok(horizontal.points[1][1] < 2, "horizontal curve leaves the parent with a near-horizontal tangent");
  assert.ok(horizontal.points.at(-2)![1] > 598, "horizontal curve approaches the child with a near-horizontal tangent");
  assert.deepEqual(horizontal.roundness, { type: 2 });

  const vertical = branchGeometry(start, end, "bezier", "vertical");
  assert.equal(vertical.points.length, 33);
  assert.deepEqual(vertical.points[0], [0, 0]);
  assert.deepEqual(vertical.points.at(-1), [170, 600]);
  assert.ok(vertical.points[1][0] < 2, "vertical curve leaves the parent with a near-vertical tangent");
  assert.ok(vertical.points.at(-2)![0] > 168, "vertical curve approaches the child with a near-vertical tangent");
  assert.deepEqual(vertical.roundness, { type: 2 });

  // Axis-free picker previews choose a stable dominant axis and render as a smooth sampled curve.
  const preview = branchGeometry({ x: 0, y: 0 }, { x: 240, y: 120 }, "bezier");
  assert.equal(preview.points.length, 33);
  assert.deepEqual([preview.points[0], preview.points.at(-1)], [[0, 0], [240, 120]]);
});


test("Bezier arrowheads keep their size without changing the outward curve", () => {
  const start = { x: 10, y: 20 };
  const end = { x: 210, y: 520 };
  const normal = branchGeometry(start, end, "bezier", "horizontal");
  assert.equal(normal.points.length, 33, "plain curves retain dense sampling");

  for (const [axis, path, from, to] of [
    ["horizontal", "bezier", start, end],
    ["vertical", "bezier-vertical", start, end],
    ["horizontal", "bezier", end, start],
  ] as const) {
    const geometry = branchGeometry(from, to, path, axis, true);
    assert.ok(geometry.points.length > 20, "arrow curve retains dense, smooth sampling");
    const last = geometry.points.at(-1)!;
    const previous = geometry.points.at(-2)!;
    const beforePrevious = geometry.points.at(-3)!;
    const dx = last[0] - previous[0];
    const dy = last[1] - previous[1];
    assert.ok(Math.hypot(dx, dy) >= 55.8, `${axis} arrowhead chord should retain its current 56px size`);
    assert.ok(Math.hypot(dx, dy) <= 56.2, `${axis} arrowhead chord should remain at 56px`);

    // Chords gradually grow toward the arrowhead rather than jumping straight
    // from dense curve samples to the full-size native arrowhead segment.
    const px = previous[0] - beforePrevious[0];
    const py = previous[1] - beforePrevious[1];
    const dot = dx * px + dy * py;
    const cosine = dot / (Math.hypot(dx, dy) * Math.hypot(px, py));
    const turnDegrees = Math.acos(Math.max(-1, Math.min(1, cosine))) * 180 / Math.PI;
    assert.ok(turnDegrees < 30, `${axis} endpoint transition should remain smooth after preserving the base curve (turn=${turnDegrees.toFixed(1)}°)`);
    const previousLength = Math.hypot(px, py);
    assert.ok(previousLength >= 42 && previousLength <= 46, `${axis} pre-arrow sample should ramp smoothly to 56px (got ${previousLength.toFixed(1)}px)`);
    const absolute = geometry.points.map(([x, y]) => [x + geometry.x, y + geometry.y]);
    assert.deepEqual(absolute[0], [from.x, from.y]);
    assert.deepEqual(absolute.at(-1), [to.x, to.y]);
  }
});
test("large sibling counts retain the same smooth branch shape and axis", () => {
  const root = { x: 0, y: 0, w: 120, h: 48 };
  const sparseChild = { x: 220, y: 24, w: 120, h: 40 };
  const crowdedChild = { x: 220, y: 720, w: 120, h: 40 };
  const sparse = branchGeometry({ x: root.x + root.w, y: root.y + root.h / 2 }, { x: sparseChild.x, y: sparseChild.y + sparseChild.h / 2 }, "bezier", "horizontal");
  const crowded = branchGeometry({ x: root.x + root.w, y: root.y + root.h / 2 }, { x: crowdedChild.x, y: crowdedChild.y + crowdedChild.h / 2 }, "bezier", "horizontal");
  assert.equal(sparse.points.length, crowded.points.length);
  assert.deepEqual(sparse.roundness, crowded.roundness);
  for (const [geometry, expectedY] of [[sparse, 44], [crowded, 740]] as const) {
    const absolute = geometry.points.map(([x, y]) => [x + geometry.x, y + geometry.y]);
    assert.deepEqual(absolute[0], [120, 24]);
    assert.deepEqual(absolute.at(-1), [220, expectedY]);
    assert.ok(absolute.every((point, i) => i === 0 || point[0] >= absolute[i - 1][0]));
  }
});
