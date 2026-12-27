/**
 * Zoom buttons / ctrl+wheel. The scale (px) used to change in one frame and the scroll position only in the next
 * requestAnimationFrame: for one frame the timeline showed the new scale at the old scroll position (the content jumped),
 * and the follow tick in between read a centre far from the playhead and logged a false `follow-jump` (iPhone 30.09.2026:
 * −3599.6 s right after a zoom step ×1.7). And zooming while the timeline is parked on a scrub target (or paused) anchored
 * at the playhead and lost the parked position.
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SentinelUiProvider } from '../../src/ui/context';
import { VerticalTimeline, type TimelineProps } from '../../src/ui/components/VerticalTimeline';

const rlog = vi.hoisted(() => vi.fn());
vi.mock('../../src/player', () => ({ rlog }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const resized: (() => void)[] = [];
(globalThis as any).ResizeObserver = class {
  constructor(f: () => void) {
    resized.push(f);
  }
  observe() {
    /* */
  }
  disconnect() {
    /* */
  }
};
// jsdom has no layout: give elements a plain stored scrollTop
Object.defineProperty(HTMLElement.prototype, 'scrollTop', {
  configurable: true,
  get() {
    return (this as any).__st || 0;
  },
  set(v: number) {
    (this as any).__st = v;
  },
});

const client = { eventThumbUrl: () => '' } as any;
let root: Root;
let div: HTMLDivElement;
beforeEach(() => {
  vi.useFakeTimers();
  rlog.mockClear();
  div = document.createElement('div');
  document.body.appendChild(div);
  root = createRoot(div);
});
afterEach(() => {
  act(() => root.unmount());
  div.remove();
  vi.useRealTimers();
});

/** runs its effect after the timeline's effects of the same commit */
function After({ run }: { run: () => void }) {
  useEffect(run);
  return null;
}

function render(props: TimelineProps, after?: () => void) {
  act(() => {
    root.render(
      <SentinelUiProvider
        value={{
          client,
          t: (k: string) => k,
          locale: 'de-DE',
          nav: {
            openCamera: () => {
              /* */
            },
          },
        }}
      >
        <VerticalTimeline {...props} />
        {after && <After run={after} />}
      </SentinelUiProvider>,
    );
  });
}

// jsdom: clientHeight 0 → the timeline assumes a 600 px viewport; the start scale shows 2 h per viewport
const VH = 600;
const PX0 = VH / (2 * 3600e3);
const PAD = Math.ceil(VH * 0.35);
/** the time under the playhead line, from the scroll position and a given scale (what the next frame shows) */
const centreAt = (el: HTMLDivElement, rangeEnd: number, px: number) => rangeEnd - (el.scrollTop + VH * 0.35 - PAD) / px;

function setup(following: boolean, playhead: number) {
  const now = Date.now();
  const props: TimelineProps = {
    camId: '33',
    rangeStart: now - 2 * 86400e3,
    rangeEnd: now + 20 * 60e3,
    clips: [],
    events: [],
    motion: [],
    live: false,
    playhead: () => playhead,
    following: () => following,
    filterOff: {},
    onEvent: () => {
      /* */
    },
    onGoLive: () => {
      /* */
    },
    scrub: { begin: vi.fn(), move: vi.fn(), seek: vi.fn(), hold: vi.fn(), idle: vi.fn() },
    onCenter: () => {
      /* */
    },
    jump: null,
  };
  render(props);
  render(props); // second pass: the scale (px) is known now
  const el = div.querySelector('.vtl-scroll') as HTMLDivElement;
  const zoomIn = div.querySelector('[aria-label="nvr.timeline.zoomIn"]') as HTMLButtonElement;
  return { props, el, zoomIn, now };
}

describe('VerticalTimeline zoom', () => {
  it('scale and scroll position change in the same frame, around the playhead the view follows', () => {
    const playhead = Date.now() - 3600e3;
    const { props, el, zoomIn } = setup(true, playhead);
    act(() => {
      vi.advanceTimersByTime(200); // the follow tick puts the playhead under the line
    });
    expect(Math.abs(centreAt(el, props.rangeEnd, PX0) - playhead)).toBeLessThan(1000);
    rlog.mockClear(); // that first step from "now" to the playhead is a real jump
    act(() => {
      zoomIn.click();
    });
    // no animation frame has run: the committed frame must already show the new scale around the playhead
    expect(Math.abs(centreAt(el, props.rangeEnd, PX0 * 1.7) - playhead)).toBeLessThan(1000);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(Math.abs(centreAt(el, props.rangeEnd, PX0 * 1.7) - playhead)).toBeLessThan(1000);
    expect(rlog.mock.calls.filter((c) => c[0] === 'follow-jump')).toEqual([]);
  });

  it('zooming while the view is parked (not following) keeps the parked position, not the playhead', () => {
    const playhead = Date.now() - 3600e3;
    const { props, el, zoomIn } = setup(false, playhead);
    // the user scrolls ~2 h back and lets go; the view stays there (following() = false, e.g. settling or paused)
    act(() => {
      el.scrollTop = el.scrollTop + 600;
      el.dispatchEvent(new Event('scroll', { bubbles: true }));
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const parked = centreAt(el, props.rangeEnd, PX0);
    expect(Math.abs(parked - playhead)).toBeGreaterThan(30 * 60e3);
    act(() => {
      zoomIn.click();
    });
    expect(Math.abs(centreAt(el, props.rangeEnd, PX0 * 1.7) - parked)).toBeLessThan(1000);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(Math.abs(centreAt(el, props.rangeEnd, PX0 * 1.7) - parked)).toBeLessThan(1000);
  });

  it('a clip brings the timeline closer around its start, and back when it ends; a zoom by hand stays', () => {
    const { props, el, zoomIn, now } = setup(false, 0);
    const ts = now - 5 * 3600e3;
    // a minute takes a quarter of the height
    const near = VH / 4 / 60e3;
    const clip = { from: ts, to: ts, edge: 'to' as const };
    render({ ...props, hold: true, clip, jump: { ts, n: 1, span: 60e3 } });
    expect(Math.abs(centreAt(el, props.rangeEnd, near) - ts)).toBeLessThan(1000);
    render({ ...props, clip: null, jump: { ts, n: 1, span: 60e3 } });
    expect(Math.abs(centreAt(el, props.rangeEnd, PX0) - ts)).toBeLessThan(1000);
    // again, then zoomed by hand: the end of the clip leaves that scale
    render({ ...props, hold: true, clip, jump: { ts, n: 2, span: 60e3 } });
    act(() => {
      zoomIn.click();
    });
    render({ ...props, clip: null, jump: { ts, n: 2, span: 60e3 } });
    expect(Math.abs(centreAt(el, props.rangeEnd, near * 1.7) - ts)).toBeLessThan(1000);
  });

  it('a clip begins on the line although its bar makes the timeline lower in the same moment (lab 27.12.2026)', () => {
    const { props, el, now } = setup(false, 0);
    const ts = now - 5 * 3600e3;
    const low = 520;
    Object.defineProperty(el, 'clientHeight', { configurable: true, value: low });
    // the browser reports the new height after the jump was read and before it is drawn
    render({ ...props, hold: true, clip: { from: ts, to: ts, edge: 'to' }, jump: { ts, n: 1, span: 60e3 } }, () =>
      resized.forEach((f) => f()),
    );
    const pad = Math.ceil(low * 0.35);
    const edge = div.querySelector<HTMLElement>('.vclip')!;
    expect(Math.abs(parseFloat(edge.style.top) - el.scrollTop - pad)).toBeLessThan(1.5);
  });

  it('a jump is done once: a zoom after scrolling away does not go back to it', () => {
    const { props, el, zoomIn, now } = setup(false, 0);
    const jump = { ts: now - 5 * 3600e3, n: 1 };
    render({ ...props, jump });
    act(() => {
      el.scrollTop = el.scrollTop + 600;
      el.dispatchEvent(new Event('scroll', { bubbles: true }));
    });
    const parked = centreAt(el, props.rangeEnd, PX0);
    act(() => {
      zoomIn.click();
    });
    expect(Math.abs(centreAt(el, props.rangeEnd, PX0 * 1.7) - parked)).toBeLessThan(1000);
  });

  /** a touch event with fingers this far apart (jsdom has no TouchEvent constructor data) */
  const fingers = (el: HTMLElement, type: string, ...ys: number[]) => {
    const e = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'touches', { value: ys.map((y) => ({ clientX: 0, clientY: y })) });
    act(() => {
      el.dispatchEvent(e);
    });
    return e;
  };

  it('two fingers zoom around the line, without scrubbing; one finger scrolls again afterwards', () => {
    const playhead = Date.now() - 3600e3;
    const { props, el } = setup(true, playhead);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    fingers(el, 'touchstart', 100, 200);
    expect(el.style.overflowY).toBe('hidden');
    const e = fingers(el, 'touchmove', 50, 250); // twice as far apart
    expect(e.defaultPrevented).toBe(true); // the page does not zoom or scroll
    expect(Math.abs(centreAt(el, props.rangeEnd, PX0 * 2) - playhead)).toBeLessThan(1000);
    // the scroll events of the new scale are no gesture of the user
    act(() => {
      el.dispatchEvent(new Event('scroll', { bubbles: true }));
    });
    expect(props.scrub.move).not.toHaveBeenCalled();
    fingers(el, 'touchend', 50); // one finger still down
    expect(el.style.overflowY).toBe('hidden');
    fingers(el, 'touchend');
    expect(el.style.overflowY).toBe('');
    expect(props.scrub.seek).not.toHaveBeenCalled();
  });

  it('a second finger during a scroll ends that gesture like a release', () => {
    const playhead = Date.now() - 3600e3;
    const { props, el } = setup(false, playhead);
    fingers(el, 'touchstart', 100);
    act(() => {
      vi.advanceTimersByTime(100);
      el.scrollTop = el.scrollTop + 300;
      el.dispatchEvent(new Event('scroll', { bubbles: true }));
    });
    expect(props.scrub.move).toHaveBeenCalled();
    fingers(el, 'touchstart', 100, 200);
    expect(props.scrub.seek).toHaveBeenCalledTimes(1);
    expect(props.scrub.idle).toHaveBeenCalledTimes(1);
    fingers(el, 'touchend');
  });
});
