/** DOM-free logic of the camera page (testable without a browser). */
import { sentinelAddDays as addDays, sentinelDayOf as dayOf, fmtDay, fmtTimeSec } from '../api';
import type { PlayerState } from '../player/controller';
import type { TFn } from './i18n';

/** Date-chip arrows: yesterday exists down to the retention floor, tomorrow never past today. */
export function dateChipNav(
  centerDay: number,
  oldestAllowed: number,
  today: number = dayOf(Date.now()),
): { prevDisabled: boolean; nextDisabled: boolean } {
  return { prevDisabled: addDays(centerDay, -1) < oldestAllowed, nextDisabled: centerDay >= today };
}

/** Info-bar status: label, plus " · [day ]hh:mm:ss" of the playhead while not live. Recorded playback on the
 *  MSE / native fallback (relay failed twice) says so — no time-lapse scrubbing there, full-res segments. */
export function stageStatus(
  ps: Pick<PlayerState, 'live' | 'label' | 'playhead'> & Partial<Pick<PlayerState, 'transport' | 'talk'>>,
  t: TFn,
  locale: string,
  loadError = false,
  now: number = Date.now(),
): string {
  // said in words, not only by the white button: the microphone is on
  if (ps.live && !loadError && ps.talk === 'on') return `${t('nvr.cameras.live')} · ${t('nvr.talk.on')}`;
  let label = loadError ? t('nvr.error.loadFailed') : ps.label ? t(`nvr.player.${ps.label}`) : '';
  if (!ps.live && !loadError && label && (ps.transport === 'mse' || ps.transport === 'native'))
    label += ` (${t('nvr.player.fallbackMode')})`;
  if (ps.live || ps.playhead == null) return label;
  const day = dayOf(ps.playhead) === dayOf(now) ? '' : fmtDay(ps.playhead, locale) + ' ';
  return `${label} · ${day}${fmtTimeSec(ps.playhead, locale)}`;
}

/** Keyboard shortcuts of the camera page apply? Not with modifiers (Ctrl+P prints), not in form fields or
 *  editable content, not for keys another handler already took, and SPACE never on a focused button/link
 *  (it activates the button — the global handler used to swallow it and toggle playback instead). */
export function shouldHandleKey(
  e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'defaultPrevented' | 'target'>,
): boolean {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return false;
  const el = e.target as HTMLElement | null;
  if (!el || typeof el !== 'object') return true;
  if (el.isContentEditable) return false;
  const tag = (el.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'select' || tag === 'textarea') return false;
  if (e.key === ' ' && (tag === 'button' || tag === 'a' || tag === 'summary' || el.getAttribute?.('role') === 'button'))
    return false;
  return true;
}

/** A gesture that never reported its end (missed pointerup) stops blocking the today refresh after this long without movement. */
export const GESTURE_STALE_MS = 10_000;

/**
 * Whether the 15-s today refresh (clips, events, motion) may run now: live AND during playback or pause (new events show
 * up, a running one grows, the recording band extends), but never while a timeline gesture runs or its landing settles
 * (the timeline is parked on the scrub target; a re-render with a new answer there is avoidable work in the most sensitive
 * moment), and not in a hidden tab (nothing to show; the next tick after the return catches up).
 */
export function todayRefreshAllowed(s: {
  hidden: boolean;
  /** last activity of the running timeline gesture (begin/move/hold/seek), 0 when none runs */
  gestureAt: number;
  /** the player still settles onto the target of the last gesture */
  settling: boolean;
  now: number;
}): boolean {
  if (s.hidden || s.settling) return false;
  return !(s.gestureAt > 0 && s.now - s.gestureAt < GESTURE_STALE_MS);
}

/** Number in the "Events (N)" tab: only the day the timeline is centred on (the date chip's day), not every loaded day —
 *  on today it matches the overview tile's "N today" (same local midnight). The list below still shows every loaded day. */
export function eventsOnDay(events: readonly { timestamp: number }[], day: number): number {
  let n = 0;
  for (const e of events) if (dayOf(e.timestamp) === day) n++;
  return n;
}

/** Where the next and the previous event count from: the place `at`, or the event chosen last while the video is still
 *  before it. Playback starts a little before an event happens (and there at the keyframe before), so the next one after
 *  `at` would be the same event again. */
export function eventPlace(at: number, chosen: { ts: number; start: number } | null): number {
  return chosen && at < chosen.ts && at >= chosen.start - 5000 ? chosen.ts : at;
}
