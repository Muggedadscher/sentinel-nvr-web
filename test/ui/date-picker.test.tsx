// @vitest-environment jsdom
/** The date window's content: the day and time it hands to the page, nothing still to come, nothing before the oldest. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatePickerPanel } from '../../src/ui/components/DatePickerPanel';
import { SentinelUiProvider } from '../../src/ui/context';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const day = (d: number, h = 0, m = 0) => new Date(2026, 11, d, h, m).getTime();
let div: HTMLDivElement;
let root: Root;
const onGo = vi.fn();

async function open(dayStart: number, timeTs: number, oldestAllowed = day(12)) {
  await act(async () =>
    root.render(
      <SentinelUiProvider
        value={{ client: {} as any, t: (k: string) => k, locale: 'de', nav: { openCamera: vi.fn() } }}
      >
        <DatePickerPanel dayStart={dayStart} timeTs={timeTs} oldestAllowed={oldestAllowed} onGo={onGo} />
      </SentinelUiProvider>,
    ),
  );
}
const cell = (n: number) =>
  [...div.querySelectorAll<HTMLButtonElement>('.nvr-dt__d:not(.nvr-dt__d--dim)')].find(
    (b) => b.textContent === String(n),
  )!;
const click = (sel: string | HTMLElement) =>
  act(async () => (typeof sel === 'string' ? div.querySelector<HTMLElement>(sel)! : sel).click());
const input = () => div.querySelector<HTMLInputElement>('.nvr-dt__time')!;
const type = (value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), value);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });

beforeEach(() => {
  vi.useFakeTimers({ now: day(27, 9, 30), toFake: ['Date'] });
  div = document.createElement('div');
  document.body.append(div);
  root = createRoot(div);
  onGo.mockClear();
});
afterEach(async () => {
  await act(async () => root.unmount());
  div.remove();
  vi.useRealTimers();
});

describe('DatePickerPanel', () => {
  it('hands over the chosen day and time', async () => {
    await open(day(27), day(27, 9, 12));
    await click(cell(24));
    expect(cell(24).getAttribute('aria-pressed')).toBe('true');
    await type('22:36');
    await click('.nvr-dt__go');
    expect(onGo).toHaveBeenCalledWith(day(24), '22:36');
  });

  it('Live is today without a time', async () => {
    await open(day(24), day(24, 8, 0));
    await click('.nvr-dt__live');
    expect(onGo).toHaveBeenCalledWith(day(27), null);
  });

  it('a time still to come becomes now, also when the day changes to today', async () => {
    await open(day(24), day(24, 23, 0));
    await click(cell(27));
    expect(input().value).toBe('09:30');
    await type('11:00');
    await click('.nvr-dt__go');
    expect(onGo).toHaveBeenLastCalledWith(day(27), '09:30');
  });

  it('an emptied field keeps the time before', async () => {
    await open(day(24), day(24, 8, 5));
    await type('');
    await click('.nvr-dt__go');
    expect(onGo).toHaveBeenLastCalledWith(day(24), '08:05');
  });

  it('no days before the oldest one or after today, no months without a day to choose', async () => {
    await open(day(27), day(27, 9, 0));
    expect(cell(11).disabled).toBe(true);
    expect(cell(12).disabled).toBe(false);
    expect(cell(28).disabled).toBe(true);
    expect(cell(27).getAttribute('aria-current')).toBe('date');
    const [prev, next] = [...div.querySelectorAll<HTMLButtonElement>('.nvr-dt__nav')];
    expect([prev!.disabled, next!.disabled]).toEqual([true, true]);
  });
});
