/**
 * Talking to the person at a camera (two-way audio): the round button on the picture and the rings around it that follow
 * the own voice. `PlayerController.setTalk` does the work; a host with its own button (HAPulse's ring window) takes
 * `TalkRings` and `talkNote`.
 */
import { useEffect, useRef } from 'react';
import { Mic } from 'lucide-react';
import type { TalkFailure, TalkState } from '../../player';
import type { TFn } from '../i18n';

/** What to say when talking did not begin. */
export function talkNote(why: TalkFailure, t: TFn): string {
  if (why === 'denied') return `${t('nvr.talk.micOff')}. ${t('nvr.talk.micOffWeb')}`;
  return t(why === 'insecure' ? 'nvr.talk.needsHttps' : 'nvr.talk.failed');
}

/** Two rings that go out with the own voice (one that stands still with reduced motion). The parent is positioned and
 *  round; the voice arrives about ten times a second and is written into the style, not into React's state. */
export function TalkRings({ onVoice }: { onVoice: (cb: (voice: number) => void) => (() => void) | undefined }) {
  const el = useRef<HTMLSpanElement>(null);
  const sub = useRef(onVoice);
  sub.current = onVoice;
  useEffect(() => sub.current((v) => el.current?.style.setProperty('--nvr-voice', v.toFixed(2))), []);
  return (
    <span className="nvr-talkrings" aria-hidden="true" ref={el}>
      <i />
      <i />
    </span>
  );
}

export function TalkButton({
  state,
  disabled,
  onToggle,
  onVoice,
  t,
}: {
  state: TalkState;
  disabled?: boolean | undefined;
  onToggle: (on: boolean) => void;
  onVoice: (cb: (voice: number) => void) => (() => void) | undefined;
  t: TFn;
}) {
  return (
    <button
      type="button"
      className="nvr-mic"
      data-state={state}
      aria-label={state === 'connecting' ? `${t('nvr.talk.speak')}, ${t('nvr.talk.connecting')}` : t('nvr.talk.speak')}
      aria-pressed={state === 'on'}
      disabled={disabled}
      onClick={() => onToggle(state === 'off')}
    >
      {state === 'connecting' ? <span className="nvr-mic__wait" aria-hidden="true" /> : <Mic size={18} />}
      {state === 'on' && <TalkRings onVoice={onVoice} />}
    </button>
  );
}
