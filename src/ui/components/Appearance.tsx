/**
 * "Appearance" settings section (port of HAPulse's AppearanceSection, MIT,
 * © 2026 Julian — see NOTICE.md): glass strength, "reduce transparency", light/dark/auto, language select and the
 * accent-hue rainbow slider. Controlled component — the host owns the persisted choice (HAPulse: settingsStore;
 * Sentinel: localStorage).
 *
 * Since 0.23.0 Klassisch is removed: the section is always the one of the style "Glas" (HAPulse's settings list in
 * glas.css, the choices as HAPulse's Glas segment `GlassSegment` with manual activation: they write). There is no style
 * row and no theme cards any more (Glas has one neutral palette); `theme`, `onTheme`, `uiStyle` and `onUiStyle` are
 * still accepted and ignored.
 */
import { useState, type ReactNode } from 'react';
import { Blend, ChevronDown, Contrast, Languages, Palette, Sun } from 'lucide-react';
import { glasAccent, type GlasStrength, type UiStyle } from '../../glas/glas-data';
import { useSentinelUi } from '../context';
import { GlassSegment } from './GlassSegment';
import { resolveMode, type ThemeMode, type ThemeName } from '../theme';

export interface AppearanceProps {
  /** @deprecated ignored since 0.23.0 (Glas has one neutral palette) */
  theme?: ThemeName | undefined;
  mode: ThemeMode;
  accentHue?: number | undefined;
  /** current language choice: a locale code or 'auto' (browser language) */
  language: string;
  /** selectable languages (native names); 'auto' is added by the component */
  languages: readonly { id: string; label: string }[];
  /** @deprecated ignored since 0.23.0 */
  onTheme?: ((name: ThemeName) => void) | undefined;
  onMode: (mode: ThemeMode) => void;
  onAccent: (hue: number | undefined) => void;
  onLanguage: (id: string) => void;
  /** @deprecated ignored since 0.23.0 (always Glas) */
  uiStyle?: UiStyle | undefined;
  /** @deprecated ignored since 0.23.0 (always Glas) */
  onUiStyle?: ((style: UiStyle) => void) | undefined;
  /** Glas only: the stored strength (contrast or reduced transparency make it opaque, the row shows the choice) */
  glassStrength?: GlasStrength | undefined;
  onGlassStrength?: ((strength: GlasStrength) => void) | undefined;
  reduceTransparency?: boolean | undefined;
  onReduceTransparency?: ((on: boolean) => void) | undefined;
}

const STRENGTHS: readonly GlasStrength[] = ['clear', 'tinted', 'opaque'];

/** Hue (0–360) of a `#rrggbb` colour — the slider's rest position for a theme's own accent. */
export function hexHue(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255,
    g = parseInt(hex.slice(3, 5), 16) / 255,
    b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return Math.round(h * 360);
}

export function AppearanceSection(p: AppearanceProps) {
  const { t } = useSentinelUi();
  const resolved = resolveMode(p.mode);
  // Glas has one neutral palette with the iOS orange as its default accent (HAPulse's getDefaultHue)
  const ownAccent = glasAccent(undefined, resolved).accent;
  const [localHue, setLocalHue] = useState<number>(p.accentHue ?? hexHue(ownAccent));
  const previewColor =
    p.accentHue !== undefined ? `hsl(${p.accentHue}, 78%, ${resolved === 'dark' ? 60 : 50}%)` : ownAccent;
  const modes: ThemeMode[] = ['light', 'dark', 'auto'];
  const chip = (bg: string, fg: string, icon: ReactNode) => (
    <span className="nvr-set__chip" style={{ background: bg, color: fg }}>
      {icon}
    </span>
  );
  const seg = <T extends string>(label: string, values: readonly T[], value: T, key: string, on: (v: T) => void) => (
    <GlassSegment
      className="nvr-gl-seg--settings"
      label={label}
      value={value}
      onChange={on}
      activation="manual"
      options={values.map((v) => ({ value: v, label: t(`${key}.${v}`) }))}
    />
  );
  return (
    <section className="nvr-set__section">
      <div className="nvr-section__label">{t('nvr.settings.appearance')}</div>
      <div className="nvr-card nvr-set-card">
        {p.onGlassStrength && (
          <div className="nvr-set__row nvr-set__row--inline">
            <span className="nvr-set__label">
              {chip('var(--info-soft)', 'var(--info)', <Blend size={14} strokeWidth={1.75} />)}
              {t('nvr.settings.glassStrength')}
            </span>
            {seg(
              t('nvr.settings.glassStrength.groupAria'),
              STRENGTHS,
              p.glassStrength ?? 'clear',
              'nvr.settings.glassStrength',
              p.onGlassStrength,
            )}
          </div>
        )}
        {p.onReduceTransparency && (
          <div className="nvr-set__row nvr-set__row--inline">
            <span className="nvr-set__label">
              {chip('var(--info-soft)', 'var(--info)', <Contrast size={14} strokeWidth={1.75} />)}
              {t('nvr.settings.reduceTransparency')}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={!!p.reduceTransparency}
              aria-label={t('nvr.settings.reduceTransparency')}
              className={'nvr-switch' + (p.reduceTransparency ? ' nvr-switch--on' : '')}
              onClick={() => p.onReduceTransparency?.(!p.reduceTransparency)}
            >
              <span className="nvr-switch__thumb" />
            </button>
            <p className="nvr-set__hint">{t('nvr.settings.reduceTransparency.hint')}</p>
          </div>
        )}
        <div className="nvr-set__row nvr-set__row--inline">
          <span className="nvr-set__label">
            {chip('var(--warning-soft)', 'var(--warning)', <Sun size={14} strokeWidth={1.75} />)}
            {t('nvr.settings.mode')}
          </span>
          {seg(t('nvr.settings.mode'), modes, p.mode, 'nvr.settings.mode', p.onMode)}
        </div>
        <div className="nvr-set__row nvr-set__row--inline">
          <span className="nvr-set__label">
            {chip('var(--accent-soft)', 'var(--accent)', <Languages size={14} strokeWidth={1.75} />)}
            {t('nvr.settings.language')}
          </span>
          <div className="nvr-select">
            <select
              className="nvr-select__native"
              value={p.language}
              onChange={(e) => p.onLanguage(e.target.value)}
              aria-label={t('nvr.settings.language')}
            >
              <option value="auto">{t('nvr.settings.language.auto')}</option>
              {p.languages.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
            <ChevronDown size={14} strokeWidth={2} className="nvr-select__chevron" aria-hidden="true" />
          </div>
        </div>
        <div className="nvr-set__row">
          <div className="nvr-accent">
            <div className="nvr-accent__label">
              <span className="nvr-set__label">
                {chip('var(--accent-soft)', 'var(--accent)', <Palette size={14} strokeWidth={1.75} />)}
                {t('nvr.settings.accent')}
                <span className="nvr-accent__dot" style={{ background: previewColor }} aria-hidden="true" />
              </span>
              {p.accentHue !== undefined && (
                <button
                  type="button"
                  className="nvr-btn nvr-btn--ghost nvr-accent__reset"
                  onClick={() => {
                    p.onAccent(undefined);
                    setLocalHue(hexHue(ownAccent));
                  }}
                >
                  {t('nvr.settings.accent.reset')}
                </button>
              )}
            </div>
            <input
              type="range"
              className="nvr-accent__slider"
              min={0}
              max={360}
              value={localHue}
              onChange={(e) => {
                const h = Number(e.target.value);
                setLocalHue(h);
                p.onAccent(h);
              }}
              aria-label={t('nvr.settings.accent.hueAria')}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
