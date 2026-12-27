/**
 * Deep link (overview → event): the day loads must be visible to the code that awaited them, even though React
 * renders the state update later. Regression: the newest day (largest response, last to arrive) was missing from the
 * merged range → playAt() saw no clip → "no recording" although the event was fully covered.
 */
// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { SentinelUiProvider } from '../../src/ui/context';
import { CameraPage } from '../../src/ui/components/CameraPage';

const playAt = vi.fn();
const goLive = vi.fn();
const posterEvent = vi.fn();
const posterFromSnapshot = vi.fn();
const setClips = vi.fn();
vi.mock('../../src/player', () => ({
  PlayerController: class {
    camId = '';
    camName = '';
    attach() {
      /* no dom */
    }
    destroy() {
      /* */
    }
    setCamera(id: string) {
      this.camId = id;
    }
    setClips = setClips;
    playAt = playAt;
    goLive = goLive;
    posterEvent = posterEvent;
    posterFromSnapshot = posterFromSnapshot;
    openMark() {
      /* telemetry */
    }
    currentTs() {
      return null;
    }
    aimTs() {
      return playAt.mock.lastCall?.[0] ?? null;
    }
    clipIndexFor() {
      return 0;
    }
    scrubSettling() {
      return false;
    }
  },
  rlog: () => {
    /* */
  },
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

describe('CameraPage deep link', () => {
  it('plays at startAt once the (late) newest day has arrived — not "no recording"', async () => {
    const today = new Date().setHours(0, 0, 0, 0);
    const ev = today + 5 * 3600e3; // an event today at 05:00, covered by a 60-s clip
    const resolvers: Record<number, (v: unknown) => void> = {};
    const client = {
      corsMedia: true,
      url: (p: string) => p,
      getJson: (p: string) =>
        new Promise((res) => {
          const ds = Number(new URL('http://x/' + p).searchParams.get('start'));
          resolvers[ds] = res;
        }),
      eventThumbUrl: () => '',
      snapshotUrl: () => '',
      segmentThumbUrl: () => '',
    } as any;
    const div = document.createElement('div');
    document.body.appendChild(div);
    const root = createRoot(div);
    await act(async () => {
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
          <CameraPage
            camId="33"
            name="Cam"
            startAt={ev - 3000}
            posterTs={ev}
            storagePrefix="t-"
            brand="test"
            renderDatePicker={() => null}
          />
        </SentinelUiProvider>,
      );
    });
    // older days answer first (empty), TODAY last — its resolution and the awaiting .then run in the same microtask turn
    for (const ds of Object.keys(resolvers)
      .map(Number)
      .sort((a, b) => a - b)) {
      if (ds === today) continue;
      await act(async () => {
        resolvers[ds]!({ clips: [], events: [], motion: [], codecs: null });
      });
    }
    // deliberately OUTSIDE act(): in the browser React renders the setDays() update in a later task, while the awaiting .then
    // (setClips + playAt) runs as a microtask right after the resolution — act() would flush the render first and hide the race
    resolvers[today]!({
      clips: [{ id: 'c', startTime: ev - 30000, duration: 60000 }],
      events: [],
      motion: [],
      codecs: 'avc1.42e01f',
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(posterEvent).toHaveBeenCalledWith(ev, undefined); // no `frame` feature: the stored event frame
    expect(playAt).toHaveBeenCalledWith(ev - 3000, {});
    // the clips handed over right BEFORE playAt must include today's clip (a later setClips from the render effect doesn't help:
    // nothing restarts playback, the label would stay "no recording")
    const playOrder = playAt.mock.invocationCallOrder[0]!;
    const before = setClips.mock.calls.filter((_, i) => setClips.mock.invocationCallOrder[i]! < playOrder);
    expect(before.length).toBeGreaterThan(0);
    const handed = before[before.length - 1]![0] as { id: string }[];
    expect(handed.some((c) => c.id === 'c')).toBe(true);
    expect(goLive).not.toHaveBeenCalled();
    root.unmount();
  });

  it('opening a camera starts live at once — not after the day loads, and also when they fail', async () => {
    goLive.mockClear();
    posterFromSnapshot.mockClear();
    const rejects: ((e: unknown) => void)[] = [];
    const client = {
      corsMedia: true,
      url: (p: string) => p,
      getJson: () =>
        new Promise((_res, rej) => {
          rejects.push(rej);
        }),
      eventThumbUrl: () => '',
      snapshotUrl: () => '',
      segmentThumbUrl: () => '',
    } as any;
    const div = document.createElement('div');
    document.body.appendChild(div);
    const root = createRoot(div);
    await act(async () => {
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
          <CameraPage camId="33" name="Cam" storagePrefix="t-" brand="test" renderDatePicker={() => null} />
        </SentinelUiProvider>,
      );
    });
    // no clips answer yet: poster and live are already under way
    expect(rejects.length).toBeGreaterThan(0);
    expect(posterFromSnapshot).toHaveBeenCalledTimes(1);
    expect(goLive).toHaveBeenCalledTimes(1);
    await act(async () => {
      for (const r of rejects) r(new Error('offline'));
    });
    expect(goLive).toHaveBeenCalledTimes(1); // a failed day load neither blocks nor repeats it
    root.unmount();
  });

  it('n pressed twice quickly goes on to the event after next, also right after a deep link', async () => {
    playAt.mockClear();
    const ev = new Date().setHours(0, 0, 0, 0) + 1000;
    const events = [0, 60, 120].map((s, i) => ({
      id: String(i),
      timestamp: ev + s * 1000,
      startTs: ev + s * 1000,
      type: 'object',
      classes: ['person'],
    }));
    const client = {
      corsMedia: true,
      url: (p: string) => p,
      getJson: () =>
        Promise.resolve({ clips: [{ id: 'c', startTime: ev - 30000, duration: 3600e3 }], events, motion: [] }),
      eventThumbUrl: () => '',
      snapshotUrl: () => '',
      segmentThumbUrl: () => '',
    } as any;
    const div = document.createElement('div');
    document.body.appendChild(div);
    const root = createRoot(div);
    await act(async () => {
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
          <CameraPage
            camId="33"
            name="Cam"
            startAt={ev - 2000}
            posterTs={ev}
            storagePrefix="t-"
            brand="test"
            renderDatePicker={() => null}
          />
        </SentinelUiProvider>,
      );
    });
    const press = (key: string) =>
      act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      });
    await press('n');
    await press('n');
    await press('p');
    expect(playAt.mock.calls.map((c) => (c[0] - ev) / 1000)).toEqual([-2, 58, 118, 58]);
    root.unmount();
  });

  it('a time-only link (no event) asks for no event frame — opening and a second jump on the same camera', async () => {
    posterEvent.mockClear();
    playAt.mockClear();
    goLive.mockClear();
    const today = new Date().setHours(0, 0, 0, 0);
    const at = today + 5 * 3600e3 + 1234; // "Open in Sentinel" during playback: a playhead, no event there
    const client = {
      corsMedia: true,
      url: (p: string) => p,
      getJson: () =>
        Promise.resolve({ clips: [{ id: 'c', startTime: at - 30000, duration: 3600e3 }], events: [], motion: [] }),
      eventThumbUrl: () => '',
      snapshotUrl: () => '',
      segmentThumbUrl: () => '',
    } as any;
    const div = document.createElement('div');
    document.body.appendChild(div);
    const root = createRoot(div);
    const page = (startAt: number, posterTs?: number) => (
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
        <CameraPage
          camId="33"
          name="Cam"
          startAt={startAt}
          posterTs={posterTs}
          storagePrefix="t-"
          brand="test"
          renderDatePicker={() => null}
        />
      </SentinelUiProvider>
    );
    await act(async () => {
      root.render(page(at));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    // api/evframe?ts=<at> was a 404: only `ev` names a stored frame
    expect(posterEvent).not.toHaveBeenCalled();
    expect(playAt).toHaveBeenCalledWith(at, {});
    expect(goLive).not.toHaveBeenCalled();
    // back/forward to another time-only entry of the same camera: the player decides (run or still), no event frame
    await act(async () => {
      root.render(page(at + 60000));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(playAt).toHaveBeenLastCalledWith(at + 60000, {});
    expect(posterEvent).not.toHaveBeenCalled();
    // an event link on the same camera still brings its frame
    await act(async () => {
      root.render(page(at + 120000 - 3000, at + 120000));
    });
    expect(posterEvent).toHaveBeenCalledWith(at + 120000, undefined);
    root.unmount();
  });

  it('a server with api/frame (feature "frame"): the poster is the playback start, on opening and on a second jump', async () => {
    posterEvent.mockClear();
    playAt.mockClear();
    const today = new Date().setHours(0, 0, 0, 0);
    const ev = today + 5 * 3600e3;
    const client = {
      corsMedia: true,
      url: (p: string) => p,
      getJson: () =>
        Promise.resolve({
          clips: [{ id: 'c', startTime: ev - 30000, duration: 3600e3 }],
          events: [],
          motion: [],
          features: ['export', 'frame'],
        }),
      eventThumbUrl: () => '',
      snapshotUrl: () => '',
      segmentThumbUrl: () => '',
    } as any;
    const div = document.createElement('div');
    document.body.appendChild(div);
    const root = createRoot(div);
    const page = (startAt: number, posterTs?: number) => (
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
        <CameraPage
          camId="33"
          name="Cam"
          startAt={startAt}
          posterTs={posterTs}
          storagePrefix="t-"
          brand="test"
          renderDatePicker={() => null}
        />
      </SentinelUiProvider>
    );
    await act(async () => {
      root.render(page(ev - 3000, ev));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(posterEvent).toHaveBeenCalledWith(ev, ev - 3000);
    expect(playAt).toHaveBeenCalledWith(ev - 3000, {});
    await act(async () => {
      root.render(page(ev + 60000 - 3000, ev + 60000));
    });
    expect(posterEvent).toHaveBeenLastCalledWith(ev + 60000, ev + 60000 - 3000);
    root.unmount();
  });
});
