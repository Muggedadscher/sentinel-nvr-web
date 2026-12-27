// @vitest-environment jsdom
/** `PlayerController.setTalk`: which streams carry the talk, and what ends it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sessions: any[] = [];
vi.mock('../../src/player/webrtc', () => ({
  mobileClient: () => false,
  WebRtcSession: class {
    active = false;
    pc: any = {};
    sent: boolean[] = [];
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
    setMicrophone = async () => true;
    sendTalk(on: boolean) {
      this.sent.push(on);
    }
  },
}));
import { PlayerController } from '../../src/player/controller';

const NOW = 1_790_000_000_000;
let closed = 0;
function setup() {
  vi.stubGlobal('RTCPeerConnection', class {});
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, status: 204, json: async () => ({}) })),
  );
  const track = { stop: () => closed++ };
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: async () => ({ getAudioTracks: () => [track], getTracks: () => [track] }) },
  });
  const states: any[] = [];
  const fails: string[] = [];
  const ctl = new PlayerController(
    { url: (p: string) => p, corsMedia: true, control: async () => true, postText: () => undefined } as any,
    { onState: (s: any) => states.push(s), onTalkFail: (w: string) => fails.push(w) } as any,
  );
  const v = document.createElement('video') as any;
  let cbs: any[] = [];
  v.requestVideoFrameCallback = (f: any) => cbs.push(f);
  v.play = () => Promise.resolve();
  v.pause = () => undefined;
  ctl.attach({
    video: v,
    freeze: document.createElement('canvas'),
    img: document.createElement('img'),
    stage: document.createElement('div'),
  });
  ctl.setCamera('40', 'Tür');
  const frame = () => {
    const c = cbs;
    cbs = [];
    c.forEach((f) => f(0, { width: 640 }));
  };
  const talk = () => states.at(-1)?.talk;
  return { ctl, c: ctl as any, states, fails, frame, talk };
}
const last = () => sessions[sessions.length - 1];
const flush = () => vi.advanceTimersByTimeAsync(1);
async function picture(h: ReturnType<typeof setup>) {
  last().cb.onStream({ getAudioTracks: () => [] } as any);
  await flush();
  h.frame();
  await flush();
}
async function talking() {
  const h = setup();
  h.ctl.goLive();
  await picture(h);
  h.ctl.setTalk(true);
  await flush();
  last().cb.onTalk(true);
  expect(h.talk()).toBe('on');
  return h;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  sessions.length = 0;
  closed = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('PlayerController.setTalk', () => {
  it('a tap during live: sound on, microphone, speaker; a second tap ends it', async () => {
    const h = await talking();
    expect(h.states.at(-1)).toMatchObject({ sound: true, live: true });
    expect(last().sent).toEqual([true]);
    h.ctl.setTalk(false);
    expect([h.talk(), last().sent, closed]).toEqual(['off', [true, false], 1]);
    h.ctl.destroy();
  });

  it('tapped before the first picture (the ring window): waits for it', async () => {
    const h = setup();
    h.ctl.goLive();
    h.ctl.setTalk(true);
    await flush();
    expect([h.talk(), last().sent]).toEqual(['connecting', []]);
    await picture(h);
    expect(last().sent).toEqual([true]);
    h.ctl.destroy();
  });

  it('not in a recording; a jump into one, another camera, a hidden tab and leaving end it', async () => {
    const ends: ((h: Awaited<ReturnType<typeof talking>>) => void)[] = [
      (h) => {
        h.ctl.setClips([{ id: 'a', startTime: NOW - 60_000, duration: 60_000 }] as any, null, NOW - 1e6, NOW);
        h.ctl.playAt(NOW - 30_000);
        h.ctl.setTalk(true);
      },
      (h) => h.ctl.setCamera('41', 'x'),
      (h) => {
        const st = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        document.dispatchEvent(new Event('visibilitychange'));
        st.mockRestore();
        expect(h.c.w).toBeUndefined();
      },
      (h) => h.ctl.destroy(),
    ];
    for (const end of ends) {
      closed = 0;
      const h = await talking();
      const s = last();
      end(h);
      await flush();
      expect([h.c.talk.state, s.sent, closed]).toEqual(['off', [true, false], 1]);
      h.ctl.destroy();
    }
  });

  it('WebRTC brings no picture while talking: once more with the smaller one, then it says so', async () => {
    const h = setup();
    h.ctl.goLive();
    h.ctl.setTalk(true);
    await flush();
    expect(last().o.compat).toBeUndefined();
    last().cb.onFail('no-decode');
    expect(sessions.length).toBe(2);
    expect(last().o).toMatchObject({ mode: 'live', compat: true });
    last().cb.onFail('no-decode');
    expect([h.fails, h.talk()]).toEqual([['live'], 'off']);
    h.ctl.goLive();
    expect(last().o.compat).toBeUndefined();
    h.ctl.destroy();
  });

  it('live already runs without WebRTC: only a granted microphone asks for the smaller picture', async () => {
    const h = setup();
    h.ctl.goLive();
    last().cb.onFail('no-decode');
    expect(h.c.w).toBeUndefined();
    h.ctl.setTalk(true);
    expect(sessions.length).toBe(1);
    await flush();
    expect(sessions.length).toBe(2);
    expect(last().o.compat).toBe(true);
    await picture(h);
    last().cb.onTalk(true);
    expect(h.talk()).toBe('on');
    h.ctl.destroy();
  });

  it('a stream that breaks off: the talk goes on in the next one', async () => {
    const h = await talking();
    h.c.liveStartWebrtc();
    expect(h.talk()).toBe('connecting');
    await picture(h);
    last().cb.onTalk(true);
    expect([h.talk(), closed]).toEqual(['on', 0]);
    h.ctl.destroy();
  });
});
