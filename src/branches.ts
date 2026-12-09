import type { El } from "./excalidraw";
import type { ConnectorAxis, Vec } from "./layout";
import type { Structure } from "./model";

/** The nine connector paths and picker order used by the backed-up XMind-style branch panel. */
export type BranchPath =
  | "bracket" | "bracket-near-child" | "angle" | "bezier" | "bezier-vertical"
  | "curly" | "curly-near-child" | "rounded-elbow" | "straight";
export type BranchLineStyle = "solid" | "dashed" | "dotted" | "handDrawn" | "handDrawnDashed";
export type BranchEnd = "none" | "bar" | "arrow" | "triangle" | "dot" | "circleOutline" | "diamond";
export type BranchWidth = "auto" | "hairline" | "thin" | "medium" | "thick" | "bold";
export type LegacyBranchWidth = "thin" | "medium" | "thick";

export interface BranchSettings {
  path: BranchPath;
  lineStyle: BranchLineStyle;
  end: BranchEnd;
  width: BranchWidth;
  rainbow: boolean;
  color: string;
  /** Keeps the old plugin's separate main/sub-branch widths while a legacy preset is selected. */
  legacyWidthPreset?: LegacyBranchWidth;
}

/** XMind's picker order and Chinese labels, retained from the backup design. */
export const BRANCH_PATHS: Record<BranchPath, string> = {
  bracket: "括号",
  "bracket-near-child": "括号（靠近子节点）",
  angle: "斜线",
  bezier: "贝塞尔曲线",
  "bezier-vertical": "竖向曲线",
  curly: "花括号",
  "curly-near-child": "花括号（靠近子节点）",
  "rounded-elbow": "圆角折线",
  straight: "直线",
};

export const BRANCH_LINE_STYLES: Record<BranchLineStyle, string> = {
  solid: "实线",
  dashed: "短虚线",
  dotted: "点线",
  handDrawn: "手绘实线",
  handDrawnDashed: "手绘虚线",
};

export const BRANCH_ENDS: Record<BranchEnd, string> = {
  none: "无",
  bar: "短横线",
  arrow: "箭头",
  triangle: "实心箭头",
  dot: "圆点",
  circleOutline: "空心圆",
  diamond: "菱形",
};

export const BRANCH_WIDTHS: Record<BranchWidth, string> = {
  auto: "默认（跟随骨架）",
  hairline: "极细",
  thin: "细",
  medium: "中等",
  thick: "粗",
  bold: "加粗",
};

/** What each explicit width is drawn at, in px. */
export const BRANCH_STROKE_WIDTHS: Record<Exclude<BranchWidth, "auto">, number> = {
  hairline: 0.5,
  thin: 1,
  medium: 2,
  thick: 3,
  bold: 4,
};

/** Excalidraw's own arrowhead names, for the ends it draws itself. */
const ARROWHEADS: Record<Exclude<BranchEnd, "none">, string> = {
  bar: "bar",
  arrow: "arrow",
  triangle: "triangle",
  dot: "dot",
  circleOutline: "circle_outline",
  diamond: "diamond",
};

export const branchArrowhead = (end: BranchEnd): string | null => (end === "none" ? null : ARROWHEADS[end]);

export const DEFAULT_BRANCH_SETTINGS: BranchSettings = {
  path: "bezier",
  lineStyle: "solid",
  end: "none",
  width: "auto",
  rainbow: true,
  color: "#495057",
};

/** Branch shape is independent of the canvas skeleton, as it was in the backed-up plugin. */
export function defaultBranchPath(_structure: Structure): BranchPath {
  return "bezier";
}

const CURRENT_PATH_ALIASES: Record<string, BranchPath> = {
  roundedElbow: "rounded-elbow",
  elbow: "bracket",
  arc: "bezier",
  brace: "curly",
  zigzag: "angle",
  smooth: "bezier",
  curve: "bezier",
};

/** Accepts current, legacy, and backup connector ids, persisting only the backup's canonical ids. */
export function normalizeBranchPath(value: unknown): BranchPath {
  if (typeof value === "string") {
    if (Object.prototype.hasOwnProperty.call(BRANCH_PATHS, value)) return value as BranchPath;
    if (Object.prototype.hasOwnProperty.call(CURRENT_PATH_ALIASES, value)) return CURRENT_PATH_ALIASES[value];
  }
  return DEFAULT_BRANCH_SETTINGS.path;
}

function normalizeBranchColor(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const value = input.trim();
  const short = value.match(/^#([\da-f]{3})$/i);
  if (short) return `#${[...short[1]].map((c) => c + c).join("").toLowerCase()}`;
  const hex = value.match(/^#([\da-f]{6})$/i);
  if (hex) return `#${hex[1].toLowerCase()}`;
  const rgb = value.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i);
  if (!rgb) return null;
  const channels = rgb.slice(1, 4).map(Number);
  if (channels.some((n) => n < 0 || n > 255)) return null;
  return `#${channels.map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

const valid = <T extends string>(value: unknown, options: Record<T, string>, fallback: T): T =>
  typeof value === "string" && Object.prototype.hasOwnProperty.call(options, value) ? value as T : fallback;

/** Merges and validates settings; malformed custom data cannot break the layout. */
export function normalizeBranchSettings(value: unknown): BranchSettings {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const width = valid(raw.width, BRANCH_WIDTHS, DEFAULT_BRANCH_SETTINGS.width);
  const legacyWidthPreset = raw.legacyWidthPreset === "thin" || raw.legacyWidthPreset === "medium" || raw.legacyWidthPreset === "thick"
    ? raw.legacyWidthPreset : undefined;
  return {
    path: normalizeBranchPath(raw.path),
    lineStyle: valid(raw.lineStyle, BRANCH_LINE_STYLES, DEFAULT_BRANCH_SETTINGS.lineStyle),
    end: valid(raw.end, BRANCH_ENDS, DEFAULT_BRANCH_SETTINGS.end),
    width,
    rainbow: typeof raw.rainbow === "boolean" ? raw.rainbow : DEFAULT_BRANCH_SETTINGS.rainbow,
    color: normalizeBranchColor(raw.color) ?? DEFAULT_BRANCH_SETTINGS.color,
    ...(legacyWidthPreset && legacyWidthPreset === width ? { legacyWidthPreset } : {}),
  };
}

/** Reads both the current nested settings and the backed-up plugin's older root-level fields. */
export function branchSettingsFromData(data: unknown, structure: Structure = "free", fallbackEnd: BranchEnd = "none"): BranchSettings {
  const raw = data && typeof data === "object" ? data as Record<string, unknown> : {};
  const legacy: Record<string, unknown> = {};
  if (raw.connector !== undefined) legacy.path = normalizeBranchPath(raw.connector);
  if (raw.edgeArrow !== undefined) legacy.end = raw.edgeArrow;
  if (raw.edgeWidth === "thin" || raw.edgeWidth === "medium" || raw.edgeWidth === "thick") {
    legacy.width = raw.edgeWidth;
    legacy.legacyWidthPreset = raw.edgeWidth;
  }
  if (typeof raw.rainbow === "boolean") legacy.rainbow = raw.rainbow;
  if (typeof raw.branchColor === "string") legacy.color = raw.branchColor;
  const nested = raw.branchStyle && typeof raw.branchStyle === "object" ? raw.branchStyle as Record<string, unknown> : {};
  const merged: Record<string, unknown> = {
    ...DEFAULT_BRANCH_SETTINGS,
    path: defaultBranchPath(structure),
    end: fallbackEnd,
    ...legacy,
    ...nested,
  };
  // An explicit modern width uses the modern single-width semantics unless it explicitly retains a legacy preset.
  if (Object.prototype.hasOwnProperty.call(nested, "width") && !Object.prototype.hasOwnProperty.call(nested, "legacyWidthPreset")) {
    delete merged.legacyWidthPreset;
  }
  return normalizeBranchSettings(merged);
}

/** Removes current and legacy branch-only fields while preserving other root custom data. */
export function stripBranchSettings(data: Record<string, unknown>): Record<string, unknown> {
  const { branchStyle: _branchStyle, connector: _connector, edgeArrow: _edgeArrow, edgeWidth: _edgeWidth, rainbow: _rainbow, branchColor: _branchColor, ...rest } = data;
  return rest;
}

export interface BranchGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  points: number[][];
  roundness: { type: number } | null;
}

const ROUNDED_PATHS: ReadonlySet<BranchPath> = new Set([
  "bezier", "bezier-vertical", "curly", "curly-near-child", "rounded-elbow",
]);

/** These backup paths are smoothed by Excalidraw's spline roundness mode. */
export function branchRoundness(path: BranchPath): { type: number } | null {
  return ROUNDED_PATHS.has(path) ? { type: 2 } : null;
}

const BEZIER_SEGMENTS = 32;
/**
 * Excalidraw limits an arrowhead to the available length at the end of a curve.
 * A uniformly sampled cubic ends in a tiny 1/32 segment, so native arrowheads
 * become almost invisible. Keep the last several chords evenly spaced along the
 * same cubic so the arrow stays large without creating a kink at its base.
 */
const ARROWHEAD_TAIL_LENGTH = 56;

/** Samples a cubic with tangents aligned to the layout axis at both topic anchors. */
function smoothBezier(dx: number, dy: number, axis: ConnectorAxis, enlargeArrowhead: boolean): Vec[] {
  const horizontal = axis === "horizontal" || (axis === "auto" && Math.abs(dx) >= Math.abs(dy));
  const p1 = horizontal ? { x: dx * 0.5, y: 0 } : { x: 0, y: dy * 0.5 };
  // Keep the actual curve identical with or without an arrowhead. Arrow size is
  // handled only by denser endpoint sampling below; changing this control point
  // when an arrow is enabled pulls the whole branch inward.
  const p2 = horizontal ? { x: dx * 0.5, y: dy } : { x: dx, y: dy * 0.5 };
  const at = (t: number): Vec => {
    const u = 1 - t;
    return {
      x: 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * dx,
      y: 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * dy,
    };
  };
  if (!enlargeArrowhead) {
    return Array.from({ length: BEZIER_SEGMENTS + 1 }, (_, i) => at(i / BEZIER_SEGMENTS));
  }

  // Walk backwards from the endpoint on the original cubic. Keep the last
  // chord at the full arrowhead length, then reduce the sampling interval
  // gradually toward the parent. This retains a dense, fluid curve while
  // avoiding the sharp point-spacing jump that made the spline look kinked.
  const chordLength = Math.min(ARROWHEAD_TAIL_LENGTH, Math.hypot(dx, dy) * 0.4);
  const minChordLength = Math.min(12, chordLength);
  const reversed = [at(1)];
  let currentT = 1;
  let requestedChordLength = chordLength;
  while (currentT > 0) {
    let low = 0;
    let high = currentT;
    const distanceAt = (t: number) => {
      const point = at(t);
      const current = reversed[reversed.length - 1];
      return Math.hypot(current.x - point.x, current.y - point.y);
    };
    if (distanceAt(0) <= requestedChordLength) {
      reversed.push(at(0));
      break;
    }
    for (let i = 0; i < 24; i++) {
      const middle = (low + high) / 2;
      if (distanceAt(middle) > requestedChordLength) low = middle;
      else high = middle;
    }
    // low is just beyond the requested chord distance while walking backwards,
    // so the terminal segment stays at least large enough for the arrowhead.
    currentT = low;
    reversed.push(at(currentT));
    requestedChordLength = Math.max(minChordLength, requestedChordLength * 0.8);
  }
  return reversed.reverse();
}

/** Smooth connector routes matching XMind's stable fan-out at any branch count. */
export function branchGeometry(
  start: Vec, end: Vec, path: BranchPath, axis: ConnectorAxis = "auto", enlargeArrowhead = false,
): BranchGeometry {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const bar = (factor: number): Vec[] => [
    { x: 0, y: 0 }, { x: dx * factor, y: 0 }, { x: dx * factor, y: dy }, { x: dx, y: dy },
  ];
  let route: Vec[];
  switch (path) {
    case "bracket": route = bar(0.5); break;
    case "bracket-near-child": route = bar(0.8); break;
    case "curly": route = bar(0.3); break;
    case "curly-near-child": route = bar(0.7); break;
    case "rounded-elbow": route = bar(0.5); break;
    case "angle": route = [{ x: 0, y: 0 }, { x: dx * 0.5, y: 0 }, { x: dx, y: dy }]; break;
    case "bezier": route = smoothBezier(dx, dy, axis, enlargeArrowhead); break;
    case "bezier-vertical": route = smoothBezier(dx, dy, "vertical", enlargeArrowhead); break;
    case "straight": route = [{ x: 0, y: 0 }, { x: dx, y: dy }]; break;
  }
  // Match the old path helper: remove adjacent duplicates (e.g. a bracket with no vertical offset).
  route = route.filter((p, i) => i === 0 || p.x !== route[i - 1].x || p.y !== route[i - 1].y);
  const xs = route.map((p) => p.x + start.x), ys = route.map((p) => p.y + start.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return {
    x, y,
    width: Math.max(...xs) - x,
    height: Math.max(...ys) - y,
    points: route.map((p, i) => [xs[i] - x, ys[i] - y]),
    roundness: branchRoundness(path),
  };
}

/** The connector fitted into a width × height box, drawn for the shape picker. */
export function branchPreview(path: BranchPath, width: number, height: number, padding = 4): number[][] {
  const g = branchGeometry({ x: 0, y: 0 }, { x: 100, y: 42 }, path);
  const scale = Math.max(0.01, Math.min(
    g.width > 0 ? (width - 2 * padding) / g.width : 1,
    g.height > 0 ? (height - 2 * padding) / g.height : 1,
  ));
  const ox = (width - g.width * scale) / 2;
  const oy = (height - g.height * scale) / 2;
  return g.points.map(([x, y]) => [ox + x * scale, oy + y * scale]);
}

/** The Excalidraw properties of a branch line: stroke, width, dash pattern, roughness and endpoint. */
export function branchLineProperties(settings: BranchSettings, depth: number, color: string): Partial<El> {
  const handDrawn = settings.lineStyle === "handDrawn" || settings.lineStyle === "handDrawnDashed";
  const strokeStyle = settings.lineStyle === "dashed" || settings.lineStyle === "handDrawnDashed" ? "dashed"
    : settings.lineStyle === "dotted" ? "dotted" : "solid";
  const oldWidths: Record<LegacyBranchWidth, { main: number; sub: number }> = {
    thin: { main: 1.5, sub: 1 },
    medium: { main: 2, sub: 1.5 },
    thick: { main: 3, sub: 2.5 },
  };
  const legacy = settings.legacyWidthPreset === settings.width ? oldWidths[settings.legacyWidthPreset] : null;
  const strokeWidth = legacy
    ? (depth === 1 ? legacy.main : legacy.sub)
    : settings.width === "auto" ? (depth === 1 ? 2 : 1.5) : BRANCH_STROKE_WIDTHS[settings.width];
  return {
    strokeColor: settings.rainbow ? color : settings.color,
    strokeWidth,
    strokeStyle,
    roughness: handDrawn ? 1.5 : 0,
    startArrowhead: null,
    endArrowhead: branchArrowhead(settings.end),
  };
}