// Pure layout math, no Obsidian or Excalidraw dependencies (unit-tested in test/layout.test.ts).

export type Side = "R" | "L";
export interface Vec { x: number; y: number; }
export interface Size { w: number; h: number; }
export interface Box { x: number; y: number; w: number; h: number; }

export interface LNode {
  id: string;
  side: Side | null; // null only for the root
  children: LNode[];
  summaries?: LSummary[];
  boundaries?: LBoundary[];
  folded?: boolean; // children, summaries and boundaries are hidden and left out of the layout
  callout?: string; // id of the callout right above the node, which the size function measures
}

/** Summary topic attached to a range of the parent's children, drawn beyond a brace spanning their subtrees. */
export interface LSummary {
  node: LNode;
  covers: string[]; // ids of the consecutive children the summary spans
}

/** Boundary drawn around a range of the parent's children and their subtrees; its id also keys its title size. */
export interface LBoundary {
  id: string;
  covers: string[]; // ids of the consecutive children the boundary encloses
}

/** Brace box; its tip points away from the summarized topics, toward the summary. */
export interface Brace extends Box { side: Side; }

export interface Layout {
  boxes: Map<string, Box>;
  braces: Map<string, Brace>; // summary id -> brace
  boundaries: Map<string, { frame: Box; title: Box }>; // boundary id -> frame and the title tab on its top edge
  callouts: Map<string, Box>; // node id -> the bubble of its callout
}

/** Position info read from the scene, used to detect manual moves since the last layout. */
export interface PlacedInfo {
  x: number;
  y: number;
  lx?: number; // x where the layout last placed the node
  ly?: number;
  ox: number; // accumulated manual offset
  oy: number;
}

export const ROOT_H_GAP = 70;
export const H_GAP = 40;
export const V_GAP_L1 = 24;
export const V_GAP = 12;
export const BRACE_GAP = 10; // summarized subtrees to brace
export const BRACE_W = 18; // brace including its tip
export const SUMMARY_GAP = 12; // brace tip to summary topic
export const BOUNDARY_PAD = 10; // enclosed subtrees to boundary frame
export const TITLE_INSET = 14; // frame's left edge to its title tab
export const TITLE_OVERLAP = 2; // title tab reaching down over the frame's top edge
export const MOVE_EPSILON = 0.5; // less than this from where the layout put it is not a manual move
export const CALLOUT_GAP = 16; // callout bubble to its topic, which its tail spans
export const TAIL_HALF = 7; // half the width of a callout's tail where it leaves the bubble
export const TAIL_INSET = 6; // tail reaching up behind the bubble, so it seems to grow out of it

const vGap = (depth: number) => (depth <= 1 ? V_GAP_L1 : V_GAP);

/** Index range of the covered ids among kids, when they are all there. */
function rangeIn(kids: LNode[], covers: string[]): { from: number; to: number } | null {
  const idx = covers.map((id) => kids.findIndex((k) => k.id === id));
  if (!idx.length || idx.some((i) => i < 0)) return null;
  return { from: Math.min(...idx), to: Math.max(...idx) };
}

/** Children grouped for stacking: a single child, or a run of children spanned by one or more summaries. */
interface Segment { kids: LNode[]; summaries: LSummary[]; }

function segments(kids: LNode[], summaries: LSummary[] | undefined): Segment[] {
  const ranges: { from: number; to: number; s: LSummary }[] = [];
  for (const s of summaries ?? []) {
    const r = rangeIn(kids, s.covers);
    if (r) ranges.push({ ...r, s });
  }
  ranges.sort((a, b) => a.from - b.from);
  const out: Segment[] = [];
  let i = 0;
  let r = 0;
  while (i < kids.length) {
    if (r < ranges.length && ranges[r].from === i) {
      // Overlapping ranges share one segment.
      let to = ranges[r].to;
      const ss: LSummary[] = [];
      while (r < ranges.length && ranges[r].from <= to) {
        to = Math.max(to, ranges[r].to);
        ss.push(ranges[r++].s);
      }
      out.push({ kids: kids.slice(i, to + 1), summaries: ss });
      i = to + 1;
    } else {
      out.push({ kids: [kids[i++]], summaries: [] });
    }
  }
  return out;
}

/** The tree as shown: a folded node keeps none of its children, summaries and boundaries. */
function shown(n: LNode): LNode {
  if (n.folded) return { id: n.id, side: n.side, children: [], callout: n.callout };
  return {
    id: n.id,
    side: n.side,
    callout: n.callout,
    children: n.children.map(shown),
    summaries: n.summaries?.map((s) => ({ node: shown(s.node), covers: s.covers })),
    boundaries: n.boundaries,
  };
}

/**
 * Turns manual moves since the last layout into per-node offsets.
 * A node moved together with its parent keeps its offset, so dragging a whole subtree
 * only records the offset on the subtree root.
 */
export function updateOffsets(tree: LNode, info: (id: string) => PlacedInfo): Map<string, Vec> {
  const root = shown(tree); // hidden nodes keep their offsets
  const result = new Map<string, Vec>();
  const observed = (id: string): Vec => {
    const i = info(id);
    if (i.lx === undefined || i.ly === undefined) return { x: 0, y: 0 };
    return { x: i.x - i.lx, y: i.y - i.ly };
  };
  const visit = (n: LNode, parentObs: Vec) => {
    const i = info(n.id);
    const obs = observed(n.id);
    const moved = Math.abs(obs.x) > MOVE_EPSILON || Math.abs(obs.y) > MOVE_EPSILON;
    result.set(n.id, moved ? { x: i.ox + obs.x - parentObs.x, y: i.oy + obs.y - parentObs.y } : { x: i.ox, y: i.oy });
    for (const c of n.children) visit(c, obs);
    for (const s of n.summaries ?? []) visit(s.node, obs);
  };
  const rootObs = observed(root.id);
  for (const c of root.children) visit(c, rootObs);
  for (const s of root.summaries ?? []) visit(s.node, rootObs);
  return result;
}

/**
 * Horizontal mind map layout: root centered at rootCenter, level-1 branches on the right or left,
 * each subtree stacked vertically and centered on its parent. Offsets shift a node and its subtree.
 * A summary sits beyond the summarized subtrees, centered on them, and its range gets extra room
 * when the summary's own subtree is taller. A boundary frames its subtrees, with room kept above
 * for its title. Summaries and boundaries take in the ones within their range. A callout sits right
 * above its topic, centered on it, with room kept for it among the siblings.
 * Nodes hidden by a folded ancestor get no box.
 */
export function computeLayout(
  tree: LNode,
  size: (id: string) => Size,
  offset: (id: string) => Vec,
  rootCenter: Vec,
): Layout {
  const root = shown(tree);
  const subtreeHeight = new Map<string, number>();
  const above = new Map<string, number>(); // top of the subtree to the middle of its topic

  // Extra room above the first and below the last child a boundary encloses.
  type Margins = { top: (id: string) => number; bottom: (id: string) => number };
  const margins = (owner: LNode, kids: LNode[]): Margins => {
    const top = new Map<string, number>();
    const bottom = new Map<string, number>();
    for (const b of owner.boundaries ?? []) {
      const r = rangeIn(kids, b.covers);
      if (!r) continue;
      const first = kids[r.from].id;
      const last = kids[r.to].id;
      top.set(first, (top.get(first) ?? 0) + BOUNDARY_PAD + size(b.id).h - TITLE_OVERLAP);
      bottom.set(last, (bottom.get(last) ?? 0) + BOUNDARY_PAD);
    }
    return { top: (id) => top.get(id) ?? 0, bottom: (id) => bottom.get(id) ?? 0 };
  };
  const kidsHeight = (kids: LNode[], m: Margins, depth: number) =>
    kids.reduce((a, k) => a + m.top(k.id) + subtreeHeight.get(k.id)! + m.bottom(k.id), 0) + vGap(depth) * (kids.length - 1);
  const segmentHeight = (g: Segment, m: Margins, depth: number) =>
    Math.max(kidsHeight(g.kids, m, depth), ...g.summaries.map((s) => subtreeHeight.get(s.node.id)!));
  const stackHeight = (segs: Segment[], m: Margins, depth: number) =>
    segs.reduce((a, g) => a + segmentHeight(g, m, depth), 0) + vGap(depth) * (segs.length - 1);

  const measure = (n: LNode, depth: number): number => {
    for (const c of n.children) measure(c, depth + 1);
    for (const s of n.summaries ?? []) measure(s.node, depth + 1);
    const own = size(n.id).h;
    const lift = n.callout ? size(n.callout).h + CALLOUT_GAP : 0;
    const kids = n.children;
    const stack = kids.length ? stackHeight(segments(kids, n.summaries), margins(n, kids), depth + 1) : 0;
    // The subtree is centered on the topic, but a callout only takes room above it.
    const up = Math.max(stack / 2, own / 2 + lift);
    const h = up + Math.max(stack / 2, own / 2);
    subtreeHeight.set(n.id, h);
    above.set(n.id, up);
    return h;
  };
  for (const c of root.children) measure(c, 1);
  for (const s of root.summaries ?? []) measure(s.node, 1);

  const boxes = new Map<string, Box>();
  const braces = new Map<string, Brace>();
  const boundaries = new Map<string, { frame: Box; title: Box }>();
  const callouts = new Map<string, Box>();
  const decorations = new Map<string, Box[]>(); // summary or boundary id -> everything it draws
  const placeCallout = (n: LNode, box: Box) => {
    if (n.callout) callouts.set(n.id, calloutBox(box, size(n.callout), n.side));
  };
  // A topic and the part of its callout wider than it: its subtopics go beyond both, so the callout doesn't cover them.
  const reach = (n: LNode, box: Box): Box => {
    const c = callouts.get(n.id);
    if (!c) return box;
    const x = Math.min(box.x, c.x);
    return { ...box, x, w: Math.max(box.x + box.w, c.x + c.w) - x };
  };
  const rs = size(root.id);
  const rootBox = { x: rootCenter.x - rs.w / 2, y: rootCenter.y - rs.h / 2, w: rs.w, h: rs.h };
  boxes.set(root.id, rootBox);
  placeCallout(root, rootBox);

  const subtreeBoxes = (n: LNode): Box[] => [
    boxes.get(n.id)!,
    ...(callouts.has(n.id) ? [callouts.get(n.id)!] : []),
    ...n.children.flatMap(subtreeBoxes),
    ...(n.summaries ?? []).flatMap((s) => decorations.get(s.node.id) ?? []),
    ...(n.boundaries ?? []).flatMap((b) => decorations.get(b.id) ?? []),
  ];
  const bounds = (bs: Box[]): Box => {
    const x = Math.min(...bs.map((b) => b.x));
    const y = Math.min(...bs.map((b) => b.y));
    return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y };
  };

  const placeSummary = (s: LSummary, covered: Box[], side: Side, depth: number) => {
    const c = bounds(covered);
    const brace: Brace =
      side === "R"
        ? { x: c.x + c.w + BRACE_GAP, y: c.y, w: BRACE_W, h: c.h, side }
        : { x: c.x - BRACE_GAP - BRACE_W, y: c.y, w: BRACE_W, h: c.h, side };
    braces.set(s.node.id, brace);
    const sz = size(s.node.id);
    const o = offset(s.node.id);
    const x = side === "R" ? brace.x + brace.w + SUMMARY_GAP : brace.x - SUMMARY_GAP - sz.w;
    const box = { x: x + o.x, y: c.y + c.h / 2 - sz.h / 2 + o.y, w: sz.w, h: sz.h };
    boxes.set(s.node.id, box);
    placeCallout(s.node, box);
    place(reach(s.node, box), s.node, s.node.children, side, depth + 1);
    decorations.set(s.node.id, [brace, ...subtreeBoxes(s.node)]);
  };

  const placeBoundary = (b: LBoundary, covered: Box[]) => {
    const c = bounds(covered);
    const frame = { x: c.x - BOUNDARY_PAD, y: c.y - BOUNDARY_PAD, w: c.w + 2 * BOUNDARY_PAD, h: c.h + 2 * BOUNDARY_PAD };
    const t = size(b.id);
    const title = { x: frame.x + TITLE_INSET, y: frame.y - t.h + TITLE_OVERLAP, w: t.w, h: t.h };
    boundaries.set(b.id, { frame, title });
    decorations.set(b.id, [frame, title]);
  };

  const place = (parent: Box, owner: LNode, kids: LNode[], side: Side, depth: number) => {
    if (!kids.length) return;
    const gap = vGap(depth);
    const m = margins(owner, kids);
    const segs = segments(kids, owner.summaries);
    let top = parent.y + parent.h / 2 - stackHeight(segs, m, depth) / 2;
    const hGap = depth === 1 ? ROOT_H_GAP : H_GAP;
    for (const g of segs) {
      const gh = segmentHeight(g, m, depth);
      let t = top + (gh - kidsHeight(g.kids, m, depth)) / 2;
      for (const k of g.kids) {
        t += m.top(k.id);
        const s = size(k.id);
        const sh = subtreeHeight.get(k.id)!;
        const o = offset(k.id);
        const x = side === "R" ? parent.x + parent.w + hGap : parent.x - hGap - s.w;
        const box = { x: x + o.x, y: t + above.get(k.id)! - s.h / 2 + o.y, w: s.w, h: s.h };
        boxes.set(k.id, box);
        placeCallout(k, box);
        place(reach(k, box), k, k.children, side, depth + 1);
        t += sh + m.bottom(k.id) + gap;
      }
      top += gh + gap;
    }

    // Summaries and boundaries of this level, narrowest first, so each takes in those within its range.
    const fits = (covers: string[]) => !!rangeIn(kids, covers);
    type Deco = { id: string; covers: string[]; summary?: LSummary; boundary?: LBoundary };
    const decos: Deco[] = [
      ...(owner.boundaries ?? []).filter((b) => fits(b.covers)).map((b) => ({ id: b.id, covers: b.covers, boundary: b })),
      ...(owner.summaries ?? []).filter((s) => fits(s.covers)).map((s) => ({ id: s.node.id, covers: s.covers, summary: s })),
    ];
    decos.sort((a, b) => a.covers.length - b.covers.length || (a.boundary ? 0 : 1) - (b.boundary ? 0 : 1));
    const done: Deco[] = [];
    for (const d of decos) {
      const covered = [
        ...kids.filter((k) => d.covers.includes(k.id)).flatMap(subtreeBoxes),
        ...done.filter((x) => x.covers.every((id) => d.covers.includes(id))).flatMap((x) => decorations.get(x.id)!),
      ];
      if (d.summary) placeSummary(d.summary, covered, side, depth);
      else placeBoundary(d.boundary!, covered);
      done.push(d);
    }
  };
  place(reach(root, rootBox), root, root.children.filter((c) => c.side !== "L"), "R", 1);
  place(reach(root, rootBox), root, root.children.filter((c) => c.side === "L"), "L", 1);
  return { boxes, braces, boundaries, callouts };
}


export type CanvasStructure =
  | "balanced" | "clockwise" | "free" | "right" | "left"
  | "logicRight" | "logicLeft" | "braceRight" | "braceLeft"
  | "orgDown" | "orgUp" | "treeRight" | "treeLeft"
  | "timelineHorizontal" | "timelineVertical" | "fishboneLeft" | "fishboneRight"
  | "matrix" | "treeTable";

const SPECIAL_STRUCTURES = new Set<CanvasStructure>([
  "logicRight", "logicLeft", "braceRight", "braceLeft", "orgDown", "orgUp", "treeRight", "treeLeft",
  "timelineHorizontal", "timelineVertical", "fishboneLeft", "fishboneRight", "matrix", "treeTable",
]);

/** Layout for the selected XMind canvas structure. Legacy maps keep the mature mind-map layout. */
export function computeCanvasLayout(
  tree: LNode,
  size: (id: string) => Size,
  offset: (id: string) => Vec,
  rootCenter: Vec,
  structure: CanvasStructure,
): Layout {
  if (!SPECIAL_STRUCTURES.has(structure)) return computeLayout(tree, size, offset, rootCenter);

  // The specialized layouts currently operate on the topic hierarchy only. Retain the existing
  // robust annotation layout whenever a map uses summaries, boundaries, or callouts rather than
  // silently moving those decorations to unrelated positions.
  const hasAnnotations = (n: LNode): boolean =>
    !!(n.summaries?.length || n.boundaries?.length || n.callout) || n.children.some(hasAnnotations);
  if (hasAnnotations(tree)) return computeLayout(tree, size, offset, rootCenter);

  const root = shown(tree);
  const boxes = new Map<string, Box>();
  const braces = new Map<string, Brace>();
  const boundaries = new Map<string, { frame: Box; title: Box }>();
  const callouts = new Map<string, Box>();
  const dims = (n: LNode) => size(n.id);
  const children = (n: LNode) => n.folded ? [] : n.children;
  const gap = (depth: number) => depth === 1 ? ROOT_H_GAP : H_GAP;
  const rootSize = dims(root);
  const rootBox: Box = { x: rootCenter.x - rootSize.w / 2, y: rootCenter.y - rootSize.h / 2, ...rootSize };
  boxes.set(root.id, rootBox);
  const ownOffset = (id: string): Vec => offset(id);
  const moved = (b: Box, o: Vec): Box => ({ ...b, x: b.x + o.x, y: b.y + o.y });

  /** Place a horizontal hierarchy; child subtrees are stacked and centered on their parent. */
  const horizontalMeasure = new Map<string, number>();
  const measureHorizontal = (n: LNode, depth: number): number => {
    const kids = children(n);
    const total = kids.reduce((sum, c) => sum + measureHorizontal(c, depth + 1), 0) + Math.max(0, kids.length - 1) * vGap(depth + 1);
    const span = Math.max(dims(n).h, total);
    horizontalMeasure.set(n.id, span);
    return span;
  };
  const horizontalExtent = new Map<string, number>();
  const measureHorizontalExtent = (n: LNode, depth: number): number => {
    const kids = children(n);
    const extent = dims(n).w + (kids.length ? gap(depth) + Math.max(...kids.map((c) => measureHorizontalExtent(c, depth + 1))) : 0);
    horizontalExtent.set(n.id, extent);
    return extent;
  };
  const placeHorizontal = (n: LNode, box: Box, direction: "R" | "L", depth: number) => {
    const placed = moved(box, ownOffset(n.id));
    boxes.set(n.id, placed);
    const kids = children(n);
    if (!kids.length) return;
    const total = kids.reduce((sum, c) => sum + horizontalMeasure.get(c.id)!, 0) + vGap(depth + 1) * (kids.length - 1);
    let y = placed.y + placed.h / 2 - total / 2;
    for (const c of kids) {
      const cs = dims(c);
      const span = horizontalMeasure.get(c.id)!;
      const x = direction === "R" ? placed.x + placed.w + gap(depth) : placed.x - gap(depth) - cs.w;
      const cb = { x, y: y + span / 2 - cs.h / 2, ...cs };
      placeHorizontal(c, cb, direction, depth + 1);
      y += span + vGap(depth + 1);
    }
  };

  /** Place a vertical hierarchy; child subtrees sit side-by-side below/above their parent. */
  const verticalMeasure = new Map<string, number>();
  const verticalHeight = new Map<string, number>();
  const measureVertical = (n: LNode, depth: number): number => {
    const kids = children(n);
    const total = kids.reduce((sum, c) => sum + measureVertical(c, depth + 1), 0) + vGap(depth + 1) * (kids.length - 1);
    const span = Math.max(dims(n).w, total);
    const height = dims(n).h + (kids.length ? gap(depth) + Math.max(...kids.map((c) => verticalHeight.get(c.id)!)) : 0);
    verticalMeasure.set(n.id, span);
    verticalHeight.set(n.id, height);
    return span;
  };
  const placeVertical = (n: LNode, box: Box, direction: "D" | "U", depth: number) => {
    const placed = moved(box, ownOffset(n.id));
    boxes.set(n.id, placed);
    const kids = children(n);
    if (!kids.length) return;
    const total = kids.reduce((sum, c) => sum + verticalMeasure.get(c.id)!, 0) + vGap(depth + 1) * (kids.length - 1);
    let x = placed.x + placed.w / 2 - total / 2;
    for (const c of kids) {
      const cs = dims(c);
      const span = verticalMeasure.get(c.id)!;
      const y = direction === "D" ? placed.y + placed.h + gap(depth) : placed.y - gap(depth) - cs.h;
      const cb = { x: x + span / 2 - cs.w / 2, y, ...cs };
      placeVertical(c, cb, direction, depth + 1);
      x += span + vGap(depth + 1);
    }
  };

  const placeRootChildHorizontal = (direction: "R" | "L") => {
    const kids = children(root);
    for (const c of kids) measureHorizontal(c, 1);
    const total = kids.reduce((sum, c) => sum + horizontalMeasure.get(c.id)!, 0) + vGap(1) * (kids.length - 1);
    let y = rootBox.y + rootBox.h / 2 - total / 2;
    for (const c of kids) {
      const cs = dims(c);
      const span = horizontalMeasure.get(c.id)!;
      const x = direction === "R" ? rootBox.x + rootBox.w + ROOT_H_GAP : rootBox.x - ROOT_H_GAP - cs.w;
      placeHorizontal(c, { x, y: y + span / 2 - cs.h / 2, ...cs }, direction, 1);
      y += span + vGap(1);
    }
  };
  const placeRootChildVertical = (direction: "D" | "U") => {
    const kids = children(root);
    for (const c of kids) measureVertical(c, 1);
    const total = kids.reduce((sum, c) => sum + verticalMeasure.get(c.id)!, 0) + vGap(1) * (kids.length - 1);
    let x = rootBox.x + rootBox.w / 2 - total / 2;
    for (const c of kids) {
      const cs = dims(c);
      const span = verticalMeasure.get(c.id)!;
      const y = direction === "D" ? rootBox.y + rootBox.h + ROOT_H_GAP : rootBox.y - ROOT_H_GAP - cs.h;
      placeVertical(c, { x: x + span / 2 - cs.w / 2, y, ...cs }, direction, 1);
      x += span + vGap(1);
    }
  };

  if (["logicRight", "braceRight", "treeRight"].includes(structure)) placeRootChildHorizontal("R");
  else if (["logicLeft", "braceLeft", "treeLeft"].includes(structure)) placeRootChildHorizontal("L");
  else if (structure === "orgDown") placeRootChildVertical("D");
  else if (structure === "orgUp") placeRootChildVertical("U");
  else if (structure === "timelineHorizontal" || structure === "timelineVertical") {
    const horizontal = structure === "timelineHorizontal";
    const kids = children(root);
    // Each milestone gets an exclusive slot sized for its full subtree; details branch off the axis.
    if (horizontal) {
      for (const c of kids) measureVertical(c, 1);
      let x = rootBox.x + rootBox.w + ROOT_H_GAP;
      for (const c of kids) {
        const cs = dims(c), span = verticalMeasure.get(c.id)!;
        const slot = Math.max(cs.w, span);
        const box = { x: x + slot / 2 - cs.w / 2, y: rootCenter.y - cs.h / 2, ...cs };
        placeVertical(c, box, "D", 1);
        x += slot + H_GAP;
      }
    } else {
      for (const c of kids) measureHorizontal(c, 1);
      let y = rootBox.y + rootBox.h + ROOT_H_GAP;
      for (const c of kids) {
        const cs = dims(c), span = horizontalMeasure.get(c.id)!;
        const slot = Math.max(cs.h, span);
        const box = { x: rootCenter.x - cs.w / 2, y: y + slot / 2 - cs.h / 2, ...cs };
        placeHorizontal(c, box, "R", 1);
        y += slot + V_GAP_L1;
      }
    }
  } else if (structure === "fishboneLeft" || structure === "fishboneRight") {
    const direction: "R" | "L" = structure === "fishboneLeft" ? "R" : "L";
    const kids = children(root);
    // Root is the fish head. Main causes lie on the backbone; their causes alternate above/below it.
    let cursor = direction === "R" ? rootBox.x + rootBox.w + ROOT_H_GAP : rootBox.x - ROOT_H_GAP;
    for (const c of kids) {
      const cs = dims(c);
      const categoryX = direction === "R" ? cursor : cursor - cs.w;
      const category = { x: categoryX, y: rootCenter.y - cs.h / 2, ...cs };
      const placedCategory = moved(category, ownOffset(c.id));
      boxes.set(c.id, placedCategory);
      const causes = children(c);
      for (const cause of causes) {
        measureHorizontal(cause, 2);
        measureHorizontalExtent(cause, 2);
      }
      const up = causes.filter((_, i) => i % 2 === 0);
      const down = causes.filter((_, i) => i % 2 === 1);
      for (const [list, sign] of [[up, -1], [down, 1]] as const) {
        let y = placedCategory.y + placedCategory.h / 2 + sign * (cs.h / 2 + V_GAP_L1);
        for (const cause of list) {
          const s = dims(cause);
          const x = direction === "R" ? placedCategory.x + placedCategory.w + H_GAP : placedCategory.x - H_GAP - s.w;
          const b = { x, y: sign < 0 ? y - s.h : y, ...s };
          placeHorizontal(cause, b, direction, 2);
          y += s.h + V_GAP;
        }
      }
      const causeWidth = causes.reduce((w, cause) => Math.max(w, horizontalExtent.get(cause.id) ?? dims(cause).w), 0);
      const advance = Math.max(cs.w, cs.w + (causes.length ? H_GAP + causeWidth : 0)) + H_GAP;
      cursor += direction === "R" ? advance : -advance;
    }
  } else if (structure === "matrix") {
    const kids = children(root);
    for (const c of kids) measureVertical(c, 1);
    if (kids.length) {
      const cols = Math.ceil(Math.sqrt(kids.length));
      const rows = Math.ceil(kids.length / cols);
      const widths = Array.from({ length: cols }, (_, col) => Math.max(...kids.filter((_, i) => i % cols === col).map((c) => verticalMeasure.get(c.id)!)));
      const heights = Array.from({ length: rows }, (_, row) => Math.max(...kids.slice(row * cols, (row + 1) * cols).map((c) => verticalHeight.get(c.id)!)));
      const gridW = widths.reduce((a, b) => a + b, 0) + H_GAP * (cols - 1);
      let y = rootBox.y + rootBox.h + ROOT_H_GAP;
      const colX: number[] = [];
      let x = rootCenter.x - gridW / 2;
      for (const w of widths) { colX.push(x); x += w + H_GAP; }
      let i = 0;
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols && i < kids.length; col++, i++) {
          const c = kids[i], cs = dims(c);
          const box = { x: colX[col] + widths[col] / 2 - cs.w / 2, y, ...cs };
          placeVertical(c, box, "D", 1);
        }
        y += heights[row] + V_GAP_L1;
      }
    }
  } else if (structure === "treeTable") {
    // A single aligned row per topic, with indentation preserving the hierarchy.
    const rowGap = V_GAP_L1;
    let y = rootBox.y + rootBox.h + rowGap;
    const row = (n: LNode, depth: number, inherited: Vec) => {
      for (const c of children(n)) {
        const s = dims(c);
        const d = ownOffset(c.id);
        const o = { x: inherited.x + d.x, y: inherited.y + d.y };
        const b = moved({ x: rootBox.x + depth * 32, y, ...s }, o);
        boxes.set(c.id, b);
        y += s.h + rowGap;
        row(c, depth + 1, o);
      }
    };
    row(root, 1, { x: 0, y: 0 });
  }
  return { boxes, braces, boundaries, callouts };
}

export type ConnectorAxis = "auto" | "horizontal" | "vertical";

/**
 * The intended connector axis is a property of the layout, not the distance between topics.
 * Choosing the nearest edge from dx/dy made tall maps flip some horizontal branches onto the
 * top/bottom of the root as sibling count grew, which produced the wrong XMind-style fan-out.
 */
export function branchAxisForStructure(structure: CanvasStructure, depth: number): ConnectorAxis {
  if (["balanced", "clockwise", "free", "right", "left", "logicRight", "logicLeft", "braceRight", "braceLeft", "treeRight", "treeLeft"].includes(structure)) {
    return "horizontal";
  }
  if (structure === "orgDown" || structure === "orgUp" || structure === "treeTable") return "vertical";
  if (structure === "timelineHorizontal") return depth === 1 ? "horizontal" : "vertical";
  if (structure === "timelineVertical") return depth === 1 ? "vertical" : "horizontal";
  if (structure === "fishboneLeft" || structure === "fishboneRight") return depth === 2 ? "vertical" : "horizontal";
  if (structure === "matrix") return depth === 1 ? "auto" : "vertical";
  return "auto";
}

/** Geometric connector anchors; layout structures keep their intended axis as sibling counts change. */
export function edgePointsAuto(
  parent: Box,
  child: Box,
  axis: ConnectorAxis = "auto",
): { start: Vec; end: Vec; startFixedPoint: [number, number]; endFixedPoint: [number, number] } {
  const dx = child.x + child.w / 2 - (parent.x + parent.w / 2);
  const dy = child.y + child.h / 2 - (parent.y + parent.h / 2);
  const horizontal = axis === "horizontal" || (axis === "auto" && Math.abs(dx) >= Math.abs(dy));
  const right = dx >= 0;
  const down = dy >= 0;
  const startFixedPoint: [number, number] = horizontal ? [right ? 1 : 0, 0.5] : [0.5, down ? 1 : 0];
  const endFixedPoint: [number, number] = horizontal ? [right ? 0 : 1, 0.5] : [0.5, down ? 0 : 1];
  const point = (b: Box, p: [number, number]): Vec => ({ x: b.x + b.w * p[0], y: b.y + b.h * p[1] });
  return { start: point(parent, startFixedPoint), end: point(child, endFixedPoint), startFixedPoint, endFixedPoint };
}

/**
 * Position and width of a topic sized to its text. The edge toward its parent stays put: the left edge on the
 * right side, the right edge on the left side, and the central topic (no side) grows evenly both ways.
 */
export function fitToText(box: { x: number; width: number }, textWidth: number, minTextWidth: number, padX: number, side: Side | null): { x: number; width: number } {
  const width = Math.max(minTextWidth, Math.ceil(textWidth)) + 2 * padX;
  const x = side === null ? box.x + (box.width - width) / 2 : side === "L" ? box.x + box.width - width : box.x;
  return { x, width };
}

/**
 * The bubble of a callout of the given size, right above its topic and centered on it. One wider than a topic
 * on a side starts at the topic's edge toward its parent, so it stays clear of the parent and the connector.
 */
export function calloutBox(topic: Box, s: Size, side: Side | null = null): Box {
  const centered = topic.x + topic.w / 2 - s.w / 2;
  const x = s.w <= topic.w || side === null ? centered : side === "R" ? topic.x : topic.x + topic.w - s.w;
  return { x, y: topic.y - CALLOUT_GAP - s.h, w: s.w, h: s.h };
}

/**
 * Tail of a callout: a closed triangle from behind the bubble's bottom edge, where the bubble covers it,
 * straight down to the middle of its topic's top edge. Its position and points relative to it.
 */
export function tailPoints(bubble: Box, topic: Box): { x: number; y: number; points: number[][] } {
  const half = Math.min(TAIL_HALF, bubble.w / 4);
  const tip = { x: topic.x + topic.w / 2, y: topic.y - 2 };
  const cx = Math.min(Math.max(tip.x, bubble.x + half), bubble.x + bubble.w - half);
  const x = cx - half;
  const y = bubble.y + bubble.h - TAIL_INSET;
  return { x, y, points: [[0, 0], [2 * half, 0], [tip.x - x, tip.y - y], [0, 0]] };
}

/** Points of a brace polyline relative to its box, meant to be drawn as a smoothed line. */
export function bracePoints(b: Brace): number[][] {
  const r = Math.min(8, b.h / 4);
  const mid = b.w * 0.45;
  const pts = [[0, 0], [mid, r], [mid, b.h / 2 - r], [b.w, b.h / 2], [mid, b.h / 2 + r], [mid, b.h - r], [0, b.h]];
  return b.side === "R" ? pts : pts.map(([x, y]) => [b.w - x, y]);
}

/** Connector end points between a parent and a child box. */
export function edgePoints(parent: Box, child: Box, side: Side): { start: Vec; end: Vec } {
  const pcy = parent.y + parent.h / 2;
  const ccy = child.y + child.h / 2;
  return side === "R"
    ? { start: { x: parent.x + parent.w, y: pcy }, end: { x: child.x, y: ccy } }
    : { start: { x: parent.x, y: pcy }, end: { x: child.x + child.w, y: ccy } };
}

export const RELATION_GAP = 6; // topic to the end of a relationship
export const RELATION_BEND = 0.2; // sideways bulge of a new relationship, as a fraction of its length

/** Where the ray from the box's center toward the point leaves the box grown by the gap; the center when the point is inside. */
function exitPoint(b: Box, toward: Vec, gap: number): Vec {
  const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  const hw = b.w / 2 + gap;
  const hh = b.h / 2 + gap;
  if (Math.abs(dx) <= hw && Math.abs(dy) <= hh) return c;
  const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  return { x: c.x + dx * t, y: c.y + dy * t };
}

/**
 * Curved relationship from box a to box b, drawn through three points: its ends leave each box
 * toward the middle point, which bulges sideways from the straight line by bend times its length.
 */
export function relationPoints(a: Box, b: Box, bend: number): { start: Vec; mid: Vec; end: Vec } {
  const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const len = Math.hypot(cb.x - ca.x, cb.y - ca.y) || 1;
  const n = { x: -(cb.y - ca.y) / len, y: (cb.x - ca.x) / len };
  const control = { x: (ca.x + cb.x) / 2 + n.x * bend * len, y: (ca.y + cb.y) / 2 + n.y * bend * len };
  const start = exitPoint(a, control, RELATION_GAP);
  const end = exitPoint(b, control, RELATION_GAP);
  // The bulge is measured across the line between the ends, the way relationBend reads it back.
  const l = Math.hypot(end.x - start.x, end.y - start.y) || 1;
  const m = { x: -(end.y - start.y) / l, y: (end.x - start.x) / l };
  const mid = { x: (start.x + end.x) / 2 + m.x * bend * l, y: (start.y + end.y) / 2 + m.y * bend * l };
  return { start, mid, end };
}

/** The bend of a three-point relationship as drawn (points relative to its start), so a curve the user dragged is kept. */
export function relationBend(points: number[][]): number | null {
  if (points.length !== 3) return null;
  const [[x0, y0], [x1, y1], [x2, y2]] = points;
  const len = Math.hypot(x2 - x0, y2 - y0);
  if (len < 1) return null;
  const n = { x: -(y2 - y0) / len, y: (x2 - x0) / len };
  return ((x1 - (x0 + x2) / 2) * n.x + (y1 - (y0 + y2) / 2) * n.y) / len;
}

/**
 * Whether a topic dropped with its middle at the point lands on the box, to become its subtopic: inside it,
 * within the middle half of its height. Nearer its top or bottom edge, it goes between the box and its neighbour.
 */
export function dropsOnto(p: Vec, b: Box): boolean {
  return p.x >= b.x && p.x <= b.x + b.w && Math.abs(p.y - (b.y + b.h / 2)) <= b.h / 4;
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Center for a new area of the given size: the free spot inside the visible rectangle closest to its center,
 * or, when the view is full, just right of everything already in the drawing.
 */
export function findFreeSpot(view: Box, obstacles: Box[], size: Size, gap: number): Vec {
  const center = { x: view.x + view.w / 2, y: view.y + view.h / 2 };
  const free = (c: Vec) => {
    const b = { x: c.x - size.w / 2 - gap, y: c.y - size.h / 2 - gap, w: size.w + 2 * gap, h: size.h + 2 * gap };
    return !obstacles.some((o) => overlaps(b, o));
  };
  if (!obstacles.length || free(center)) return center;

  const stepX = size.w / 4;
  const stepY = size.h / 4;
  const nx = Math.max(0, Math.floor((view.w - size.w) / 2 / stepX));
  const ny = Math.max(0, Math.floor((view.h - size.h) / 2 / stepY));
  const candidates: Vec[] = [];
  for (let i = -nx; i <= nx; i++)
    for (let j = -ny; j <= ny; j++) candidates.push({ x: center.x + i * stepX, y: center.y + j * stepY });
  candidates.sort((a, b) => Math.hypot(a.x - center.x, a.y - center.y) - Math.hypot(b.x - center.x, b.y - center.y));
  const spot = candidates.find(free);
  if (spot) return spot;

  const right = Math.max(...obstacles.map((o) => o.x + o.w));
  return { x: right + gap + size.w / 2, y: center.y };
}
