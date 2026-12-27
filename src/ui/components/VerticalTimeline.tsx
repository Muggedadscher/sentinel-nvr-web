/**
 * Vertical timeline (Scrypted mechanics 1:1: fixed playhead at 35 %, native
 * scroll = scrub time-lapse, hold/release seeks, only the visible window is
 * rendered). Client, translate function and locale come from the SentinelUi context.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Plus, Minus } from 'lucide-react';
import {
  SENTINEL_DAY_MS as DAY,
  sentinelAddDays as addDays,
  sentinelWallMarks as wallMarks,
  sentinelWallSeconds as wallSec,
  sentinelClassOf as classOf,
  sentinelEventHidden,
  sentinelClipRuns,
  sentinelClipIndexFor,
  sentinelEventPlayTs as eventPlayTs,
  fmtDay as dayLabel,
  fmtDayPrefix,
  fmtAxisTime,
  fmtTimeSec,
  type SentinelClip as Clip,
  type SentinelEvent as NvrEvent,
} from '../../api';
import { rlog } from '../../player';
import { useSentinelUi } from '../context';
import { EventBadges, classLabel } from './ClassBadge';
import {
  CAPSULE_PX,
  groupBars,
  groupEvents,
  groupZoomPx,
  groupCountLabel,
  picturedGroups,
  type EventGroup,
} from '../timeline-groups';

/** least height (px) of a stretch of movement worth drawing */
const MOTION_MIN = 12;

export interface ScrubHandlers {
  /** first touch/wheel of a gesture (freeze, scrub profile on) */
  begin: () => void;
  /** every scroll frame: centre, smoothed velocity (timeline-ms per wall-s), smoothed centre */
  move: (centerTs: number, vel: number, smoothTs: number) => void;
  /** release (pointer/touch up after a move): land on ts at 1× */
  seek: (ts: number) => void;
  /** brief hold (250 ms without movement) mid-gesture: slow the time-lapse to 1× at the current position; only a large
   *  drift becomes a seek — every seek shows ~2.4 s of stale stream before the new picture, so step-wise wheel scrolling
   *  with a seek per step made the picture run back and forth (user 23.09.) */
  hold: (centerTs: number) => void;
  /** gesture settled (700 ms quiet): centerTs is the final target; auto-follow resumes once `following()` is true again —
   *  on the relay only when the picture plays at the target (PlayerController.scrubSettling) */
  idle: (centerTs: number) => void;
}
export interface TimelineProps {
  camId: string;
  /** continuous range: rangeStart = oldest loaded midnight, rangeEnd = end of today */
  rangeStart: number;
  rangeEnd: number;
  clips: Clip[];
  events: NvrEvent[];
  motion: [number, number][];
  live: boolean;
  playhead: () => number | null;
  following: () => boolean;
  filterOff: Record<string, boolean>;
  onEvent: (ev: NvrEvent) => void;
  /** a tap on a group of overlapping markers zoomed in and moved the view onto the group: play from ts there (a jump
   *  like an event click, without opening an event). Without it the timeline lands there like a scroll release. */
  onSeekTo?: (ts: number) => void;
  onGoLive: () => void;
  scrub: ScrubHandlers;
  /** centre of the view moved (throttled) — the page loads neighbouring days and updates the date chip */
  onCenter: (ts: number) => void;
  /** imperative jump: scroll the centre to ts (date chip / picker). With `span` (a clip) the timeline also comes closer
   *  until that much time takes a quarter of its height, never further away; when `clip` ends it goes back */
  jump: { ts: number; n: number; span?: number } | null;
  /** clip mode: the range as a band; `edge` = the edge that follows the playhead line (drawn stronger), `bad` = too long */
  clip?: { from: number; to: number; edge: 'from' | 'to' | null; bad?: boolean } | null;
  /** the view stays where it is (no auto-follow of now/playhead): an active clip edge sits on the line */
  hold?: boolean;
  /** centre under the line while the USER scrolls (every scroll frame of a gesture) — never for auto-follow, jumps,
   *  zoom or the range-end compensation (`onCenter` fires for all of them) */
  onUserCenter?: (ts: number) => void;
}
/**
 * Scrypted-style vertical timeline over SEVERAL days: newest at the top, the
 * FIXED centre line is the playhead; the content scrolls natively and simply
 * continues across midnight (day separators in the axis). A calm recording
 * band, on it one class-coloured bar per event as long as it lasted (several
 * close together are one capsule with their number), beside it movement, class
 * badges and thumbnails. Two fingers, the buttons or ctrl + wheel zoom.
 * Scrolling = scrub time-lapse (the server steers onto the centre): 700 ms of
 * silence end the gesture, and the view stays parked on the centre until the
 * picture plays there at 1× (then auto-follow). Only the visible window is
 * rendered (a fortnight of markers would otherwise be thousands of nodes).
 */
export function VerticalTimeline(p: TimelineProps) {
  const { client, t, locale } = useSentinelUi();
  const hhmm = (ts: number) => fmtAxisTime(ts, locale),
    hhmmss = (ts: number) => fmtTimeSec(ts, locale),
    dayLbl = (ts: number) => dayLabel(ts, locale);
  const scroll = useRef<HTMLDivElement>(null);
  const [vh, setVh] = useState(600);
  const [px, setPx] = useState(0); // px per ms
  const [, tick] = useState(0);
  const VT = useRef({
    user: 0,
    down: false,
    moved: false,
    previewing: false,
    vel: 0,
    smooth: null as number | null,
    lastC: null as { ts: number; at: number } | null,
    holdT: 0,
    relT: 0,
    lastCenterCb: 0,
    selfAt: 0,
    lastJumpLog: 0,
    idleAt: 0,
    selfTop: -1,
    backoffUntil: 0,
    lastForeignLog: 0,
    touching: false,
    pinch: null as { dist: number; px: number } | null,
  });
  useEffect(() => {
    const el = scroll.current!;
    const ro = new ResizeObserver(() => setVh(el.clientHeight || 600));
    ro.observe(el);
    setVh(el.clientHeight || 600);
    return () => ro.disconnect();
  }, []);
  const minPx = vh / (3 * DAY),
    maxPx = vh / (2 * 60 * 1000);
  useEffect(() => {
    if (!px && vh) setPx(vh / (2 * 3600 * 1000));
  }, [vh, px]);
  // the playhead sits at 35 % of the viewport (Scrypted: 241 px of 687), not centred: more past below, a little future above
  const HEAD = 0.35;
  const PAD = Math.ceil(vh * HEAD),
    PAD_BOT = Math.ceil(vh * (1 - HEAD));
  const span = p.rangeEnd - p.rangeStart;
  const yFor = (ts: number) => PAD + (p.rangeEnd - ts) * px;
  const tsForY = (y: number) => p.rangeEnd - (y - PAD) / px;
  // anchor of a pending zoom step (applyZoom → layout effect on px); y = null: on the line. The line's place is read when
  // the scale is applied, not before: the clip bar that comes with a jump makes the timeline lower in between
  const zoomAnchor = useRef<{ ts: number; y: number | null } | null>(null);
  // the scale before a clip brought the timeline closer; a zoom by the viewer forgets it
  const pxBefore = useRef<number | null>(null);
  // the centre from the CURRENT geometry: the hold (250 ms) and idle (700 ms) timers run closures of an older render, and
  // the page moves rangeEnd forward every 30 s while the scroll position is compensated at once — a centre computed with
  // the old rangeEnd was off by those 30 s and became the scrub target (the video landed 30 s beside the timeline, which
  // then jumped there; lab 30.09.2026)
  const geo = useRef({ rangeStart: p.rangeStart, rangeEnd: p.rangeEnd, px, vh, PAD });
  geo.current = { rangeStart: p.rangeStart, rangeEnd: p.rangeEnd, px, vh, PAD };
  const centerTs = () => {
    const g = geo.current;
    // px is 0 until the first layout pass (0/0 = NaN made the centre label throw when mounted neither live nor following)
    if (!(g.px > 0)) return Math.min(Date.now(), g.rangeEnd - 1);
    return g.rangeEnd - ((scroll.current?.scrollTop || 0) + g.vh * HEAD - g.PAD) / g.px;
  };
  const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  const clampRange = (ts: number) => clamp(ts, geo.current.rangeStart, geo.current.rangeEnd - 1);
  const setTop = (el: HTMLDivElement, top: number, why: string) => {
    const v = VT.current;
    v.selfAt = Date.now();
    el.scrollTop = top;
    v.selfTop = el.scrollTop;
    if (Math.abs(el.scrollTop - top) > 1.5) {
      // the browser refused (iOS during touch/momentum, or out of range) → don't retry every 100 ms
      v.backoffUntil = Date.now() + 400;
      if (Date.now() - v.lastForeignLog > 2000) {
        v.lastForeignLog = Date.now();
        rlog('follow-stuck', {
          why,
          want: Math.round(top),
          got: Math.round(el.scrollTop),
          max: el.scrollHeight - el.clientHeight,
          ch: el.clientHeight,
          vh,
          touching: v.touching,
          vis: document.visibilityState,
        });
      }
    }
  };
  const scrollCenter = (ts: number, why = 'follow') => {
    const el = scroll.current;
    if (!el) return;
    if (Date.now() < VT.current.backoffUntil) return;
    const top = yFor(ts) - vh * HEAD;
    if (Math.abs(el.scrollTop - top) > 0.5) setTop(el, top, why);
  };
  // initial position: "now"; imperative jumps from the page
  const init = useRef(false);
  useEffect(() => {
    if (!px || init.current) return;
    init.current = true;
    scrollCenter(Date.now());
    // runs once, when the scale is known (scrollCenter reads the current render's values)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [px]);
  const prevEnd = useRef(p.rangeEnd);
  // before paint, and re-rendered at once: this render computed the centre label from the new rangeEnd and the old scroll
  // position (30 s off every 30 s until the next tick), and a plain effect showed the shifted content for a frame
  useLayoutEffect(() => {
    const d = p.rangeEnd - prevEnd.current;
    prevEnd.current = p.rangeEnd;
    const el = scroll.current;
    if (d && el && px) {
      setTop(el, el.scrollTop + d * px, 'range');
      tick((n) => n + 1);
    }
    // only when the range end moves (setTop is a plain helper of this render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.rangeEnd, px]);
  useLayoutEffect(() => {
    const a = zoomAnchor.current;
    zoomAnchor.current = null;
    const el = scroll.current;
    if (a && el && px) {
      setTop(el, PAD + (p.rangeEnd - a.ts) * px - (a.y ?? vh * HEAD), 'zoom');
      tick((n) => n + 1);
    }
    // only when the scale changes (a zoom step set the anchor right before)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [px]);
  const jumped = useRef<number | null>(null);
  useEffect(() => {
    const j = p.jump;
    // once per request: a later change of the scale must not go back there
    if (!j || !px || jumped.current === j.n) return;
    jumped.current = j.n;
    const goal = j.span ? Math.min(maxPx, vh / 4 / j.span) : 0;
    if (goal > px) {
      pxBefore.current ??= px;
      zoomAnchor.current = { ts: j.ts, y: null };
      setPx(goal);
    } else scrollCenter(j.ts, 'jump');
    // only for a new jump request (p.jump.n), not when the object identity changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.jump?.n, px]);
  const inClip = !!p.clip;
  useEffect(() => {
    const before = pxBefore.current;
    if (inClip || before == null) return;
    pxBefore.current = null;
    zoomAnchor.current = { ts: lineTs(), y: null };
    setPx(before);
    // only when the clip ends
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inClip]);
  useEffect(() => {
    const on = () => {
      VT.current.touching = true;
    };
    const off = () => {
      VT.current.touching = false;
    };
    document.addEventListener('touchstart', on, { passive: true });
    document.addEventListener('touchend', off);
    document.addEventListener('touchcancel', off);
    return () => {
      document.removeEventListener('touchstart', on);
      document.removeEventListener('touchend', off);
      document.removeEventListener('touchcancel', off);
    };
  }, []);
  // auto-follow (live: now; playback: playhead) while the user is not interacting; re-render the centre time.
  // Registered ONCE; the tick reads the current render's values through a ref (re-registering the interval and the
  // listeners below on every render — every 100 ms — was pure churn, and wheel events could fall into the gap).
  const followTick = () => {
    const v = VT.current;
    if (!v.user && !p.hold) {
      const ts = p.live ? Date.now() : p.following() ? p.playhead() : null;
      if (ts != null) {
        // diagnostics: a follow step that moves the centre by > 3 s AND > 1.5 px is a visible jump — log why (user report "springt vor
        // und zurück"); the pixel floor keeps Safari's integer scrollTop at day zoom (1 px ≈ 12 s) out of the log
        const cur = centerTs();
        const d = ts - cur;
        if (Math.abs(d) > 3000 && Math.abs(d * px) > 1.5 && Date.now() - v.lastJumpLog > 1000) {
          v.lastJumpLog = Date.now();
          rlog('follow-jump', {
            dSec: Math.round(d / 100) / 10,
            live: p.live,
            sinceIdle: v.idleAt ? Date.now() - v.idleAt : -1,
            px: Math.round(px * 1e6) / 1e6,
          });
        }
        scrollCenter(ts);
      }
    }
    notifyCenter();
    tick((n) => n + 1);
  };
  const followRef = useRef(followTick);
  followRef.current = followTick;
  useEffect(() => {
    const t = setInterval(() => followRef.current(), 100);
    return () => clearInterval(t);
  }, []);
  const notifyCenter = () => {
    const v = VT.current;
    if (Date.now() - v.lastCenterCb < 400) return;
    v.lastCenterCb = Date.now();
    p.onCenter(clampRange(centerTs()));
  };
  const scrubSeek = (ts?: number) => {
    const v = VT.current;
    v.previewing = true;
    p.scrub.seek(clampRange(ts ?? centerTs()));
  };
  const userIdle = () => {
    VT.current.user = 0;
    VT.current.idleAt = Date.now();
    p.scrub.idle(clampRange(centerTs()));
  };
  const scrubHold = () => {
    const v = VT.current;
    v.previewing = true;
    p.scrub.hold(clampRange(centerTs()));
  };
  const markUser = () => {
    const v = VT.current;
    if (!v.user) {
      v.vel = 0;
      v.smooth = null;
      v.lastC = null;
      p.scrub.begin();
    }
    v.user = Date.now();
    v.previewing = false;
    v.moved = false;
  };
  const release = () => {
    const v = VT.current;
    if (!v.user || v.pinch) return;
    v.down = false;
    clearTimeout(v.holdT);
    if (v.moved) scrubSeek();
    clearTimeout(v.relT);
    v.relT = window.setTimeout(userIdle, 250);
  };
  const releaseRef = useRef(release);
  releaseRef.current = release;
  useEffect(() => {
    const h = () => releaseRef.current();
    for (const n of ['pointerup', 'pointercancel', 'touchend']) window.addEventListener(n, h);
    return () => {
      for (const n of ['pointerup', 'pointercancel', 'touchend']) window.removeEventListener(n, h);
    };
  }, []);
  const onScroll = () => {
    const v = VT.current;
    const el = scroll.current!;
    if (v.pinch) return; // two fingers zoom, they never scrub
    if (!v.user) {
      // our own follow/compensation scroll lands exactly where we put it; anything else is the user
      // (a touch we did not see, scrollbar drag, momentum after a missed touchend) → treat it as a gesture instead of fighting it
      if (Math.abs(el.scrollTop - v.selfTop) <= 1.5 || Date.now() - v.selfAt < 80) return;
      if (Date.now() - v.lastForeignLog > 2000) {
        v.lastForeignLog = Date.now();
        rlog('foreign-scroll', {
          d: Math.round(el.scrollTop - v.selfTop),
          touching: v.touching,
          live: p.live,
          vis: document.visibilityState,
        });
      }
      markUser();
      v.down = v.touching;
    } else if (Date.now() - v.selfAt < 80 && Math.abs(el.scrollTop - v.selfTop) <= 1.5) {
      v.lastC = { ts: centerTs(), at: Date.now() };
      return;
    } // range-end compensation, not the user
    v.user = Date.now();
    v.moved = true;
    if (v.previewing) {
      v.previewing = false;
      p.scrub.begin();
    }
    const now = Date.now(),
      c = centerTs();
    if (v.lastC) {
      const dt = Math.max(16, now - v.lastC.at);
      v.vel = 0.7 * v.vel + 0.3 * (((c - v.lastC.ts) / dt) * 1000);
    }
    v.lastC = { ts: c, at: now };
    v.smooth = v.smooth == null ? c : v.smooth + 0.45 * (c - v.smooth);
    p.scrub.move(c, v.vel, v.smooth);
    p.onUserCenter?.(clampRange(c));
    notifyCenter();
    tick((n) => n + 1);
    clearTimeout(v.holdT);
    v.holdT = window.setTimeout(() => scrubHold(), 250);
    clearTimeout(v.relT);
    v.relT = window.setTimeout(() => {
      if (!v.down) userIdle();
    }, 700);
  };
  // wheel: plain = native scroll (scrub), ctrl = zoom around the pointer (non-passive listener → preventDefault works)
  const onWheel = (e: globalThis.WheelEvent) => {
    const el = scroll.current!;
    if (!e.ctrlKey) {
      markUser();
      return;
    }
    e.preventDefault();
    const r = el.getBoundingClientRect();
    const y = e.clientY - r.top;
    applyZoom(px * Math.exp(-e.deltaY * 0.002), tsForY(el.scrollTop + y), y);
  };
  const wheelRef = useRef(onWheel);
  wheelRef.current = onWheel;
  useEffect(() => {
    const el = scroll.current!;
    const h = (e: globalThis.WheelEvent) => wheelRef.current(e);
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  }, []);
  // the new scale and the scroll position that keeps the anchor in place reach the screen in the SAME commit (layout effect
  // on px below). The scroll position used to follow one requestAnimationFrame later: for a frame the content showed the new
  // scale at the old position, and the follow tick in between read a centre far off and logged a false follow-jump
  // (iPhone 30.09.2026: −3599.6 s right after a zoom step)
  const applyZoom = (npx: number, anchor: number, anchorY: number | null = null) => {
    const c = clamp(npx, minPx, maxPx);
    if (c === px) return;
    pxBefore.current = null;
    zoomAnchor.current = { ts: anchor, y: anchorY };
    setPx(c);
  };
  // anchor: live = now; following = the playhead; otherwise (parked on a scrub target, paused) the centre the view
  // shows — zooming around the playhead there lost the parked position
  const lineTs = () =>
    p.hold ? centerTs() : p.live ? Date.now() : p.following() ? (p.playhead() ?? centerTs()) : centerTs();
  const zoomTo = (npx: number) => applyZoom(npx, lineTs());

  // Two fingers zoom around the line (the page itself does not zoom here: `touch-action: pan-y`). The finger that already
  // scrolled lets go: its gesture ends like a release, and native scrolling stays off until every finger is up — the
  // browser would keep panning with the two fingers and pull the line's time away.
  const pinchStart = (dist: number) => {
    const v = VT.current;
    clearTimeout(v.holdT);
    clearTimeout(v.relT);
    if (v.user) {
      if (v.moved) scrubSeek();
      v.down = false;
      userIdle();
    }
    v.pinch = { dist: Math.max(1, dist), px };
    scroll.current!.style.overflowY = 'hidden';
  };
  const pinchMove = (dist: number) => {
    const g = VT.current.pinch;
    if (g) zoomTo((g.px * dist) / g.dist);
  };
  const pinch = useRef({ start: pinchStart, move: pinchMove });
  pinch.current = { start: pinchStart, move: pinchMove };
  useEffect(() => {
    const el = scroll.current!;
    const dist = (e: TouchEvent) => {
      const [a, b] = [e.touches[0]!, e.touches[1]!];
      return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    };
    const start = (e: TouchEvent) => {
      if (e.touches.length === 2 && !VT.current.pinch) pinch.current.start(dist(e));
    };
    const move = (e: TouchEvent) => {
      if (!VT.current.pinch) return;
      if (e.cancelable) e.preventDefault();
      if (e.touches.length === 2) pinch.current.move(dist(e));
    };
    const end = (e: TouchEvent) => {
      if (!VT.current.pinch || e.touches.length) return;
      VT.current.pinch = null;
      el.style.overflowY = '';
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, []);

  const runs = useMemo(() => sentinelClipRuns(p.clips), [p.clips]);
  const vis = useMemo(
    () =>
      p.events
        .filter((e) => !sentinelEventHidden(e, p.filterOff))
        .slice()
        .sort((a, b) => b.timestamp - a.timestamp),
    [p.events, p.filterOff],
  );
  // events closer than CAPSULE_PX become one marker with a count (they used to lie on top of each other)
  const groups = useMemo(() => groupEvents(vis, px, CAPSULE_PX), [vis, px]);
  const pictured = useMemo(() => picturedGroups(groups, px, vh), [groups, px, vh]);
  // tap on a group: zoom so the group fills half the screen and put its middle on the playhead line — the line is the
  // playback position, so the video goes there too (like scrolling there); a seek, not an opened event. Already at the
  // finest scale (events seconds apart): open the newest, like its thumbnail.
  const openGroup = (g: EventGroup) => {
    const npx = groupZoomPx(g, px, vh, maxPx);
    if (npx == null) {
      p.onEvent(g.newest);
      return;
    }
    const mid = (g.newest.timestamp + g.oldest.timestamp) / 2;
    // the middle may fall into a recording gap → land on the newest event instead (always recorded)
    const ts = clampRange(sentinelClipIndexFor(p.clips, mid) >= 0 ? mid : g.newest.timestamp);
    const v = VT.current;
    if (!v.user) markUser(); // keyboard activation: same gesture frame as a tap (begin … idle), so auto-follow waits
    applyZoom(npx, ts);
    if (p.onSeekTo) p.onSeekTo(ts);
    else scrubSeek(ts);
    clearTimeout(v.holdT);
    clearTimeout(v.relT);
    v.relT = window.setTimeout(userIdle, 250);
  };
  // visible window (plus one screen each side) — everything else is not rendered
  const top = scroll.current?.scrollTop || 0;
  const winStart = tsForY(top + 2 * vh),
    winEnd = tsForY(top - vh);
  const inWin = (a: number, b = a) => b >= winStart && a <= winEnd;
  const steps = [60000, 300000, 600000, 900000, 1800000, 3600000, 7200000, 10800000, 21600000];
  const step = steps.find((s) => s >= 70 / px) ?? steps[steps.length - 1]!;
  // the ruler runs to the very top of the content (through the future headroom above LIVE), not just to rangeEnd
  // px is 0 until the first layout pass → tsForY() would be Infinity and the loops unbounded
  const topTs = px > 0 ? tsForY(0) : p.rangeEnd;
  // labels, ruler ticks and midnight separators on LOCAL wall-clock positions (calendar days, not ±24 h: DST days are 23/25 h)
  const axisEnd = Math.min(topTs, winEnd),
    axisStart = Math.max(p.rangeStart, winStart);
  const axis = axisEnd >= axisStart ? wallMarks(axisStart, axisEnd, step, 2000) : [];
  const q = step / 4;
  const ticks = q * px >= 3 && axisEnd >= axisStart ? wallMarks(axisStart, axisEnd, q, 8000) : [];
  const stepSec = Math.round(step / 1000);
  const midnights: number[] = [];
  for (let t = addDays(axisStart, 0); t <= axisEnd && midnights.length < 400; t = addDays(t, 1))
    if (t > p.rangeStart) midnights.push(t);
  const now = Date.now();
  // the centre label shows what the view shows: the scroll centre while the user scrubs or the view is not following
  // (paused, scrub settling), else the playhead the view follows
  const viewCenter = clamp(centerTs(), p.rangeStart, p.rangeEnd - 1);
  const center = VT.current.user || p.hold || !p.following() ? viewCenter : p.live ? now : (p.playhead() ?? viewCenter);
  const centerDay = fmtDayPrefix(center, locale); // "yesterday" or a short date, nothing today
  const down = () => {
    if (VT.current.pinch) return;
    VT.current.down = true;
    markUser();
  };
  return (
    <div className="nvr-vtl vtl-wrap">
      <div className="vtl-scroll" ref={scroll} onScroll={onScroll} onPointerDown={down} onTouchStart={down}>
        <div className="vtl-content" style={{ height: span * px + PAD + PAD_BOT }}>
          {/* the band runs on where nothing is recorded, so a gap shows */}
          <div className="vtl-daybg" />
          {/* ruler (Scrypted's tile): a tick every quarter step — short / medium at the half / long at the label — exact per tick, only the visible window */}
          {ticks.map((t) => {
            const w = wallSec(t);
            return (
              <div
                key={'t' + t}
                className={'vtick' + (w % stepSec === 0 ? ' vtick--l' : w % (stepSec / 2) === 0 ? ' vtick--m' : '')}
                style={{ top: yFor(t) }}
              />
            );
          })}
          {axis.map((t) => {
            if (midnights.includes(t)) return null; // the day's name stands there
            // an edge of the clip would cross out the time beside it
            if (p.clip && [p.clip.from, p.clip.to].some((e) => Math.abs(e - t) * px < 11)) return null;
            const text = hhmm(t);
            return (
              <div
                key={t}
                className={'vaxis nvr-data' + (text.length > 5 ? ' vaxis--long' : '')}
                style={{ top: yFor(t) }}
              >
                {text}
              </div>
            );
          })}
          {runs.map(
            (r, i) =>
              inWin(r.s, r.e) && (
                <div key={i} className="vseg" style={{ top: yFor(r.e), height: Math.max(2, (r.e - r.s) * px) }} />
              ),
          )}
          {p.clip && inWin(Math.min(p.clip.from, p.clip.to), Math.max(p.clip.from, p.clip.to)) && (
            <div
              className={'vclip' + (p.clip.edge ? ` vclip--${p.clip.edge}` : '') + (p.clip.bad ? ' vclip--bad' : '')}
              style={{ top: yFor(p.clip.to), height: Math.max(2, (p.clip.to - p.clip.from) * px) }}
              aria-hidden="true"
            />
          )}
          {/* movement only where its length can be seen; far away it would be dots without a meaning */}
          {p.motion.map(
            (m, i) =>
              (m[1] - m[0]) * px >= MOTION_MIN &&
              inWin(m[0], m[1]) && (
                <div key={i} className="vmot" style={{ top: yFor(m[1]), height: (m[1] - m[0]) * px }} />
              ),
          )}
          {midnights.map((t) => (
            <div key={'d' + t} className="vday" style={{ top: yFor(t) }}>
              <span className="nvr-data">{dayLbl(t)}</span>
            </div>
          ))}
          {groupBars(groups, px, now, p.rangeEnd).map(({ group: g, from, to, top, height }) => {
            if (!inWin(from, to)) return null;
            const ev = g.newest;
            const y = yFor(ev.timestamp);
            const n = g.events.length;
            const k = n > 1 ? g.cls : classOf(ev);
            const bar = {
              top: PAD + top + height / 2,
              height,
              background: `var(--nvr-c-${k})`,
            };
            return (
              <div key={ev.id}>
                {n > 1 ? (
                  <button
                    type="button"
                    className="vev vev--group"
                    style={bar}
                    onClick={() => openGroup(g)}
                    aria-label={`${t('nvr.timeline.zoomIn')}: ${n} × ${classLabel(t, k)} ${hhmmss(g.oldest.timestamp)}–${hhmmss(ev.timestamp)}`}
                    title={`${n} × ${hhmmss(g.oldest.timestamp)}–${hhmmss(ev.timestamp)}`}
                  >
                    {groupCountLabel(n)}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="vev"
                    style={bar}
                    onClick={() => p.onEvent(ev)}
                    aria-label={`${classLabel(t, k)} ${hhmmss(ev.timestamp)}`}
                    title={hhmmss(eventPlayTs(ev))}
                  />
                )}
                {pictured.has(ev.id) && (
                  <>
                    <div className="vlink" style={{ top: y }}>
                      <EventBadges ev={ev} size={22} t={t} />
                      <i />
                    </div>
                    <button type="button" className="vthumb" style={{ top: y }} onClick={() => p.onEvent(ev)}>
                      <img src={client.eventThumbUrl(p.camId, ev.timestamp)} alt="" loading="lazy" />
                      <span className="tt nvr-data">{hhmmss(ev.timestamp)}</span>
                    </button>
                  </>
                )}
              </div>
            );
          })}
          {inWin(now) && (
            <button type="button" className="vlive-chip" style={{ top: yFor(now) }} onClick={p.onGoLive}>
              {t('nvr.live')}
            </button>
          )}
        </div>
      </div>
      <div className="vcenter">
        <span className="vcenter-t nvr-data" data-ts={Math.round(center)}>
          {centerDay ? `${centerDay} ` : ''}
          {hhmmss(center)}
        </span>
      </div>
      <div className="vtl-zoom">
        <button type="button" className="tool" onClick={() => zoomTo(px * 1.7)} aria-label={t('nvr.timeline.zoomIn')}>
          <Plus size={16} />
        </button>
        <button type="button" className="tool" onClick={() => zoomTo(px / 1.7)} aria-label={t('nvr.timeline.zoomOut')}>
          <Minus size={16} />
        </button>
      </div>
    </div>
  );
}
