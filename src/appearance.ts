/** Native Excalidraw node appearance options exposed by the Chinese shape editor. */
export type NodeOutline = "roundedRectangle" | "rectangle" | "capsule" | "ellipse" | "diamond";
export type NodeFillStyle = "solid" | "hachure" | "cross-hatch" | "zigzag" | "none";
export type NodeBorderStyle = "solid" | "dashed" | "handDrawn" | "handDrawnDashed" | "none";
export type NodeBorderWidth = "auto" | "hairline" | "thin" | "medium" | "thick" | "bold";

export interface NodeAppearance {
  outline?: NodeOutline;
  fillStyle?: NodeFillStyle;
  fillColor?: string;
  borderStyle?: NodeBorderStyle;
  borderColor?: string;
  borderWidth?: NodeBorderWidth;
  fixedWidth?: number;
  /** Original Excalidraw roughness, kept so Reset all can restore the node exactly. */
  baseRoughness?: number;
}

export const NODE_OUTLINES: Record<NodeOutline, string> = {
  roundedRectangle: "圆角矩形",
  rectangle: "直角矩形",
  capsule: "胶囊形",
  ellipse: "椭圆/圆形",
  diamond: "菱形",
};

export const NODE_FILL_STYLES: Record<NodeFillStyle, string> = {
  solid: "纯色填充",
  hachure: "手绘纹理（斜线）",
  "cross-hatch": "手绘纹理（交叉线）",
  zigzag: "手绘纹理（锯齿）",
  none: "无填充（透明）",
};

export const NODE_BORDER_STYLES: Record<NodeBorderStyle, string> = {
  solid: "标准实线",
  dashed: "短虚线",
  handDrawn: "手绘实线",
  handDrawnDashed: "手绘虚线",
  none: "无边框",
};

export const NODE_BORDER_WIDTHS: Record<NodeBorderWidth, string> = {
  auto: "默认（跟随主题）",
  hairline: "极细",
  thin: "细",
  medium: "中等",
  thick: "粗",
  bold: "加粗",
};

const outlines = new Set<string>(Object.keys(NODE_OUTLINES));
const fills = new Set<string>(Object.keys(NODE_FILL_STYLES));
const borders = new Set<string>(Object.keys(NODE_BORDER_STYLES));
const borderWidths = new Set<string>(Object.keys(NODE_BORDER_WIDTHS));

/** Converts #RGB, #RRGGBB or rgb(r,g,b) to the hex form accepted by Excalidraw. */
export function normalizeHexColor(input: unknown): string | null {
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

/** Validates stored data too, since drawings can be edited outside this plugin. */
export function normalizeAppearance(value: unknown): NodeAppearance {
  if (!value || typeof value !== "object") return {};
  const raw = value as Record<string, unknown>;
  const result: NodeAppearance = {};
  if (typeof raw.outline === "string" && outlines.has(raw.outline)) result.outline = raw.outline as NodeOutline;
  if (typeof raw.fillStyle === "string" && fills.has(raw.fillStyle)) result.fillStyle = raw.fillStyle as NodeFillStyle;
  if (typeof raw.fillColor === "string") {
    const color = normalizeHexColor(raw.fillColor);
    if (color) result.fillColor = color;
  }
  if (typeof raw.borderStyle === "string" && borders.has(raw.borderStyle)) result.borderStyle = raw.borderStyle as NodeBorderStyle;
  if (typeof raw.borderColor === "string") {
    const color = normalizeHexColor(raw.borderColor);
    if (color) result.borderColor = color;
  }
  if (typeof raw.borderWidth === "string" && borderWidths.has(raw.borderWidth)) result.borderWidth = raw.borderWidth as NodeBorderWidth;
  if (typeof raw.fixedWidth === "number" && Number.isFinite(raw.fixedWidth) && raw.fixedWidth >= 40 && raw.fixedWidth <= 2000)
    result.fixedWidth = Math.round(raw.fixedWidth);
  if (typeof raw.baseRoughness === "number" && Number.isFinite(raw.baseRoughness) && raw.baseRoughness >= 0 && raw.baseRoughness <= 2)
    result.baseRoughness = raw.baseRoughness;
  return result;
}
