/**
 * Talking to the person at a camera's door (two-way audio; the plugin's docs/API.md §6, server feature `talk`, cameras
 * with `intercom: true`). The microphone goes into the running live stream (`replaceTrack` on its sendrecv audio
 * transceiver, no renegotiation), then the server is asked to open the camera's speaker over the signaling socket.
 *
 * The order matters: the microphone is asked for at the tap; first the picture runs (what is said earlier would be
 * lost), then the microphone goes into the stream, then the server opens the speaker, and the state is `on` only when
 * the server says so. The same rules as HAPulse's native app (`SentinelTalk`). `PlayerController` tells it about the
 * stream; the talk ends with everything that ends live and goes on in the next live stream after a break.
 */
import { rlog } from './rlog';

export type TalkState = 'off' | 'connecting' | 'on';
/** `insecure`: no microphone without https; `denied`: the browser or the user refused it; `microphone`: none there, or
 *  it does not start; `live`: no live stream that can carry a voice; `timeout`; else the server's error. */
export type TalkFailure = 'insecure' | 'denied' | 'microphone' | 'live' | 'timeout' | (string & {});

/** from the granted microphone, or from a stream that broke off, until the server has to have opened the speaker */
export const TALK_CONNECT_MS = 15_000;
/** how often the own voice's loudness is read */
const VOICE_MS = 100;

export interface TalkStream {
  /** put the microphone into the stream, or take it out (null); false = this stream carries no voice */
  setMicrophone(track: MediaStreamTrack | null): Promise<boolean>;
  sendTalk(on: boolean): void;
}
export interface Microphone {
  track: MediaStreamTrack;
  /** how loud it is right now, 0…1 */
  level(): number;
  close(): void;
}

export class TalkError extends Error {
  constructor(public why: TalkFailure) {
    super(why);
  }
}

/** The browser's microphone with echo cancellation: the door's sound comes out of the same device. */
export async function openMicrophone(): Promise<Microphone> {
  const md = navigator.mediaDevices as MediaDevices | undefined;
  if (!md?.getUserMedia) throw new TalkError('insecure');
  let stream: MediaStream;
  try {
    stream = await md.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (e) {
    const name = (e as DOMException | undefined)?.name;
    throw new TalkError(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'microphone');
  }
  const track = stream.getAudioTracks()[0];
  if (!track) throw new TalkError('microphone');
  // the loudness is only for the rings around the button: without it the talk works all the same
  let ac: AudioContext | undefined;
  let level = () => 0;
  try {
    ac = new AudioContext();
    void ac.resume?.().catch(() => undefined);
    const an = ac.createAnalyser();
    an.fftSize = 4096; // 85 ms at 48 kHz: no word falls between two readings
    ac.createMediaStreamSource(stream).connect(an);
    const buf = new Float32Array(an.fftSize);
    level = () => {
      an.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const x of buf) sum += x * x;
      return voiceLevel(Math.sqrt(sum / buf.length));
    };
  } catch {
    /* no rings */
  }
  return {
    track,
    level: () => level(),
    close: () => {
      for (const t of stream.getTracks()) t.stop();
      void ac?.close().catch(() => undefined);
    },
  };
}

/** loudness (RMS of the samples) → 0…1 as it is heard: −50 dB = 0, −10 dB = 1 */
export function voiceLevel(rms: number): number {
  if (!(rms > 0)) return 0;
  return Math.min(1, Math.max(0, (20 * Math.log10(rms) + 50) / 40));
}

export interface TalkOptions {
  onState: (s: TalkState) => void;
  /** it could not begin, or broke off for good */
  onFail: (why: TalkFailure) => void;
  /** the microphone is granted: from here on a stream that can carry a voice is needed */
  onMicrophone?: () => void;
  open?: () => Promise<Microphone>;
}

export class SentinelTalk {
  state: TalkState = 'off';
  private o: TalkOptions;
  private stream: TalkStream | undefined;
  /** the running stream shows pictures */
  private ready = false;
  private mic: Microphone | undefined;
  /** this stream has the microphone */
  private inStream = false;
  /** the server was asked to open this stream's speaker, and how many of its answers are still to come */
  private asked = false;
  private pending = 0;
  /** counts the taps: a microphone that is granted after "off" is closed again */
  private run = 0;
  private timer = 0;
  private voiceT = 0;
  private listeners = new Set<(voice: number) => void>();

  constructor(o: TalkOptions) {
    this.o = o;
  }

  /** The own voice's loudness, 0…1, about ten times a second while the microphone is open. Returns the unsubscribe. */
  onVoice(cb: (voice: number) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  // ---- the user
  start(): void {
    if (this.state !== 'off') return;
    const run = ++this.run;
    this.set('connecting');
    (this.o.open ?? openMicrophone)().then(
      (mic) => {
        if (this.run !== run || this.state === 'off') {
          mic.close();
          return;
        }
        this.mic = mic;
        // taken away by the system (a phone call, unplugged, muted there): like in any call it stays off until the user
        // talks again
        mic.track.onended = mic.track.onmute = () => {
          if (this.mic !== mic) return;
          rlog('talk-lost', {});
          this.stop();
        };
        this.voiceT = window.setInterval(() => this.emitVoice(mic.level()), VOICE_MS);
        this.connect(); // the time the browser's question stood there does not count
        this.o.onMicrophone?.();
        this.tryNow();
      },
      (e) => {
        if (this.run === run) this.fail(e instanceof TalkError ? e.why : 'microphone');
      },
    );
  }
  stop(): void {
    if (this.state === 'off') return;
    this.quiet();
    this.set('off');
  }
  /** also when live itself has failed */
  fail(why: TalkFailure): void {
    if (this.state === 'off') return;
    rlog('talk-fail', { why });
    this.quiet();
    this.set('off');
    this.o.onFail(why);
  }

  // ---- the stream
  /** Another live stream begins, or none: the talk goes on in the next one. */
  setStream(s: TalkStream | undefined): void {
    this.stream = s;
    this.ready = false;
    this.inStream = false;
    this.asked = false;
    this.pending = 0;
    if (this.state === 'on') {
      this.set('connecting');
      this.connect();
    }
  }
  /** Its first picture is there. */
  pictures(): void {
    if (this.ready || !this.stream) return;
    this.ready = true;
    this.tryNow();
  }
  /** Every request gets one answer, in the order they were made; only the last one still counts. */
  answer(s: TalkStream, on: boolean, error?: string): void {
    if (s !== this.stream) return;
    this.pending = Math.max(0, this.pending - 1);
    if (this.pending || !this.asked) return;
    if (!on || error) {
      this.fail(error || 'refused');
      return;
    }
    if (this.state !== 'connecting') return;
    this.clearTimer();
    this.set('on');
    rlog('talk', { on: true });
  }

  // ---- steps
  private set(s: TalkState): void {
    if (this.state === s) return;
    this.state = s;
    this.o.onState(s);
  }
  private connect(): void {
    this.clearTimer();
    this.timer = window.setTimeout(() => this.fail('timeout'), TALK_CONNECT_MS);
  }
  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = 0;
  }
  private tryNow(): void {
    const { stream: s, mic } = this;
    if (this.state !== 'connecting' || !this.ready || this.inStream || !s || !mic) return;
    this.inStream = true;
    s.setMicrophone(mic.track)
      .catch(() => false)
      .then((ok) => {
        if (s !== this.stream || mic !== this.mic || this.state !== 'connecting' || this.asked) return;
        if (!ok) {
          this.fail('no-intercom');
          return;
        }
        this.asked = true;
        this.pending++;
        s.sendTalk(true);
      });
  }
  /** Microphone closed (the browser's sign goes out) and speaker closed. */
  private quiet(): void {
    this.run++;
    this.clearTimer();
    if (this.voiceT) clearInterval(this.voiceT);
    this.voiceT = 0;
    this.emitVoice(0);
    const mic = this.mic;
    this.mic = undefined;
    if (mic) {
      mic.track.onended = mic.track.onmute = null;
      mic.close();
    }
    if (this.inStream) this.stream?.setMicrophone(null).catch(() => false);
    this.inStream = false;
    if (this.asked) {
      this.pending++;
      this.stream?.sendTalk(false);
    }
    this.asked = false;
  }
  private emitVoice(v: number): void {
    for (const cb of this.listeners) cb(v);
  }
}
