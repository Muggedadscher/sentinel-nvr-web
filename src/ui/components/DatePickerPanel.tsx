/**
 * Date + time picker CONTENT as in the app: a Monday-first month (no future days, days before the retention floor
 * disabled), below it the time in large digits and "Live". The host wraps it in its own window, whose check mark calls
 * `submit`.
 */
import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { fmtMonthYear, hhmmInput, weekdayShorts } from '../../api';
import { useSentinelUi } from '../context';

export interface DatePickerPanelProps {
  dayStart: number;
  timeTs: number;
  /** local midnight of the oldest selectable day, or -Infinity */
  oldestAllowed?: number;
  /** the chosen day and "hh:mm"; today without a time = live */
  onGo: (dayStart: number, time: string | null) => void;
}

const TIME = /^(\d{1,2}):(\d{2})$/;

/** Returns the window's content and what its check mark does. */
export function useDatePicker({ dayStart, timeTs, oldestAllowed = -Infinity, onGo }: DatePickerPanelProps) {
  const { t, locale } = useSentinelUi();
  const base = new Date(dayStart);
  const [view, setView] = useState(new Date(base.getFullYear(), base.getMonth(), 1));
  const [sel, setSel] = useState(new Date(base.getFullYear(), base.getMonth(), base.getDate()));
  const [time, setTime] = useState(hhmmInput(timeTs));
  const [typed, setTyped] = useState<string | null>(null); // while the field is being edited
  const y = view.getFullYear(),
    m = view.getMonth();
  const startIdx = (new Date(y, m, 1).getDay() + 6) % 7;
  const dim = new Date(y, m + 1, 0).getDate();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const cells = Array.from({ length: Math.ceil((startIdx + dim) / 7) * 7 }, (_, i) => {
    const dnum = i - startIdx + 1;
    const d = new Date(y, m, dnum);
    return {
      d,
      out: dnum < 1 || dnum > dim,
      off: d.getTime() > today.getTime() || d.getTime() < oldestAllowed,
      isToday: d.getTime() === today.getTime(),
      sel: d.getTime() === sel.getTime(),
    };
  });
  /** what is still to come becomes now, an unfinished entry the time before */
  const settled = (day: Date, value: string) => {
    const hit = TIME.exec(value);
    if (!hit) return time;
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Number(hit[1]), Number(hit[2])).getTime();
    return at > Date.now() ? hhmmInput(Date.now()) : value;
  };
  const choose = (day: Date) => {
    setSel(day);
    setTime(settled(day, time));
  };
  const submit = () => onGo(sel.getTime(), settled(sel, typed ?? time));
  const goLive = () => onGo(today.getTime(), null);
  const content = (
    <div className="nvr-dt">
      <div className="nvr-dt__head">
        <span className="nvr-dt__month" aria-live="polite">
          {fmtMonthYear(view.getTime(), locale)}
        </span>
        <button
          type="button"
          className="nvr-dt__nav"
          onClick={() => setView(new Date(y, m - 1, 1))}
          // the day before this month is older than the oldest one
          disabled={new Date(y, m, 0).getTime() < oldestAllowed}
          aria-label={t('nvr.date.prevMonth')}
        >
          <ChevronLeft size={22} />
        </button>
        <button
          type="button"
          className="nvr-dt__nav"
          onClick={() => setView(new Date(y, m + 1, 1))}
          disabled={new Date(y, m + 1, 1).getTime() > today.getTime()}
          aria-label={t('nvr.date.nextMonth')}
        >
          <ChevronRight size={22} />
        </button>
      </div>
      <div className="nvr-dt__grid">
        {weekdayShorts(locale).map((w) => (
          <span key={w} className="nvr-dt__wd">
            {w}
          </span>
        ))}
        {cells.map((c, i) => (
          <button
            key={i}
            type="button"
            disabled={c.out || c.off}
            onClick={() => choose(c.d)}
            aria-pressed={c.sel}
            aria-current={c.isToday ? 'date' : undefined}
            className={
              'nvr-dt__d nvr-data' +
              (c.out ? ' nvr-dt__d--dim' : '') +
              (c.off ? ' nvr-dt__d--off' : '') +
              (c.isToday && !c.out ? ' nvr-dt__d--today' : '') +
              (c.sel && !c.out ? ' nvr-dt__d--sel' : '')
            }
          >
            {c.d.getDate()}
          </button>
        ))}
      </div>
      <label className="nvr-dt__timerow">
        <span>{t('nvr.date.time')}</span>
        <input
          className="nvr-dt__time nvr-data"
          type="time"
          value={typed ?? time}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={() => {
            if (typed == null) return;
            setTime(settled(sel, typed));
            setTyped(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
          }}
        />
      </label>
      <button type="button" className="nvr-btn nvr-btn--ghost nvr-dt__live" onClick={goLive}>
        {t('nvr.cameras.live')}
      </button>
    </div>
  );
  return { content, submit };
}

/** Convenience for a host without a check mark in its window: the content and a button "Show". */
export function DatePickerPanel(props: DatePickerPanelProps) {
  const { t } = useSentinelUi();
  const { content, submit } = useDatePicker(props);
  return (
    <>
      {content}
      <button type="button" className="nvr-btn nvr-btn--primary nvr-dt__go" onClick={submit}>
        {t('nvr.date.go')}
      </button>
    </>
  );
}
