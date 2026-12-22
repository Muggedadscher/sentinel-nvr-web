// @vitest-environment jsdom
/**
 * The signaling socket's first message (`options`) could get lost on its way into the plugin (Scrypted hands a message
 * only to a handler that is already set; the plugin set its handler after an `await`). The server then never started
 * the session, and the client waited for the 12-s connect timeout plus a second full setup (lab 17.12.2026: 3 of 24
 * events opened in the same page). The session now sends `options` again until the server answers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const logs: [string, any][] = [];
vi.mock('../../src/player/rlog', () => ({ rlog: (t: string, d: any) => logs.push([t, d]) }));
import { OPTIONS_RESEND_MS, OPTIONS_RESENDS, WebRtcSession } from '../../src/player/webrtc';

class FakeWs {
  static all: FakeWs[] = [];
  readyState = 0;
  sent: any[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) {
    FakeWs.all.push(this);
  }
  send(m: string) {
    this.sent.push(JSON.parse(m));
  }
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  serverSends(m: any) {
    this.onmessage?.({ data: JSON.stringify(m) });
  }
  get options() {
    return this.sent.filter((m) => m.type === 'options').length;
  }
}

function session(mode: 'recorded' | 'live' = 'recorded') {
  const fail = vi.fn();
  const s = new WebRtcSession(
    { signalingUrl: () => 'ws://x/' } as any,
    { camId: '33', mode, startMs: 1, compat: false },
    { onStream: () => undefined, onFail: fail },
  );
  s.start();
  return { s, ws: FakeWs.all[FakeWs.all.length - 1]!, fail };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeWs);
  vi.stubGlobal(
    'RTCPeerConnection',
    class {
      iceConnectionState = 'new';
      addTransceiver() {}
      getReceivers() {
        return [];
      }
      setRemoteDescription() {
        return Promise.resolve();
      }
      close() {}
    },
  );
  FakeWs.all = [];
  logs.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('signaling options', () => {
  it('a server that answers in time gets options once, no telemetry', () => {
    const { s, ws } = session();
    ws.open();
    expect(ws.options).toBe(1);
    vi.advanceTimersByTime(OPTIONS_RESEND_MS - 1);
    ws.serverSends({ type: 'sessionStarted', id: 'abc' });
    vi.advanceTimersByTime(9_000); // (below the 12-s connect timeout: this fake session never connects)
    expect(ws.options).toBe(1);
    expect(logs.filter(([t]) => t === 'options-resend')).toEqual([]);
    s.stop();
  });

  it('lost options: sent again until the server answers, then logged once', () => {
    const { s, ws } = session();
    ws.open();
    vi.advanceTimersByTime(OPTIONS_RESEND_MS);
    expect(ws.options).toBe(2);
    // the server now starts the session (an SDP request from the sink)
    ws.serverSends({ type: 'setRemoteDescription', reqId: 1, description: { type: 'offer', sdp: '' } });
    vi.advanceTimersByTime(OPTIONS_RESEND_MS * 4);
    expect(ws.options).toBe(2);
    expect(logs.filter(([t]) => t === 'options-resend')).toEqual([
      ['options-resend', { kind: 'recorded', n: 1, ms: OPTIONS_RESEND_MS }],
    ]);
    s.stop();
  });

  it('a keepalive is no answer; resends stop at the limit and the connect timeout still applies', () => {
    const { ws } = session('live');
    ws.open();
    ws.serverSends({ type: 'keepalive' });
    vi.advanceTimersByTime(OPTIONS_RESEND_MS * (OPTIONS_RESENDS + 2));
    expect(ws.options).toBe(1 + OPTIONS_RESENDS);
    vi.advanceTimersByTime(12_000 - OPTIONS_RESEND_MS * (OPTIONS_RESENDS + 2));
    const to = logs.find(([t]) => t === 'connect-timeout');
    expect(to?.[1]).toMatchObject({ kind: 'live', ws: 1, answered: false, resends: OPTIONS_RESENDS });
    // the retry is a fresh socket with its own options
    expect(FakeWs.all.length).toBe(2);
  });

  it('a stopped session sends nothing more', () => {
    const { s, ws } = session();
    ws.open();
    s.stop();
    vi.advanceTimersByTime(OPTIONS_RESEND_MS * 10);
    expect(ws.options).toBe(1);
  });
});
