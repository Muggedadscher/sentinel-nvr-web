// @vitest-environment jsdom
/** Talking (two-way audio): the order microphone → picture → stream → speaker, and everything that ends it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const logs: [string, any][] = [];
vi.mock('../../src/player/rlog', () => ({ rlog: (t: string, d: any) => logs.push([t, d]) }));
import { SentinelTalk, TALK_CONNECT_MS, TalkError, openMicrophone, voiceLevel } from '../../src/player/talk';

const flush = () => vi.advanceTimersByTimeAsync(0);
function lab(o: { mic?: 'ok' | Error; carries?: boolean } = {}) {
  const states: string[] = [];
  const fails: string[] = [];
  const mics: any[] = [];
  let grant: (() => void) | undefined;
  const talk = new SentinelTalk({
    onState: (s) => states.push(s),
    onFail: (w) => fails.push(w),
    open: () =>
      new Promise((res, rej) => {
        grant = () => {
          if (o.mic instanceof Error) return rej(o.mic);
          const m = { track: { onended: null, onmute: null } as any, level: () => 0.5, close: vi.fn() };
          mics.push(m);
          res(m);
        };
      }),
  });
  const stream = () => {
    const s = {
      mic: [] as any[],
      sent: [] as boolean[],
      setMicrophone: async (t: any) => (s.mic.push(t), o.carries !== false),
      sendTalk: (on: boolean) => void s.sent.push(on),
    };
    return s;
  };
  return { talk, states, fails, mics, stream, grant: async () => (grant!(), flush()) };
}
async function talking(h: ReturnType<typeof lab>) {
  const s = h.stream();
  h.talk.setStream(s);
  h.talk.pictures();
  h.talk.start();
  await h.grant();
  h.talk.answer(s, true);
  expect(h.talk.state).toBe('on');
  return s;
}

beforeEach(() => {
  vi.useFakeTimers();
  logs.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('SentinelTalk', () => {
  it('asks the server only when the picture runs and the microphone is in the stream; on only by its answer', async () => {
    const h = lab();
    const s = h.stream();
    h.talk.setStream(s);
    h.talk.start();
    await h.grant();
    expect([s.mic.length, s.sent]).toEqual([0, []]);
    h.talk.pictures();
    await flush();
    expect(s.mic).toEqual([h.mics[0].track]);
    expect(s.sent).toEqual([true]);
    expect(h.talk.state).toBe('connecting');
    h.talk.answer(s, true);
    expect(h.states).toEqual(['connecting', 'on']);
    await vi.advanceTimersByTimeAsync(TALK_CONNECT_MS * 2);
    expect(h.talk.state).toBe('on');
  });

  it('off: speaker closed, microphone out of the stream and released', async () => {
    const h = lab();
    const s = await talking(h);
    h.talk.stop();
    expect(s.sent).toEqual([true, false]);
    expect(s.mic[1]).toBeNull();
    expect(h.mics[0].close).toHaveBeenCalledTimes(1);
    expect(h.fails).toEqual([]);
  });

  it('the time the browser asks does not count; the server gets 15 s after it', async () => {
    const h = lab();
    const s = h.stream();
    h.talk.setStream(s);
    h.talk.pictures();
    h.talk.start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.talk.state).toBe('connecting');
    await h.grant();
    await vi.advanceTimersByTimeAsync(TALK_CONNECT_MS);
    expect(h.fails).toEqual(['timeout']);
    expect(s.sent).toEqual([true, false]);
    expect(logs).toContainEqual(['talk-fail', { why: 'timeout' }]);
  });

  it('switched off while the browser still asks: the granted microphone is released, nothing is sent', async () => {
    const h = lab();
    const s = h.stream();
    h.talk.setStream(s);
    h.talk.pictures();
    h.talk.start();
    h.talk.stop();
    await h.grant();
    expect(h.mics[0].close).toHaveBeenCalled();
    expect(s.sent).toEqual([]);
    expect(h.talk.state).toBe('off');
  });

  it('off and on again quickly: only the last answer counts', async () => {
    const h = lab();
    const s = h.stream();
    h.talk.setStream(s);
    h.talk.pictures();
    h.talk.start();
    await h.grant();
    h.talk.stop();
    h.talk.start();
    await h.grant();
    expect(s.sent).toEqual([true, false, true]);
    h.talk.answer(s, true);
    h.talk.answer(s, false);
    expect(h.talk.state).toBe('connecting');
    h.talk.answer(s, true);
    expect(h.talk.state).toBe('on');
  });

  it('a broken stream: goes on in the next one with the same microphone; old answers do not count', async () => {
    const h = lab();
    const s = await talking(h);
    h.talk.setStream(undefined);
    expect(h.talk.state).toBe('connecting');
    const s2 = h.stream();
    h.talk.setStream(s2);
    h.talk.answer(s, false, 'failed');
    h.talk.pictures();
    await flush();
    h.talk.answer(s2, true);
    expect(h.talk.state).toBe('on');
    expect(s2.mic).toEqual([h.mics[0].track]);
    expect(h.mics.length).toBe(1);
  });

  it('no next stream within 15 s ends it', async () => {
    const h = lab();
    await talking(h);
    h.talk.setStream(undefined);
    await vi.advanceTimersByTimeAsync(TALK_CONNECT_MS);
    expect([h.talk.state, h.fails]).toEqual(['off', ['timeout']]);
    expect(h.mics[0].close).toHaveBeenCalled();
  });

  it('refusals: the server, a stream without a voice, the browser', async () => {
    const h = lab();
    const s = h.stream();
    h.talk.setStream(s);
    h.talk.pictures();
    h.talk.start();
    await h.grant();
    h.talk.answer(s, false, 'forbidden');
    expect(h.fails).toEqual(['forbidden']);

    const n = lab({ carries: false });
    n.talk.setStream(n.stream());
    n.talk.pictures();
    n.talk.start();
    await n.grant();
    expect(n.fails).toEqual(['no-intercom']);

    const d = lab({ mic: new TalkError('denied') });
    d.talk.start();
    await d.grant();
    expect([d.talk.state, d.fails]).toEqual(['off', ['denied']]);
  });

  it('the server closes the speaker, the system takes the microphone', async () => {
    const h = lab();
    const s = await talking(h);
    h.talk.answer(s, false, 'failed');
    expect([h.talk.state, h.fails]).toEqual(['off', ['failed']]);
    const p = lab();
    await talking(p);
    p.mics[0].track.onmute();
    expect([p.talk.state, p.fails]).toEqual(['off', []]);
  });

  it('the voice reaches the rings and falls to 0 at the end', async () => {
    const h = lab();
    const v: number[] = [];
    const un = h.talk.onVoice((x) => v.push(x));
    await talking(h);
    await vi.advanceTimersByTimeAsync(250);
    h.talk.stop();
    expect(v.at(-1)).toBe(0);
    expect(v).toContain(0.5);
    un();
    expect([voiceLevel(0), voiceLevel(1), voiceLevel(0.0001)]).toEqual([0, 1, 0]);
    expect(voiceLevel(0.0316)).toBeCloseTo(0.5, 1);
  });
});

describe('openMicrophone', () => {
  const why = async (md: any) => {
    vi.stubGlobal('navigator', { mediaDevices: md });
    return openMicrophone().then(
      () => 'ok',
      (e) => e.why,
    );
  };
  it('says why not', async () => {
    const no = (name: string) => ({ getUserMedia: () => Promise.reject(Object.assign(new Error(), { name })) });
    expect(await why(undefined)).toBe('insecure');
    expect(await why(no('NotAllowedError'))).toBe('denied');
    expect(await why(no('NotFoundError'))).toBe('microphone');
  });
  it('asks for echo cancellation and works without AudioContext', async () => {
    const stop = vi.fn();
    const track = { stop };
    const getUserMedia = vi.fn(async (_c: any) => ({ getAudioTracks: () => [track], getTracks: () => [track] }));
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    const m = await openMicrophone();
    expect(getUserMedia.mock.calls[0]![0].audio.echoCancellation).toBe(true);
    expect(m.level()).toBe(0);
    m.close();
    expect(stop).toHaveBeenCalled();
  });
});
