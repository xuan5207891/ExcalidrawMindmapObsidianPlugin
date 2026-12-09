import { test } from "node:test";
import assert from "node:assert/strict";
import {
  NODE_BORDER_STYLES,
  NODE_BORDER_WIDTHS,
  NODE_FILL_STYLES,
  NODE_OUTLINES,
  normalizeAppearance,
  normalizeHexColor,
} from "../src/appearance.ts";

test("appearance editor options are labeled in Chinese", () => {
  assert.equal(NODE_OUTLINES.roundedRectangle, "圆角矩形");
  assert.equal(NODE_FILL_STYLES.solid, "纯色填充");
  assert.equal(NODE_BORDER_STYLES.handDrawnDashed, "手绘虚线");
  assert.equal(NODE_BORDER_WIDTHS.auto, "默认（跟随主题）");
});

test("hex and rgb colors normalize to lowercase hex", () => {
  assert.equal(normalizeHexColor(" #AbC "), "#aabbcc");
  assert.equal(normalizeHexColor("#Aa00Ff"), "#aa00ff");
  assert.equal(normalizeHexColor("rgb(255, 16, 0)"), "#ff1000");
  assert.equal(normalizeHexColor("rgba(1, 2, 3, 0.5)"), "#010203");
});

test("invalid color strings and out-of-range rgb channels are rejected", () => {
  for (const color of [null, 42, "red", "#12", "#12345", "rgb(256, 0, 0)", "rgb(-1, 0, 0)", "rgb(1, 2)"]) {
    assert.equal(normalizeHexColor(color), null, String(color));
  }
});

test("appearance normalization keeps valid settings and drops invalid stored data", () => {
  assert.deepEqual(normalizeAppearance({
    outline: "diamond",
    fillStyle: "hachure",
    fillColor: "rgb(10, 20, 30)",
    borderStyle: "handDrawnDashed",
    borderColor: "#ABC",
    borderWidth: "thick",
    fixedWidth: 171.4,
    baseRoughness: 0.5,
    unknown: true,
  }), {
    outline: "diamond",
    fillStyle: "hachure",
    fillColor: "#0a141e",
    borderStyle: "handDrawnDashed",
    borderColor: "#aabbcc",
    borderWidth: "thick",
    fixedWidth: 171,
    baseRoughness: 0.5,
  });
});

test("appearance normalization rejects unknown values and unsafe dimensions", () => {
  assert.deepEqual(normalizeAppearance({
    outline: "cloud",
    fillStyle: "gradient",
    fillColor: "transparent",
    borderStyle: "invisible",
    borderWidth: "extra-bold",
    fixedWidth: 39,
    baseRoughness: 3,
  }), {});
  assert.deepEqual(normalizeAppearance(null), {});
});
