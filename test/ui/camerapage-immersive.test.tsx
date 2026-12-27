/**
 * The camera page is always immersive (since 0.23.0): `data-nvr-appearance` on the page, `data-active` on the tabs (for
 * the segment's lens). The fixture holds the page's markup, so a change to it is seen (0.25.0: like the native app).
 * `header` as a function also gets `{ live }`; `CameraTitle` shows "LIVE" or the picture's time when the host
 * passes them, and the row is unchanged when it does not. Clip mode (0.19.0): only the immersive page puts the edges
 * in a segment (`data-edge`, and `data-was` for its lens). 0.19.1: on phones the picture card is sticky (ui.css), which
 * leaves the layout as it is only while the card is its column's only child (also in clip mode and with the PiP note).
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SentinelUiProvider } from '../../src/ui/context';
import { CameraPage, CameraTitle } from '../../src/ui/components/CameraPage';
import { fmtTimeSec } from '../../src/api';
import type { PlayerState } from '../../src/player';

let emit: ((s: PlayerState) => void) | null = null;
const skips: number[] = [];
let talks: boolean[] = [];
let talkFail: ((why: string) => void) | null = null;
let voice: ((v: number) => void) | null = null;
vi.mock('../../src/player', () => ({
  PlayerController: class {
    camId = '';
    constructor(_c: unknown, opts: { onState: (s: PlayerState) => void; onTalkFail: (why: string) => void }) {
      emit = opts.onState;
      talkFail = opts.onTalkFail;
    }
    attach() {
      /* no dom */
    }
    destroy() {
      /* */
    }
    setCamera(id: string) {
      this.camId = id;
    }
    setClips() {
      /* */
    }
    setTalk(on: boolean) {
      talks.push(on);
    }
    onVoice(cb: (v: number) => void) {
      voice = cb;
      return () => (voice = null);
    }
    skip(ms: number) {
      skips.push(ms);
    }
    playAt() {
      /* */
    }
    goLive() {
      /* */
    }
    posterEvent() {
      /* */
    }
    posterFromSnapshot() {
      /* */
    }
    openMark() {
      /* */
    }
    currentTs() {
      return null;
    }
    scrubSettling() {
      return false;
    }
    pip() {
      return Promise.resolve('unsupported');
    }
  },
  rlog: () => {},
}));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as any).ResizeObserver = class {
  observe() {
    /* */
  }
  disconnect() {
    /* */
  }
};

const client = {
  corsMedia: true,
  url: (p: string) => p,
  getJson: () => Promise.resolve({ clips: [], events: [], motion: [] }),
  eventThumbUrl: () => '',
  snapshotUrl: () => '',
  segmentThumbUrl: () => '',
} as any;
const ui = { client, t: (k: string) => k, locale: 'de-DE', nav: { openCamera: () => {} } };
const state = (s: Partial<PlayerState>): PlayerState => ({
  live: true,
  label: 'live',
  playhead: null,
  rate: 1,
  sound: false,
  paused: false,
  transport: 'webrtc',
  muted: true,
  talk: 'off',
  ...s,
});

async function render(node: React.ReactNode) {
  const div = document.createElement('div');
  document.body.appendChild(div);
  const root = createRoot(div);
  await act(async () => {
    root.render(<SentinelUiProvider value={ui}>{node}</SentinelUiProvider>);
  });
  return { div, root };
}
/** the markup without what is not this component's: the timeline's content (its own component, time-dependent) and
 *  the icons' drawing (lucide's paths change with its version) */
function markup(div: HTMLElement): string {
  const c = div.cloneNode(true) as HTMLElement;
  for (const el of c.querySelectorAll('.nvr-vtl')) el.replaceChildren();
  return c.innerHTML.replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/g, '<svg></svg>');
}
// vitest runs from the package root
const FIXTURE = () => readFileSync(resolve('test/ui/fixtures/camerapage-0.25.0.html'), 'utf8');
const page = (props: Record<string, unknown> = {}) => (
  <CameraPage
    camId="33"
    name="Cam"
    storagePrefix="t-"
    brand="test"
    renderDatePicker={() => null}
    header={
      <CameraTitle name="Cam" onBack={() => {}}>
        <a href="#x">x</a>
      </CameraTitle>
    }
    {...props}
  />
);

beforeEach(() => {
  // the date chip names the day: a fixed clock (local noon, so the same day in every time zone of test:tz)
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 10, 12, 0, 0));
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
  emit = null;
  talks = [];
});

describe('CameraPage appearance', () => {
  it('always immersive (0.23.0): without the prop and with the old default too', async () => {
    for (const props of [{}, { appearance: 'default' }]) {
      const { div, root } = await render(page(props));
      expect(div.querySelector('.nvr-cam')!.getAttribute('data-nvr-appearance')).toBe('immersive');
      expect(div.querySelector('.nvr-tabs')!.getAttribute('data-active')).toBe('tl');
      root.unmount();
    }
  });

  it('immersive: the attributes on the page and the tabs, the same parts inside', async () => {
    const { div, root } = await render(page({ appearance: 'immersive' }));
    const cam = div.querySelector('.nvr-cam')!;
    expect(cam.getAttribute('data-nvr-appearance')).toBe('immersive');
    const html = markup(div);
    expect(html).toContain('<div class="nvr-tabs" role="tablist" data-active="tl">');
    expect(html.replace(' data-nvr-appearance="immersive"', '').replace(' data-active="tl"', '')).toBe(FIXTURE());
    root.unmount();
  });

  it('an upright tablet (0.25.0): timeline and events side by side, no tabs', async () => {
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: q === '(min-width: 700px) and (orientation: portrait)',
      media: q,
      addEventListener() {},
      removeEventListener() {},
    })) as any;
    try {
      const { div, root } = await render(page());
      expect(div.querySelector('.nvr-tabs')).toBeNull();
      const panes = div.querySelectorAll('.nvr-pane');
      expect(panes).toHaveLength(2);
      expect(panes[0]!.querySelector('.nvr-vtl')).not.toBeNull();
      expect(panes[1]!.querySelector('h2')!.textContent).toBe('nvr.tab.events');
      root.unmount();
    } finally {
      window.matchMedia = mm;
    }
  });

  it('the arrow keys jump 15 s like the buttons, never past live; the Live button is only there in a recording', async () => {
    const { div, root } = await render(page());
    const key = (k: string, shiftKey = false) =>
      act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true, cancelable: true }));
      });
    skips.length = 0;
    await act(async () => emit!(state({ live: true })));
    expect(div.querySelector('.livejump')).toBeNull();
    await key('ArrowRight');
    expect(skips).toEqual([]);
    await key('ArrowLeft');
    await act(async () => emit!(state({ live: false, playhead: Date.now() - 60e3 })));
    expect(div.querySelector('.livejump')!.textContent).toBe('nvr.cameras.live');
    await key('ArrowRight');
    await key('ArrowLeft', true);
    expect(skips).toEqual([-15000, 15000, -60000]);
    root.unmount();
  });

  it('the picture card is the only child of its column, in clip mode and with the PiP note too (sticky without room to move, 0.19.1)', async () => {
    const getJson = client.getJson;
    client.getJson = () => Promise.resolve({ clips: [], events: [], motion: [], features: ['export'] });
    try {
      const { div, root } = await render(page({ appearance: 'immersive' }));
      const only = () => [...div.querySelector('.nvr-cam__left')!.children].map((c) => c.className);
      expect(only()).toEqual(['nvr-card nvr-stage-card']);
      await act(async () => (div.querySelector('[aria-label="nvr.clip.download"]') as HTMLButtonElement).click());
      expect(div.querySelector('.nvr-clipbar')).not.toBeNull();
      expect(only()).toEqual(['nvr-card nvr-stage-card']);
      // the browser refuses picture-in-picture: the note appears inside the card
      await act(async () => {
        (div.querySelector('[aria-label="nvr.player.pip"]') as HTMLButtonElement).click();
      });
      expect(div.querySelector('.nvr-stage-card > .nvr-pipnote')).not.toBeNull();
      expect(only()).toEqual(['nvr-card nvr-stage-card']);
      root.unmount();
    } finally {
      client.getJson = getJson;
    }
  });

  it('immersive: the tabs carry the chosen tab (data-active, for the sliding lens)', async () => {
    const { div, root } = await render(page({ appearance: 'immersive' }));
    const tabs = div.querySelector('.nvr-tabs')!;
    expect(tabs.getAttribute('data-active')).toBe('tl');
    await act(async () => (tabs.querySelectorAll('button')[1] as HTMLButtonElement).click());
    expect(tabs.getAttribute('data-active')).toBe('ev');
    root.unmount();
  });
});

describe('header info and the badge next to the name', () => {
  it('a header function gets the position and { live }', async () => {
    const seen: [number | undefined, boolean][] = [];
    const header = (at: number | undefined, info: { live: boolean }) => {
      seen.push([at, info.live]);
      return <span className="h">{info.live ? 'live' : String(at ?? 'none')}</span>;
    };
    const { div, root } = await render(page({ header }));
    const text = () => div.querySelector('.h')!.textContent;
    expect(text()).toBe('live');
    // a recording loads: not live, no position yet (the badge must not say LIVE then)
    await act(async () => emit!(state({ live: false, label: 'loading', playhead: null, transport: 'relay' })));
    expect(text()).toBe('none');
    const t0 = new Date(2026, 9, 10, 11, 32, 10).getTime();
    await act(async () => emit!(state({ live: false, label: 'playing', playhead: t0, transport: 'relay' })));
    expect(text()).toBe(String(t0));
    expect(seen.at(-1)).toEqual([t0, false]);
    root.unmount();
  });

  it('CameraTitle without live/at: the row as before (no wrapper, no badge)', async () => {
    const { div, root } = await render(<CameraTitle name="Cam" onBack={() => {}} />);
    expect(div.querySelector('.nvr-cam__name')).toBeNull();
    expect(div.querySelector('.nvr-cam__badge')).toBeNull();
    expect(div.querySelector('.nvr-cam__title > h1.nvr-cam__h1')!.textContent).toBe('Cam');
    root.unmount();
  });

  it('live: the LIVE badge next to the name', async () => {
    const { div, root } = await render(<CameraTitle name="Cam" onBack={() => {}} live at={undefined} />);
    expect(div.querySelector('.nvr-cam__name > h1.nvr-cam__h1')!.textContent).toBe('Cam');
    const b = div.querySelector('.nvr-cam__badge--live')!;
    expect(b.textContent).toBe('nvr.live');
    expect(div.querySelector('.nvr-cam__badge--time')).toBeNull();
    root.unmount();
  });

  it('a recording: the picture time, with the day in front on another day', async () => {
    const today = new Date(2026, 9, 10, 11, 32, 10).getTime();
    const { div, root } = await render(<CameraTitle name="Cam" onBack={() => {}} live={false} at={today} />);
    const time = () => div.querySelector('.nvr-cam__badge--time')!.textContent;
    expect(time()).toBe(fmtTimeSec(today, 'de-DE'));
    expect(div.querySelector('.nvr-cam__badge--live')).toBeNull();
    const yesterday = new Date(2026, 9, 9, 23, 59, 58).getTime();
    await act(async () =>
      root.render(
        <SentinelUiProvider value={ui}>
          <CameraTitle name="Cam" onBack={() => {}} live={false} at={yesterday} />
        </SentinelUiProvider>,
      ),
    );
    expect(time()).toBe(`gestern ${fmtTimeSec(yesterday, 'de-DE')}`);
    const older = new Date(2026, 9, 3, 8, 0, 0).getTime();
    await act(async () =>
      root.render(
        <SentinelUiProvider value={ui}>
          <CameraTitle name="Cam" onBack={() => {}} live={false} at={older} />
        </SentinelUiProvider>,
      ),
    );
    expect(time()).toBe(`3.10. ${fmtTimeSec(older, 'de-DE')}`);
    root.unmount();
  });

  it('neither live nor a position (a recording loads): no badge', async () => {
    const { div, root } = await render(<CameraTitle name="Cam" onBack={() => {}} live={false} at={undefined} />);
    expect(div.querySelector('.nvr-cam__badge')).toBeNull();
    expect(div.querySelector('.nvr-cam__name')).toBeNull();
    root.unmount();
  });
});

describe('talking to the person at the camera', () => {
  const show = async (s: Partial<PlayerState>) => act(async () => emit!(state(s)));

  it('the button is there only for a camera with a speaker', async () => {
    for (const intercom of [undefined, false, true]) {
      const { div, root } = await render(page({ intercom }));
      expect(!!div.querySelector('.nvr-mic')).toBe(!!intercom);
      act(() => root.unmount());
    }
  });

  it('off, connecting, on (rings, in words), pale in a recording', async () => {
    const { div, root } = await render(page({ intercom: true }));
    const mic = () => div.querySelector<HTMLButtonElement>('.nvr-mic')!;
    const text = () => div.querySelector('.nvr-stage-title')!.textContent;
    await show({});
    act(() => mic().click());
    expect(talks).toEqual([true]);
    await show({ talk: 'connecting' });
    expect([mic().dataset.state, mic().getAttribute('aria-pressed')]).toEqual(['connecting', 'false']);
    expect(div.querySelector('.nvr-stage--talk')).not.toBeNull();
    await show({ talk: 'on' });
    expect(text()).toBe('nvr.cameras.live · nvr.talk.on');
    act(() => voice!(0.4));
    expect(div.querySelector<HTMLElement>('.nvr-talkrings')!.style.getPropertyValue('--nvr-voice')).toBe('0.40');
    act(() => mic().click());
    expect(talks).toEqual([true, false]);
    await show({ live: false, label: 'playing', playhead: Date.now() - 60_000, transport: 'relay' });
    expect(mic().disabled).toBe(true);
    act(() => root.unmount());
  });

  it('says why it did not begin; the next tap takes the note away', async () => {
    const { div, root } = await render(page({ intercom: true }));
    const note = () => div.querySelector('.nvr-pipnote')?.textContent;
    for (const [why, says] of [
      ['denied', 'nvr.talk.micOff. nvr.talk.micOffWeb'],
      ['insecure', 'nvr.talk.needsHttps'],
      ['timeout', 'nvr.talk.failed'],
    ]) {
      act(() => talkFail!(why!));
      expect(note()).toBe(says);
    }
    act(() => div.querySelector<HTMLButtonElement>('.nvr-mic')!.click());
    expect(note()).toBeUndefined();
    act(() => root.unmount());
  });
});
