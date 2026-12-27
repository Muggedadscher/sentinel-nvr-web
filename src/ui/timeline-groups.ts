/**
 * Event markers that would overlap on the vertical timeline become ONE marker with a count (DOM-free, tested in
 * test/ui/timeline-groups.test.tsx). At the start scale (2 h per screen) a minute is ~5 px: events a minute or two
 * apart lay on top of each other, the stack showed one marker and a tap opened the oldest (drawn last). A tap on a
 * group zooms into it instead (user 04.10.2026).
 */
import {
  SENTINEL_CLASS_PRIORITY,
  sentinelClassOf,
  sentinelEventSpan,
  type SentinelEvent,
  type SentinelEventClass,
} from '../api';

/** markers closer than this (px, centre to centre) form a group (the rule HAPulse's native app is tested against) */
export const GROUP_PX = 14;
/** on the camera page's timeline, as in the app: a group's capsule is 16 px tall with a line around it, so two never touch */
export const CAPSULE_PX = 19;
/** a thumbnail's height with the space below it */
export const THUMB_STEP = 82;
/** a tap zooms so the group fills this share of the viewport height */
export const GROUP_FILL = 0.5;
/** at least one zoom-button step per tap */
export const GROUP_MIN_STEP = 1.7;

export interface EventGroup {
  /** newest first, like the timeline draws them */
  events: SentinelEvent[];
  newest: SentinelEvent;
  oldest: SentinelEvent;
  /** most important class of all members (a person among cars colours the group like a person) */
  cls: SentinelEventClass;
}

/**
 * Groups events (sorted newest first) whose markers would be closer than `gapPx` at `px` pixels per ms. A group is
 * anchored at its newest event: a member lies less than `gapPx` below it, the next group starts at least `gapPx` below
 * it — the group marker sits at the newest event, so neighbouring markers never overlap and a long chain of events
 * does not melt into one group. Without a scale (px = 0, before the first layout) every event stands alone.
 */
export function groupEvents(eventsNewestFirst: SentinelEvent[], px: number, gapPx = GROUP_PX): EventGroup[] {
  const out: EventGroup[] = [];
  let cur: EventGroup | null = null;
  for (const ev of eventsNewestFirst) {
    if (cur && px > 0 && (cur.newest.timestamp - ev.timestamp) * px < gapPx) {
      cur.events.push(ev);
      cur.oldest = ev;
      continue;
    }
    cur = { events: [ev], newest: ev, oldest: ev, cls: 'motion' };
    out.push(cur);
  }
  for (const g of out) g.cls = groupClass(g.events);
  return out;
}

function groupClass(events: SentinelEvent[]): SentinelEventClass {
  let best = SENTINEL_CLASS_PRIORITY.length;
  for (const ev of events) {
    const i = SENTINEL_CLASS_PRIORITY.indexOf(sentinelClassOf(ev));
    if (i < best) best = i;
  }
  return SENTINEL_CLASS_PRIORITY[best] ?? 'motion';
}

/**
 * Scale after a tap on a group: its time span fills GROUP_FILL of the viewport, at least one zoom step, at most the
 * finest scale. `null` when the timeline is already at the finest scale — the events are seconds apart and no zoom
 * separates them.
 */
export function groupZoomPx(g: EventGroup, px: number, vh: number, maxPx: number): number | null {
  if (!(px > 0) || px >= maxPx * 0.999) return null;
  const span = g.newest.timestamp - g.oldest.timestamp;
  const want = span > 0 ? (vh * GROUP_FILL) / span : maxPx;
  return Math.min(maxPx, Math.max(want, px * GROUP_MIN_STEP));
}

/** From the first sighting of the oldest to the end of the last one to end; an event without a span is a moment. */
export function groupSpan(g: EventGroup, now: number): { from: number; to: number } {
  let from = g.oldest.timestamp,
    to = g.newest.timestamp;
  for (const ev of g.events) {
    const s = sentinelEventSpan(ev, now);
    if (!s) continue;
    from = Math.min(from, s.start);
    to = Math.max(to, s.end);
  }
  return { from, to };
}

/** least heights (px): a single event's bar, a group's capsule; the line around a bar */
const BAR_MIN = 8,
  GROUP_BAR_MIN = 16,
  BAR_LINE = 1.5;

/**
 * Where each group's bar is drawn, in px below `ref`'s place (px = pixels per ms, groups newest first and formed with
 * CAPSULE_PX): as long as it lasted, at least a tap's worth, and never into its neighbour. Two bars meet where the newer
 * one begins, at the latest halfway above the older group's newest event: the newest events are CAPSULE_PX apart, so a
 * capsule always has room.
 */
export function groupBars(
  groups: EventGroup[],
  px: number,
  now: number,
  ref: number,
): { group: EventGroup; from: number; to: number; top: number; height: number }[] {
  const newestAt = (g: EventGroup) => (ref - g.newest.timestamp) * px;
  let end = -Infinity;
  return groups.map((group, i) => {
    const { from, to } = groupSpan(group, now);
    const least = group.events.length > 1 ? GROUP_BAR_MIN : BAR_MIN;
    const middle = (ref - (from + to) / 2) * px,
      half = Math.max(least, (to - from) * px) / 2;
    const next = groups[i + 1];
    const limit = next && px > 0 ? newestAt(next) - CAPSULE_PX / 2 - BAR_LINE : Infinity;
    let bottom = Math.min(middle + half, limit);
    const top = Math.max(Math.min(middle - half, bottom - least), px > 0 ? end + 2 * BAR_LINE : -Infinity);
    bottom = Math.max(bottom, top + least);
    end = bottom;
    return { group, from, to, top, height: bottom - top };
  });
}

/** The groups that get a thumbnail (by their newest event). It depends on the scale only: none comes or goes while the
 *  timeline scrolls. Further out than 8 h per viewport there are none. */
export function picturedGroups(groups: EventGroup[], px: number, vh: number): Set<string> {
  const out = new Set<string>();
  if (!(px > vh / (8 * 3_600_000))) return out;
  let last: number | null = null;
  for (const g of groups) {
    const ts = g.newest.timestamp;
    if (last != null && (last - ts) * px < THUMB_STEP) continue;
    last = ts;
    out.add(g.newest.id);
  }
  return out;
}

/** Text on the group marker: the count, two digits at most. */
export function groupCountLabel(n: number): string {
  return n > 99 ? '99+' : String(n);
}
