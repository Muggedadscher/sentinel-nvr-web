// @vitest-environment jsdom
/**
 * A jump inside the running recording runs there fast instead of cutting (Jannick, 27.12.2026, like the native app): the
 * server steers onto the place as for a timeline gesture. Over an hour away, or while nothing plays yet, it cuts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sessions: any[] = [];
vi.mock('../../src/player/webrtc', () => ({
  mobileClient: () => false,
  WebRtcSession: class {
    id: string | undefined;
    active = false;
    pc = undefined;
    constructor(
      public api: any,
      public o: any,
      public cb: any,
    ) {
      sessions.push(this);
    }
    start() {
      this.active = true;
    }
    stop() {
      this.active = false;
    }
  },
}));
import { PlayerController } from '../../src/player/controller';

const T = 1_790_000_000_000;
const NOW = T + 6 * 3_600_000;

/** a session that plays at T */
async function playing() {
  const urls: string[] = [];
  vi.stubGlobal('RTCPeerConnection', class {});
  const images: string[] = [];
  vi.stubGlobal(
    'Image',
    class {
      set src(u: string) {
        images.push(u);
      }
    },
  );
  const srv = { pos: T, r: 1, v: 1, ok: true };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (u: string) => {
      if (u.includes('api/relay-seek')) {
        urls.push(u);
        return { ok: true, status: 200, json: async () => ({ w: 1264 }) };
      }
      return { ok: true, status: 200, json: async () => ({ t: srv.pos, r: srv.r, v: srv.v }) };
    }),
  );
  let state: any;
  const ctl = new PlayerController(
    {
      url: (p: string) => p,
      corsMedia: true,
      control: async (u: string) => {
        urls.push(u);
        return srv.ok;
      },
      postText: () => undefined,
    } as any,
    { onState: (s: any) => (state = s) } as any,
  );
  const c = ctl as any;
  const v = document.createElement('video') as any;
  let frameCbs: any[] = [];
  v.requestVideoFrameCallback = (f: any) => frameCbs.push(f);
  v.play = () => Promise.resolve();
  v.pause = () => undefined;
  Object.defineProperty(v, 'videoWidth', { get: () => 1280 });
  const sound = { enabled: true };
  Object.defineProperty(v, 'srcObject', { writable: true, value: null });
  Object.assign(c, { v, fz: document.createElement('canvas'), img: document.createElement('img') });
  c.fz.classList.add('hidden');
  c.stage = document.createElement('div');
  c.camId = '33';
  c.clips = [{ id: 'a', startTime: T - 3_600_000, duration: 9 * 3_600_000 }];
  c.rangeStart = T - 3_600_000;
  c.rangeEnd = NOW + 60_000;
  const frame = () => {
    const cbs = frameCbs;
    frameCbs = [];
    cbs.forEach((f) => f(0, { width: 1280 }));
  };
  ctl.playAt(T, {});
  const s = sessions[sessions.length - 1];
  s.id = 'sid';
  s.cb.onSessionId('sid');
  s.cb.onStream({ getAudioTracks: () => [sound] });
  await vi.advanceTimersByTimeAsync(700);
  frame();
  /** time passes with pictures on screen */
  const run = async (ms: number) => {
    for (let t = 0; t < ms; t += 100) {
      await vi.advanceTimersByTimeAsync(100);
      if (srv.r === 1) srv.pos += 100;
      frame();
    }
  };
  await run(700);
  urls.length = 0;
  const still = () => !c.fz.classList.contains('hidden');
  /** the commands of the way, short */
  const sent = () =>
    urls.map((u) => {
      const q = new URLSearchParams(u.split('?')[1]);
      const at = q.get('ts') ?? q.get('start');
      return u.split('?')[0]!.replace('api/relay-', '') + ' ' + (at ? Math.round((+at - T) / 1000) : q.get('on'));
    });
  const arrive = (sec: number) => Object.assign(srv, { pos: T + sec * 1000, r: 1 });
  return {
    ctl,
    c,
    srv,
    sound,
    run,
    still,
    sent,
    arrive,
    images,
    label: () => state.label,
    clear: () => (urls.length = 0),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  sessions.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a jump runs to its place', () => {
  it('far: scrub profile, one target, silent, no still; back to normal once it plays there', async () => {
    const h = await playing();
    h.ctl.posterEvent(T + 600_000, T + 600_000);
    h.ctl.playAt(T + 600_000, {});
    expect(h.images).toEqual([]); // the way is the picture
    expect(h.still()).toBe(false);
    expect(h.sound.enabled).toBe(false);
    expect(h.label()).toBe('scrub');
    expect(h.ctl.scrubSettling()).toBe(true); // the timeline waits, as after a gesture
    expect(h.sent()).toEqual(['scrub 1', 'target 600']);
    Object.assign(h.srv, { pos: T + 300_000, r: 250, v: 250 });
    await h.run(1800);
    expect(h.sent()).toEqual(['scrub 1', 'target 600']); // not there yet
    h.arrive(600);
    h.srv.v = 1;
    await h.run(2500);
    expect(h.sent()).toEqual(['scrub 1', 'target 600', 'scrub 0']);
    expect(h.sound.enabled).toBe(true);
    expect(h.label()).toBe('playing');
    expect(h.ctl.scrubSettling()).toBe(false);
    expect(Math.abs(h.ctl.currentTs()! - (T + 602_500))).toBeLessThan(1500);
  });

  it('near: steered in the normal profile; the steering is ended all the same', async () => {
    const h = await playing();
    h.ctl.playAt(T + 30_000, {});
    h.arrive(30);
    await h.run(3000);
    expect(h.sent()).toEqual(['target 30', 'scrub 0']);
  });

  it('±15 s again on the way goes on from the target', async () => {
    const h = await playing();
    const at = h.ctl.currentTs()!;
    h.ctl.skip(-15_000);
    h.ctl.skip(-15_000);
    h.ctl.skip(-15_000);
    await h.run(300);
    expect(h.ctl.aimTs()).toBe(at - 45_000);
    expect(h.sent().at(-1)).toBe('target ' + Math.round((at - 45_000 - T) / 1000));
    expect(h.sent().some((x) => x.startsWith('seek'))).toBe(false);
  });

  it('more than an hour away it cuts: marked seek with a still, and ends a run on its way', async () => {
    const h = await playing();
    h.ctl.playAt(T + 1_800_000, {});
    h.c.drawVideo = () => (h.c.stillUp(), true);
    h.ctl.playAt(T + 3 * 3_600_000, {});
    expect(h.sent()).toEqual(['scrub 1', 'target 1800', 'seek 10800']);
    expect(h.still()).toBe(true);
    expect(h.sound.enabled).toBe(true);
    expect(h.label()).toBe('loading');
    await h.run(300);
    // the cut is still under way: another jump is one too
    h.ctl.playAt(T + 3 * 3_600_000 + 60_000, {});
    await h.run(300);
    expect(h.sent().at(-1)).toBe('seek 10860');
  });

  it('while the session is still starting it cuts', async () => {
    const h = await playing();
    h.ctl.togglePlayPause();
    h.ctl.togglePlayPause();
    expect(sessions).toHaveLength(2);
    const s = sessions[1];
    s.id = 'two';
    s.cb.onSessionId('two');
    h.clear();
    h.ctl.playAt(T + 60_000, {});
    expect(h.sent()).toEqual(['seek 60']);
  });

  it('the tap that started it does not end it: begin before, hold and idle after', async () => {
    const h = await playing();
    h.ctl.scrubBegin();
    h.ctl.playAt(T + 600_000, {});
    h.ctl.scrubHold(T);
    h.ctl.scrubIdle(T);
    h.ctl.scrubBegin(); // another touch without a movement
    h.ctl.scrubIdle(T);
    await h.run(300);
    expect(h.sent()).toEqual(['scrub 1', 'target 600']);
    h.arrive(600);
    await h.run(3000);
    expect(h.sent()).toEqual(['scrub 1', 'target 600', 'scrub 0']);
  });

  it('a gesture that moves takes over', async () => {
    const h = await playing();
    h.ctl.playAt(T + 600_000, {});
    await h.run(300);
    h.ctl.scrubBegin();
    h.ctl.scrubMove(T + 120_000, 0, 0);
    expect(h.ctl.scrubSettling()).toBe(false);
    expect(h.sound.enabled).toBe(true);
    expect(h.ctl.aimTs()).toBe(T + 120_000);
    expect(h.sent()).toEqual(['scrub 1', 'target 600', 'target 120']);
  });

  it('pause and a failing server on the way keep the target', async () => {
    const h = await playing();
    h.ctl.playAt(T + 600_000, {});
    h.ctl.togglePlayPause();
    expect(h.ctl.currentTs()).toBe(T + 600_000);
    h.ctl.togglePlayPause();
    expect(sessions[1].o.startMs).toBe(T + 600_000);

    const g = await playing();
    g.srv.ok = false;
    g.ctl.playAt(T + 600_000, {});
    await vi.advanceTimersByTimeAsync(50);
    expect(sessions.at(-1).o.startMs).toBe(T + 600_000);
  });

  it('the same place asked for later is a new target', async () => {
    const h = await playing();
    h.ctl.playAt(T + 30_000, {});
    h.arrive(30);
    await h.run(12_000);
    h.clear();
    h.ctl.playAt(T + 30_000, {});
    expect(h.sent()).toEqual(['target 30']);
  });

  it('right after a cut the positions on the way count', async () => {
    const h = await playing();
    h.ctl.playAt(T + 3 * 3_600_000, {});
    h.srv.pos = T + 3 * 3_600_000;
    await h.run(300);
    h.c.swapVisible('marker');
    h.ctl.playAt(T + 3 * 3_600_000 - 600_000, {});
    Object.assign(h.srv, { pos: T + 3 * 3_600_000 - 300_000, r: -250, v: 0 });
    await h.run(700);
    expect(h.ctl.currentTs()).toBe(T + 3 * 3_600_000 - 300_000);
  });
});
