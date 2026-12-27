# Changelog — @sentinel-nvr/web

Every published version has a git tag `v<version>` (v0.6.0–v0.9.0 were tagged afterwards; their `dist` was
rebuilt from the tagged commit and is byte-identical to the npm tarball). Server features some versions rely on
are listed in the README compatibility table.

## 0.27.1 — 2026-12-27

- The microphone button over a recording keeps its glass and pales only its symbol, like the buttons beside it: pale as a
  whole it was hard to see over a bright picture.
- The sound button no longer turns orange when the sound is on: its symbol says so, as in the native app, and the filled
  circle is left to the open microphone.

## 0.27.0 — 2026-12-27

- Talking to the person at a camera's door (two-way audio), as in HAPulse's native app: a microphone button at the bottom
  left of the picture, opposite the sound, for cameras that have a speaker (`SentinelCamera.intercom`, passed as
  `CameraPage`'s new prop `intercom`; without it the page is unchanged). A tap switches the sound and the microphone on, "Connecting" until the
  camera listens, then the button is white with rings that follow the own voice and the info bar says "Live · Microphone
  on". Another tap, a recording, another camera, a hidden tab or leaving the page switches it off. The browser asks for
  the microphone at the first tap; it needs https, and the page says so when it cannot begin.
- `PlayerController.setTalk(on)`, `onVoice(cb)`, `PlayerState.talk`, `onTalkFail`; `TalkRings` and `talkNote` for a host's
  own button. When live runs without WebRTC, a tap asks once more for WebRTC with the smaller picture phones get.

## 0.26.0 — 2026-12-27

- A jump inside the running recording (an event, a group of them, ±15 s, a date, a clip's edge) runs fast to its place
  instead of cutting to it, like in HAPulse's native app: the same server steering as scrubbing the timeline
  (`api/relay-target`), silent on the way, without a still picture over it. The server covers the way in about 0.4 s ×
  ln(way / 1.5 s). More than an hour away, from live, and while a session is still starting it cuts as before. The
  timeline waits until the picture has arrived; moving it takes over, a mere touch does not. No server change needed.
- ±15 s, the next event, pause, a hidden tab and a rebuilt session go on from the place the video is on its way to
  (`PlayerController.aimTs()`), so quick presses add up.
- Next and previous event (keys n and p) count from the event chosen last while the video is still before it. Playback
  starts a little before an event happens, so pressing n again right away chose the same event once more.
- The picture on a small upright tablet (about 600 px wide) reaches both edges: it may be 47 % of the height (before 46 %),
  which left 5 px black at each side of a 4:3 camera.

## 0.25.0 — 2026-12-27

The camera page follows HAPulse's native app.

- Timeline: one bar per event, as long as the event, on a calm grey recording band; several close together are one bar
  over their whole span with their number (`groupSpan`). Movement is drawn only where its length can be seen (12 px and
  more), beside the band. Each event's class badges and its picture sit on one line; which events get a picture depends
  on the scale only (`picturedGroups`), so none comes or goes while scrolling. The time on the line is a white capsule
  and names yesterday or the date on another day; the ruler names the day at midnight. Neighbouring bars never touch
  (`groupBars`), and on a 12-hour clock the ruler writes "8 AM" and "8:30 AM" (`fmtAxisTime`).
- Two fingers zoom the timeline around the line (the page itself does not zoom there). The + and − buttons stay for a
  mouse, the keyboard and a screen reader; with fingers they are out of sight. They stand left of the thumbnails and no
  longer cover the time on one of them.
- "Live" is a capsule at the bottom right, in both tabs, only while a recording shows. The date chip keeps its colour
  while a recording plays.
- An upright tablet (700 px and wider, portrait) shows the picture on top and below it the timeline and the events side
  by side, without tabs. New optional host hook `--nvr-host-rows`: the height of the host's own rows above and below
  the page (default 160 px). A phone across shows only the picture with the header and the controls.
- ±15 s are round arrows with their number. The arrow keys jump 15 s like the buttons (before: 10 s; with Shift still
  60 s) and do nothing forward while live.
- Clip mode begins at the picture: the end stands on the line and is pulled with the timeline, which comes closer for it;
  at the live end it is the start that is pulled. The clip bar stands above the timeline in place of tabs and filters:
  "From" and "To" as two fields, the length, Cancel and Create. Before, it proposed two minutes around the picture. New
  keys `nvr.clip.pullEnd` and `nvr.clip.pullStart` in all 7 locales. `clipProposal`, `data-edge` and `data-was` are gone.
- The date window is tidier: the month on the left, both arrows on the right, only the weeks the month needs, today
  tinted, the chosen day filled, the time in large digits, "Live" as its own button. A time in the future becomes now.
  **Hosts:** `useDatePicker` now returns `{ content, submit }` (before: `grid`, `footer`, `submit`, `goToday`); the host's
  window needs its own confirm button that calls `submit`.
- The controls over the picture sit on the darker clear glass, so their text stays readable on a bright picture.
- The actions below the picture are larger and in the text colour; an active one only changes the colour of its symbol.
- Zooming the timeline after a jump no longer scrolls back to the place jumped to.
- The status row no longer repeats the camera's name. The class filters stand in the order of importance. Choosing a
  day scrolls the list of events to it.
- Without the relay (MSE, native playback) a tap or a two-finger zoom on the timeline paused the video for good; it now
  runs on.
- The hook `--nvr-float-accent` is gone (nothing uses it).

## 0.24.0 — 2026-12-22

- New event class `ring`: the doorbell was pressed (plugin with feature `ring`). It has a bell badge in `--nvr-c-ring`
  (`--danger`), goes before every other class (`SENTINEL_CLASS_PRIORITY`), gets its own filter chip on the camera page
  when the day has one, and `SentinelEvent.source` may be `ring`. New key `nvr.class.ring` in all 7 locales. Older
  packages show such an event as `motion`.

## 0.23.1 — 2026-12-21

- Opening an event or a camera no longer hangs for 12 s now and then. The first message on the signaling socket
  (`options`) could get lost inside the plugin (Scrypted hands a message only to a handler that is already set, and the
  plugin set its handler after an `await`); the server then never started the session, and the player waited for the
  12-s connect timeout plus a second full setup (lab 17.12.2026: 3 of 24 events opened one after the other in the same
  page). `WebRtcSession` now sends `options` again every 2 s (`OPTIONS_RESEND_MS`, at most `OPTIONS_RESENDS` = 4 times)
  until the server answers (its first SDP request, the session id or an error); servers ignore an `options` once the
  session is being set up, also older ones. The plugin holds early messages itself since 21.12.2026. Telemetry
  `options-resend` (`n`, `ms` until the answer) when a resend was needed; `connect-timeout` also carries `ws` (socket
  state), `answered` and `resends`.

## 0.23.0 — 2026-12-17

- Klassisch is removed; the parts always look like the style "Glas". `CameraPage` is always the immersive page
  (`data-nvr-appearance="immersive"`, the tabs and the clip bar's edges as segments), `Hero` is always the status
  board (`.nvr-tafel`), `AppearanceSection` has no style row and no theme cards any more (Glas has one neutral palette;
  glass strength, "reduce transparency", light/dark, language and the accent stay, all as the Glas segment).
- The old props still type-check and are ignored: `CameraPage appearance`, `Hero appearance`, `AppearanceSection`
  `theme`/`onTheme`/`uiStyle`/`onUiStyle` (marked deprecated). `ThemeSwatch` (the theme cards) is gone, as are the
  rules only Klassisch rendered (`.nvr-hero*`, `.nvr-seg*`, `.nvr-swatch*` in `ui.css`) and the test that froze
  Klassisch's markup (`classic-markup`). The host still sets `data-style="glas"` through `applyAppearance`
  (unchanged), which `ui/glas.css` keys on.

## 0.22.2 — 2026-11-28

- Recorded playback over the relay starts at the position that was asked for. A new session (an event opened from the
  overview or from live, resume after pause, back from another tab, recovery) is played by the server from the moment
  it is requested, while the connection is still being set up. The time display followed the server during that time
  and ran on while the stage still said "loading"; on a slow connection the first picture lay seconds after the start
  and the event began in the middle. Now the playhead stands on the start until the first presented frame. That frame
  decides: more than a second after the start (`relay-pos`), a marked jump goes back to the start and the still stays
  until the start picture is on screen, as with a jump inside a running session (about 0.7 s more); else playback goes
  on as it comes and the clock runs from the picture's position (lab on a LAN: the server starts on the keyframe
  before the start, the first picture lay 1.2 s before it in the median). A jump or a scrub asked while connecting
  wins. Telemetry `start-rewind` (`ms` since the request, `drift` = picture minus start, `how` = rewind/play).
  Client only. With a server that answers `relay-seek` without a marker width the still is lifted by the timer (2.6 s)
  instead; a session rebuilt because the jump back itself failed plays on as it comes.

## 0.22.1 — 2026-11-25

- Camera tiles (classic and Glas) change their snapshot without a black flash: the next snapshot loads in a second
  picture under the shown one and comes to the front only once it is loaded and decoded (`SnapshotImage`). Before,
  the tile's one `<img>` changed its `src` every 5 s, and Safari at times painted nothing while the next snapshot
  loaded (up to about a second on a Mac with a 960 px snapshot), so the tile's background flashed through: black in
  Glas, light in Klassisch. A snapshot that fails keeps the shown picture until the fallback thumbnail has loaded.
  The tile's picture box isolates (`isolation: isolate` on `.nvr-camtile__pic`).

## 0.22.0 — 2026-11-25

- Glas: the settings section (`AppearanceSection` with `uiStyle="glas"`) looks like HAPulse's settings in Glas. The
  rows are one iOS list (group title "Darstellung" without capitals, symbols monochrome grey, labels 17 px, separators
  from the text start, explanations under the label), the language is a plain value with its chevron, the switch and
  the accent slider are HAPulse's. Style, glass strength and light/dark are HAPulse's Glas segment: a lens that slides
  to the choice, `role="radiogroup"`, on phones in the row's whole width; arrows move the focus, Space/Enter or a click
  choose. After a switch of the style the new style's control keeps the focus. In Glas the accent slider rests on the
  Glas default accent (iOS orange), as in HAPulse. Before, the section showed the classic controls on the Glas page.
- The "automatic" language choice reads "Auto" in every language, as in HAPulse (`nvr.settings.language.auto`; was
  e.g. "Automatisch"); HAPulse's copy of the `nvr.*` texts follows with the bump (`nvrLocales.test.ts`). Klassisch
  otherwise unchanged (markup checked against 0.20.2). Probes that click the light/dark buttons find them in Glas as
  `.nvr-gl-seg__opt` (`role="radio"`), no longer `.nvr-seg__btn`.

## 0.21.0 — 2026-10-21

- The style "Glas" for the package's parts, moved from HAPulse so that the Sentinel app can show it too and both stay
  the same (HAPulse leads the look). New entry `@sentinel-nvr/web/glas` (no React): the Glas values and
  `applyAppearance`/`watchAppearance`. New stylesheet `@sentinel-nvr/web/ui/glas.css`, every rule under
  `:root[data-style='glas']`. New components for the overview in Glas: `GlassNvr`, `GlassSections`, `GlassCameras`,
  `GlassEvents` (camera and event strips with arrow buttons where they can scroll); `Hero appearance="glass"` renders the
  status board. `AppearanceSection` takes the style (Klassisch | Glas), the glass strength and "reduce transparency".
  New texts `nvr.cameras.live` and `nvr.settings.style*`, `nvr.settings.glassStrength*`,
  `nvr.settings.reduceTransparency*`, `nvr.settings.theme.glasHint` in all 7 languages. The stat cards carry the class
  `nvr-statcard`. Without the new props nothing changes (the markup is checked against 0.20.2).

## 0.20.2 — 2026-10-19

- Fast scrubbing, above all backwards: the time shown on the picture and the playhead no longer run 60–100 s past the
  picture and snap back with the next position answer. Between two answers they move at the speed of the picture on
  screen (`relay-pos` `v`) instead of the server's current rate, which is up to 0.8 s ahead of the picture. Plugins
  without `v` keep the former behaviour.

## 0.20.1 — 2026-10-19

- A jump (click, ±15 s, event, deep link) into one of the short gaps between two recordings (the recorder leaves
  30–1350 ms between many segments, ~500 per day) plays the next recording instead of showing "no recording", as the
  server already does. `clipAt(clips, ts)` and `GAP_SNAP_MS` (2 s) in `@sentinel-nvr/web/player`;
  `PlayerController.clipIndexFor` uses it.
- Recorded MSE fallback: the next segment is fetched only after every chunk of the previous one is appended. On a fast
  network a timeupdate could start it earlier; its timestamp offset then landed inside the previous segment, and the
  picture stopped with a decode error (about 1 in 10 starts in the lab).

## 0.20.0 — 2026-10-18

- Event click: the still picture until the video runs is the picture the playback starts with, so the video no longer
  jumps back when it takes over. Playback starts before the event (2 s before the first sighting, then from the
  keyframe before), up to ~16 s earlier than the stored detection frame that was shown so far. Needs a plugin with
  `features: ["frame"]` (`api/frame`); with an older plugin, or when `api/frame` fails, the detection frame stays. `PlayerController.posterEvent`
  takes the playback start as an optional second argument. An event link from the overview shows its still once the
  first day of the camera has loaded (its answer carries `features`).

## 0.19.2 — 2026-10-11

- Camera tiles carry their camera's id (`data-nvr-camera`) and hold the picture in one box (`.nvr-camtile__pic`). A
  tile that mounts again (back on the overview from a camera page) shows the camera's last picture in that box at
  once (a canvas, `.nvr-camtile__img--last`), until its own snapshot is decoded: no empty tiles while the fresh
  snapshots load, and a host's transition back from the camera page can land in a picture. The picture is drawn from
  the image a tile remembered or, while that image loads its next snapshot, from a copy kept of the one before (in
  WebKit an image has nothing to draw while it loads). A tile that falls back to its placeholder drops the last
  picture for good. For a host's own camera pictures, `drawLastTileSnapshot(camId, canvas)` draws that picture and
  `hasLastTileSnapshot(camId)` says whether there is one (a loaded image or its copy, not a URL). The default
  stylesheet gains the box's rule.

## 0.19.1 — 2026-10-11

- Immersive camera page below 900 px: the picture's card is `position: sticky` (`top: 0`). It cannot move, it is the
  only child of its column, so the layout stays as it is. A home-screen web app on an iPhone (iOS 26) lays a soft blur
  over the top of the page, on this page over the top of the picture with the header row. According to WebKit's
  source, iOS drops it when the page has a top bar: WebKit takes the topmost fixed or sticky box at the middle of the
  top edge and walks up from it to the first one at least 90 % as wide as the viewport, and the status bar then shows
  on the background found on the way (here the stage's). So a host keeps that point free of its own fixed boxes on
  this page, and a picture narrower than 90 % of the viewport (a square or upright camera on a small phone) keeps the
  blur. The default page is unchanged.

## 0.19.0 — 2026-10-10

- Immersive camera page, clip mode: the clip bar floats as a card above the bottom edge (its surface through the date
  chip's `--nvr-float-bg`, `-filter`, `-shadow` and `-rim` hooks; its text stays in `--text`/`--text-dim`, so that
  surface must carry them); the edges are a segment (`.nvr-clipbar__edges`, `data-edge` = the edge that follows the
  playhead line, `data-was` = the edge before) with the key over the time in each half and the lens under the active
  edge (it slides from one edge to the other, and appears and goes where it is), the close button is a round 44-px
  button, length and hints a caption line, the buttons 50-px capsules. A time too wide for its half breaks at its
  spaces. On phones the picture stays edge to edge in clip mode (the sound button where it always is; on a short
  screen the picture yields first, down to the default's 28vh, so the clip bar and the timeline keep ~22rem as long
  as it can). Reduced motion: the active edge's fill fades over instead of the sliding lens; forced colours: the bar,
  the segment, its lens and the buttons keep an edge. It comes with `<CameraPage appearance="immersive">`; without it
  the clip bar's markup is that of 0.18.0.
- Clip bar, both appearances: the close button never wraps into a line of its own. A time too wide for its chip
  (12-hour clock with "PM", a time zone during the repeated hour) now puts the time under "From"/"To" inside the chip,
  and one still too wide breaks at its spaces; before, the close button took a row of its own on the desktop column
  (328 px) in English. On phones narrower than about 360 px the English chips take two lines the same way instead of
  the row wrapping.
- `EventsStrip` and `CameraGrid` take an optional `icon`: a symbol in front of the section title (`.nvr-section__icon`,
  hidden from screen readers). Without it their markup is that of 0.18.0.
- The default stylesheet changed on purpose (the section icon, the clip bar's first row): `test/ui/immersive-css.test.ts`
  carries its new size and hash; every other new rule is scoped to the immersive page.

## 0.18.0 — 2026-10-10

- Immersive camera page, opt-in: `<CameraPage appearance="immersive">` (attribute `data-nvr-appearance` on the page).
  Below 900 px the page owns the screen (the host hides its own bars): the picture runs edge to edge with the host's
  header over it (back and `nvr-iconbtn` actions as round buttons, the name with a LIVE badge or the picture's time),
  gradients over the picture, the control capsule (52 px, buttons 44 px) and the sound button float over it; the info
  bar is 48 px, the tabs are a segment with a sliding lens, the class filters are 32-px capsules, the date chip (44 px)
  and the live jump float over the timeline, which runs down to the bottom edge (safe areas kept for the floating
  parts, the clip bar and the events list). Clip mode keeps the default's smaller picture; fullscreen shows the
  picture without radius and top gradient. From 900 px the header row stays above the columns and the picture has no
  card frame (radius 18). The timeline keeps its geometry (markers, thumbnails, playhead at 35 %). Hosts style the
  floating parts through `--nvr-ctl-*`, `--nvr-float-*`, `--nvr-seg-*`, `--nvr-live-*`, `--nvr-shade-top`/`-bottom`,
  `--nvr-ease`/`--nvr-dur` (README); without them the default colours apply. Reduced motion: the chosen tab's fill
  fades over in 200 ms instead of the sliding lens; forced colours: floating parts and the lens keep an edge. Meant for
  dark tokens: the page re-derives the package's own colours (`--nvr-c-*`, `--nvr-rec*`, `--nvr-overlay` with the dark
  formula) so a host can scope its theme dark on it. HAPulse's "Glas" style uses it.
- `header` as a function gets a second argument `{ live }` (the position `at` may also be `undefined` when no
  position is known yet, e.g. while a recording session starts); `CameraTitle` takes optional `live` / `at` and then
  shows "LIVE" (`nvr.live`) or the picture's time (with "yesterday" or a short date in front on another day) next to
  the name. On the immersive page the name and time lie on the top gradient, dark in every theme: without
  `--nvr-ctl-fg` they are white; a long name ends in an ellipsis between the header's buttons. On devices with a
  hovering pointer the bottom gradient shows with the controls (on hover or focus).
- Without `appearance` (or with `"default"`) the page is unchanged: its markup equals 0.17.1
  (`test/ui/camerapage-immersive.test.tsx` against a fixture of 0.17.1), `ui.css` starts with the stylesheet of 0.17.1
  byte for byte and every new rule is scoped to the immersive page or the new badge (`test/ui/immersive-css.test.ts`).
- Types follow the plugin's answers completely: `SentinelCamera.detection` (`SentinelDetection`: state of the object
  detection, Coral share, engine watchdog, analysis gaps), `SentinelEvent.backfill` (found afterwards in the recording),
  `SentinelHistogram` for `api/events-histogram`, and `SentinelStats.storageProblem` as the four values the plugin
  sends instead of `string` (code that assigns an arbitrary string there no longer compiles). Types only, no behaviour
  change. The plugin checks its answers against these types when it
  builds its UI.
- Overview: the number of segments in the storage card and today's events in the hero group their digits in the UI
  language ("48.210" in German, "48,210" in English; before "48210"). New formatter `fmtCount` in
  `@sentinel-nvr/web/api`.

## 0.17.1 — 2026-10-06

- Clip download inside a host on another origin (HAPulse): "Save" no longer navigates the host page to the video. The
  `download` attribute is ignored across origins, so the link opened `api/export-file` in the same tab and left
  HAPulse. When `api/export-file` is not the page's origin, the finished clip is now loaded into the page first
  ("Loading …", up to 100 MB like a Home-Screen app) and "Save" is an `<a download>` on that copy. Above 100 MB (or
  when loading fails) "Save" opens the file in a new tab, where the server's
  attachment header saves it and the host page stays. Same origin (Sentinel's own UI) and Home-Screen apps are
  unchanged. Telemetry `clip` gains `w: "tab"` and `xo` on a failed load. `clipWays({…, crossOrigin})`,
  `isCrossOrigin(url)`, `CLIP_BLOB_MAX` (= `CLIP_SHARE_MAX`) in `src/ui/clip-logic.ts`; tests in
  `test/ui/clip-logic.test.ts` and `test/ui/clipbar.test.tsx` (including aborting a running load and revoking the blob
  URL on a new range, on closing and on leaving the camera).

## 0.17.0 — 2026-10-06

- Clip download on the camera page (plugin with `features: ["export"]` in `api/clips`; older plugins show no button,
  nothing else changes). "Download clip" in the info bar (between snapshot and Picture-in-Picture) proposes the event
  under the playhead, else the position ± 30 s, live the last minute; a download button next to every event in the
  events list proposes that event ± 5 s (its start at most 10 s before the trigger — events up to plugin 1.3.0 carry
  the first sighting, hours earlier for a parked car; a running event ends now). Both open clip mode on the timeline
  tab: the range is a band on the timeline and a bar under it shows the chips From/To with the length, a hint line and
  the buttons. Tapping a chip puts that edge on the playhead line (the video goes there); it follows the line only
  while the user scrolls — never the running playback — and stays put once the gesture settles; passing the other
  edge swaps their roles; the zoom buttons zoom around the edge. A tap on a single marker sets the event's range and
  plays from its start, a group marker zooms in as before. Hints: more than 30 min (end chip red, create locked), no
  recording, gaps are skipped, the end is not recorded yet; on the 25-h day the chips add the UTC offset to an
  ambiguous time. Keys: Esc ends clip mode, i / o set start / end to the line. The date chip is hidden in clip mode.
- "Create clip" starts a job on the plugin (`api/export`), the bar shows "Preparing … N %" with "Cancel" (status
  every 0.7 s, paused in a hidden tab); closing the bar or leaving the camera cancels a running job. Finished: "Save"
  is a link to `api/export-file` (Content-Disposition; same-origin with `download`). Where the browser can share files
  and the clip is ≤ 100 MB, the file is loaded into the page first ("Loading …") and "Share" calls `navigator.share`
  inside the tap (WebKit refuses it after an await). In an iPhone/iPad Home-Screen app "Save" uses that loaded file
  (`<a download>`, like the snapshot); above 100 MB it offers "Open in Safari". An expired file (15 min on the
  server) offers "Create again". Telemetry `clip` (`ms`, `bytes`, `w` = download/blob/share/safari, `standalone`,
  `ok`, `err`).
- `/api`: `SentinelClient.startExport(camera, from, to, tz)`, `exportStatus(id)`, `exportFileUrl(id)`,
  `cancelExport(id)`, `postJson(path)`; `SentinelHttpError` carries the server's `error` as `code` and the JSON body as
  `body` (old two-argument constructor unchanged); types `SentinelExportStart`/`SentinelExportStatus`, `features` on
  `SentinelClipsResponse`/`SentinelStats`, `sentinelHasFeature()`. Pure rules in `src/ui/clip-logic.ts`; 27 texts
  `nvr.clip.*` in all 7 languages. Tests in `test/ui/clip-logic.test.ts`, `test/ui/clip-dst.test.ts`,
  `test/ui/clipbar.test.tsx`, `test/api/client-export.test.ts`.
- Camera page: a link with a time but no event (`at` without `ev` — HAPulse's "Open in Sentinel" during playback or
  pause, "Open in Safari", reloading such a page, a shared link) no longer asks the plugin for an event frame at that
  time. There is almost never one, so `api/evframe` answered 404 and the stage stayed grey anyway; now no request is
  made. Event links (`ev`) bring their frame as before. The stage still stays grey until the day loads — a picture for
  an arbitrary time would need a new plugin endpoint (decided against: the case is rare). Test in
  `test/ui/camerapage-deeplink.test.tsx`.
- Reverse-proxy path prefix in the links for humans: `sentinelEntryUrl(origin, prefix)`,
  `sentinelTimelineLink(origin, id, at, prefix)` and `sentinelLoginBase(origin, prefix)` take the prefix that
  `parseSentinelSetup` already reads (`SentinelSetup.prefix`), and `new SentinelClient(origin, token, { prefix })` puts it
  into its default base and into `entryUrl`. Until now only the request base had it, so "Open Sentinel" behind a proxy
  under a path (`https://host/scrypted/…`) pointed past the proxy. The parameter is optional; without a prefix every
  URL stays as it was. Hosts that use a prefix pass it to see the change (HAPulse: `clientFor`, `NvrCameraPage`).
  Tests in `test/api/model.test.ts`.

## 0.16.11 — 2026-10-05

- Camera page: `header` and `externalUrl` may now be functions of the playback position (`at` in ms, `undefined` while
  live; plain values work as before). A host link built with `sentinelTimelineLink(origin, id, at)` then opens Sentinel
  at the moment on screen — HAPulse's "Open in Sentinel" button opened the camera live since the camera page moved into
  the package (22.09.), and so did "Open in Safari" in the Picture-in-Picture note of a Home-Screen app. The position
  is the player state's playhead (updated with every `timeupdate`, about 4× a second; in pause the paused frame).
  Tests in `test/ui/camerapage-position.test.tsx`.

## 0.16.10 — 2026-10-05

- Recording that hangs is shown: a camera tile says "Recording stalled" (badge top left, recording dot grey) and the
  status pill counts it ("1 recording stalled", next to "N cameras offline" when both happen). Until now such a
  camera looked healthy — the plugin only reported whether its ffmpeg was running, not whether it still wrote
  segments. The plugin's new recording watchdog (server ≥ 2026-10-05) restarts an ffmpeg that wrote no segment for
  3 minutes and sends `stalled: true` in `api/cameras` until a segment arrives again; it outranks `online: false`
  during that restart, so the tile does not flicker to "Offline". A hanging camera counts as online in the hero
  (its own count is the pill). New `sentinelRecordingState(cam)` (`off`/`stalled`/`offline`/`ok`) in `/api` for host
  cards; texts `nvr.hero.stalled`, `nvr.cameras.stalled`, `nvr.cameras.stalledHint` in all 7 languages. Older
  servers send no `stalled`: nothing changes there. Tests in `test/ui/camera-status.test.tsx`.

## 0.16.9 — 2026-10-05

- Overview events strip: since the plugin's `api/recent-events` returns the last 24 h, the strip held events from yesterday
  evening that looked exactly like today's — "19:41" with nothing to tell them apart but the order. Events before the
  viewer's local midnight now carry the locale's word for yesterday in front of the time ("gestern 19:41",
  "yesterday 07:41 PM", "i går 19:41"; from `Intl.RelativeTimeFormat`, no new dictionary keys), older ones a short
  date ("3.10. 19:41"); today's stay time only. The accessible label says the same. Word and clock never break inside;
  only where both don't fit on one line — English at 107/96 px — the clock moves to a second line under the word.
  Calendar days of the viewer's time zone (DST days count as one day). `fmtDayPrefix(ts, locale, now)` in `api/format.ts`;
  tests in `test/ui/events-strip.test.tsx`.

## 0.16.8 — 2026-10-04

- Camera page: the number in the "Events (N)" tab counts only the day centred in the timeline (the date chip's day).
  It used to count every loaded day — on opening today and yesterday, more after scrolling back — so it was larger
  than the overview tile's "N today" for the same camera. On today the two now agree (same local midnight; the tile
  counts with the class filter all on). The number changes while scrolling across midnight, and the list below still
  shows every loaded day, so it can hold more entries than the number. The class filter applies to the number as
  before. `eventsOnDay(events, day)` in `ui/camera-logic.ts`; tests in `test/ui/camerapage.test.ts` and
  `test/ui/camerapage-daycount.test.tsx`.

## 0.16.7 — 2026-10-04

- Camera-page timeline: event markers closer than 14 px (at the start scale of 2 h per screen about three minutes) lay
  on top of each other — the stack showed one marker and a tap opened the OLDEST event (drawn last), while the
  thumbnail beside it opened the newest. They now form one marker with the count, coloured by the most important class
  of the group (`ui/timeline-groups.ts`). A tap on it zooms in until the group fills half the timeline and puts the
  group's middle on the playhead line; the video jumps there like after an event click (still picture until the new
  picture), no event opens. If the middle falls into a recording gap, the newest event of the group is the target. At
  the finest scale (events a few seconds apart) the tap opens the newest event, like the thumbnail. Single markers,
  thumbnails and event spans behave as before. New optional `TimelineProps.onSeekTo(ts)` (CameraPage passes it;
  without it the tap lands like a scroll release). Tests in `test/ui/timeline-groups.test.tsx`.

## 0.16.6 — 2026-10-04

- No behaviour change. The player's playback rules are split out of `PlayerController` into small, tested pure
  functions: still-picture rules (`player/stills.ts`: `SWAP_MS`, `MARK_CAP_MS`, `LIFT_FRAMES`, `STILL_CAP_MS`, marker
  frame, how a seek answer lifts the still, the width to avoid) and relay state (`player/relaystate.ts`: which
  `relay-pos` answers count — only the current command generation, pre-swap positions ignored for 2.5 s — three dead
  polls, two recoveries before the MSE fallback). The controller calls them unchanged; the public API is the same.
  Tests in `test/ui/player-relay.test.ts`.

## 0.16.5 — 2026-10-03

- Storage values with the decimal separator of the UI language: the status page's storage card (hero tile, legend,
  rate, capacity) showed "7.7 GB" in every language. `sentinelHumanBytes(b, locale?)` and `humanBytes(b, locale?)`
  take the locale; the components pass the host's `locale`, so German reads "7,7 GB" and English "7.7 GB". Without a
  locale the output stays as before (decimal point).
- The camera page refreshes today's clips, events and motion every 15 s also during playback and pause, not only live:
  new events appear in the timeline and the list, a running event grows, the recording band extends. The refresh waits
  while a timeline gesture runs or settles on its target, and skips a hidden tab. The player only gets the new clip list
  (no seek, no restart).
- `setClips` keeps the clip being played (native) and the next clip to feed (MSE) when the list changes underneath —
  clips added in front when an older day loads, the oldest dropped by retention (`carryClipIndex`). A plain index used
  to point at a different clip afterwards.
- README: plugin 1.3.0 (2026-10-03) in the compatibility dates.

## 0.16.4 — 2026-10-02

- Camera page on small phone viewports: below 900 px the body is a flex column, but it kept the desktop grid's
  `justify-content: center`. When picture and timeline were taller than the body (a 4:3 camera in the iPhone's in-app
  Safari, ~667 px viewport), the overflow was centred, so the picture slid ~13 px up under the title row. The column now
  starts at the top, and the timeline takes what the picture leaves (`min-height` 0 instead of 220 px), so it ends
  above the tab bar instead of running under it.

## 0.16.3 — 2026-10-02

- LIVE label above the playhead: while live the timeline follows now, so the red LIVE label and the orange playhead
  line sit at the same height, and the line (z-index 3) ran through the label (2). The label now lies above the line;
  the date chip and the live-jump button still cover it when it scrolls under them.
- Camera page header row as tall as HAPulse's: `CameraTitle` without host actions was 36 px (the back button), HAPulse's
  row carries a 40-px action button (desktop) and the 44-px avatar (mobile), so the picture sat 4–8 px closer to the
  title in Sentinel than in HAPulse. `.nvr-cam__head` now has `min-height` 40 px / 44 px below 900 px.

## 0.16.2 — 2026-10-01

- Zoom without a jumping frame: the zoom buttons and ctrl+wheel changed the scale in one frame and the scroll position
  only in the next animation frame, so for one frame the content showed the new scale at the old position, and the
  follow tick in between logged a false `follow-jump` (iPhone 30.09.: −3599.6 s right after a zoom step). Scale and
  scroll position now reach the screen in the same commit.
- Zooming while the timeline is parked on a scrub target (or paused) zooms around the centre it shows; it used to zoom
  around the playhead and lose the parked position. Live and following zoom around now/the playhead as before.
- First release published by the `release` workflow (npm Trusted Publishing with provenance) instead of the host script.

## 0.16.1 — 2026-09-30

- Timeline stays where you scrolled until the picture is there: after a scrub gesture on the relay the timeline used to
  hand back to the playhead after a fixed 1.5 s — while the time-lapse was still on its way (the picture trails the
  server's servo by 1.3 s, and at 3000× a fling of hours takes seconds). It jumped to the picture's position and chased
  it in 600-ms steps (`follow-jump` telemetry, `sinceIdle` ≈ 1.5 s, up to 3.8 h). Leaving the scrub mode also dropped
  the server's target, so a far fling stopped short of it. Now the gesture keeps its target (scrub profile stays on)
  until the picture plays at normal speed near it: `relay-pos` within 5 s of the target, the server's rate `r` = 1 and
  ~1× between the last two polls. It gives up after 3 s without progress or 30 s (telemetry `settle` when parked longer
  than the base delay). New DOM-free helper `settleStart`/`settleStep` (`/player`). No server change.
- Scrub target 30 s off: the page moves the timeline's range end forward every 30 s and the timeline compensates its
  scroll position at once, but the hold/idle timers of a gesture computed the centre with the previous range end — when
  the tick fell into those 700 ms, the target (and the video) landed 30 s before the centre and the timeline then jumped
  there. The centre now always comes from the current geometry; the compensation runs before paint and re-renders at
  once (the centre label showed +30 s until the next tick).
- Leaving the scrub mode read the playhead after dropping its clamp to the target — for one poll it could be
  extrapolated with the last servo rate (up to 30 min off).
- The timeline mounted neither live nor following (px still 0) computed a NaN centre and threw in the date label.
- Day separator: the date chip sits right of the recording band (the band painted over it) and the line starts right
  of the time column, so its „00:00“ stays readable; the playhead stays on top of the chip, thumbnails too.

## 0.16.0 — 2026-09-29

- Events as time spans (plugin ≥ 1.3.0): the vertical timeline draws a thin bar in the class colour from an event's
  first sighting to the last movement of its objects; a running event (`open`) reaches up to now and pulses (still
  with `prefers-reduced-motion`). The event list shows the duration („· 0:42“) or „· läuft“. New model fields
  `endTs`/`open` (`SentinelEvent`, `SentinelRecentEvent`), `boxes[].ts`; helpers `sentinelEventSpan`,
  `sentinelDuration`. Key `nvr.events.running` in all 7 locales. Older servers: no spans, nothing else changes.

## 0.15.0 — 2026-09-29

- Event classes by priority: `sentinelClassOf` returns the most important class (person > animal > bike > car >
  package) instead of the first one, `sentinelClassesOf` sorts by it (new export `SENTINEL_CLASS_PRIORITY`). A cyclist
  (car + person) is a person in markers, colours and the list — also with older servers that send classes
  alphabetically.
- Class filters hide an event only when ALL of its classes are off (`sentinelEventHidden`); the chips count every
  event that contains their class (a cyclist counts for person and vehicle). Before, „vehicle off“ also hid cyclists
  and the person chip missed them.

## 0.14.0 — 2026-09-28

- Picture-in-Picture in iPhone/iPad Home-Screen apps: Apple disables PiP there (the video rejects with
  NotSupportedError, `webkitSupportsPresentationMode('picture-in-picture')` is false — seen in the `pip-fail` telemetry
  of HAPulse's home-screen app on iOS 18.7; Safari itself allows it). The PiP button no longer fails silently: the
  camera page shows a short note under the stage and, when the host passes `externalUrl` (new optional `CameraPage`
  prop: this camera outside the app, e.g. Sentinel's public entry without a token), an "Open in Safari" link —
  `x-safari-https://…` on iOS 17+ so it opens Safari itself instead of iOS's in-app browser sheet. Browsers without
  any PiP get a plain note. Telemetry `pip-outside` on that link.
- `PlayerController.pip()` resolves `PipResult` (`entered` | `exited` | `unsupported` | `failed`); the request still
  runs inside the click. New exports `isIosHomeScreenApp`, `outsideAppHref` (`/ui`). Keys `nvr.player.pipHomeScreen`,
  `pipUnsupported`, `openInSafari`, `dismiss` in all 7 locales.

### Docs (unreleased before)

- Docs: the README's server-compatibility table names plugin versions (≥ 1.1.0 / ≥ 1.2.0) instead of dates, the lab
  note describes the real cause of the sink re-encode, a wrong claim (the plugin importing `@sentinel-nvr/api`) is gone,
  and the link to the private plugin repository is marked as such.
- Examples and tests use a documentation address (192.0.2.10) instead of a LAN address; `.npmrc`/`.env*` ignored.

## 0.13.1 — 2026-09-27

- Live fallback before the day loads: since 0.13.0 live starts before `api/clips` brings the codec, so a WebRTC failure
  at once (WebSocket error, no `RTCPeerConnection`) went to MJPEG and stayed there until the 2-min WebRTC retry. Now
  the codec's arrival (`setClips`) switches such an MJPEG fallback to MSE-live (telemetry `live-mse-late`); only when
  the codec was the reason — a failed MSE is not retried this way. Lab probe `live-fallback-test.js` (Sentinel repo).

## 0.13.0 — 2026-09-27

Opening a camera shows a picture at once and goes live sooner (user 27.09., iPhone/HAPulse: grey stage; measured with
the 0.12.1 `open` telemetry: grey 374–479 ms although the tile picture was "cached", first frame 1.4–1.6 s).

- The tile snapshot cache keeps the loaded `<img>` itself, not its URL: the poster is drawn synchronously. The URL path
  meant a new full-size download (api/snapshot is `no-store`, and the poster's CORS mode differed from the tile's).
  Tiles load with `crossOrigin="anonymous"` (untainted freeze canvas); `rememberTileSnapshot` is exported for host
  cards (e.g. HAPulse's home card). `posterSrc` in the telemetry: `tile` / `url` / `net`.
- Live starts right away instead of after the day loads (`api/clips`); a failed load no longer keeps live from starting.
- Smaller pictures: tiles ask for `api/snapshot&w=640` (960 at devicePixelRatio ≥ 2), the fresh poster for 1280 —
  `SentinelClient.snapshotUrl(id, bust, width)`. Plugins before 2026-09-27 ignore `w`.

## 0.12.1 — 2026-09-27

- Telemetry `open`: one line per camera opening with the ms from opening to each milestone — `poster` (+ `posterSrc`
  tile/net), `clips`/`clipsErr`, `live`/`relay`, `ws`, `sdp`, `ice`, `track`, `frame` (first presented frame) — plus
  `end` (frame/leave/switch/timeout after 30 s), `via` and `mobile`. `PlayerController.openMark()` for hosts,
  `lastOpen` for lab probes. `WebRtcSession` reports the milestones through the optional `onPhase` callback.
  Groundwork for the grey-stage complaint (opening a camera takes long until the first picture).

## 0.12.0 — 2026-09-26

- +15 s (and →) from a recording that would land closer than 20 s to "now" — where no recording exists yet — goes
  live instead of fizzling out (it advanced ~2 s). New DOM-free helper `skipTarget` / `SKIP_LIVE_EDGE_MS`
  (`/player`), unit-tested.
- Lint: no warnings (stable `mergedNow` in the deps, trigger-only timeline effects documented).
- Dev tooling: vitest 5, vite 8 (tests only), `@types/node` 22, lucide-react 1.x as dev dependency (the peer range
  `>=0.400.0` already allows 1.x). Built `dist` of the tooling update was byte-identical.

## 0.11.0 — 2026-09-26

Player robustness.

- Speed survives a new relay session (pause/play, tab switch, recovery): the session starts at 1× and the chosen
  rate is sent once the session id is known.
- Timeouts: control requests 8 s, `relay-seek` 10 s, `relay-pos` 3 s with one poll in flight.
- Answers of a finished relay session no longer touch or recover the current one.
- Camera switch stops the old stream at once.
- Forced TURN relay after a connect timeout only for 10 minutes.
- Live watchdog on presented frames (frozen WebRTC → restart, then fallback); restart counter resets after 30 s of
  frames; WebRTC retried out of MSE/MJPEG with back-off 2/5/15 min; MJPEG retries on error.
- Telemetry rate limit: 20 lines/min per page, the same tag at most every 5 s, drops reported.
- Keyboard shortcuts ignore modifiers, editable content and SPACE on focused buttons/links; the MSE/native fallback
  is shown; a second deep link to the same camera moves playback; failed day loads are shown.
- `destroy()` also ends the MJPEG stream and the still timer; timeline listeners registered once.
- Hero: storage-unavailable warning (`stats.storageOk`, plugin storage guard).
- Package: `sideEffects` keeps CSS, `NOTICE.md` shipped, `react`/`lucide-react` optional peers.

## 0.10.0 — 2026-09-26

Daylight saving time.

- Calendar-day arithmetic (`sentinelAddDays`, `sentinelDayEnd`, `sentinelAtTime`) instead of ±24 h: no duplicate
  days, shifted requests or midnight lines on 29.03./25.10.
- Timeline axis labels and ruler ticks on local wall-clock positions (`sentinelWallMarks`, `sentinelWallSeconds`).
- `sentinelMergeDays` deduplicates clips/events/motion delivered with two days.
- Reverse-proxy path prefix: `SentinelSetup.prefix`, `sentinelPublicBase(origin, prefix)`,
  `exchangeSentinelToken(…, prefix)` (additive).
- Tests run in UTC, Europe/Berlin and America/New_York (`npm run test:tz`).

## 0.9.0 — 2026-09-25

- Speed buttons change the rate in place (`api/relay-speed`) instead of a seek.
- Stills are lifted two frames after the video runs, with a short fade (grey flash on iOS).

## 0.8.0 — 2026-09-24

- Stills stay until the new picture is really shown: jumps use marker widths reported by the server, no timers,
  no black stills.

## 0.7.0 — 2026-09-23

- Scrub by target: the client sends the timeline centre (`api/relay-target`), the server's feeder steers onto it.

## 0.6.2 — 2026-09-23

- Landing seek 3 s after the gesture (a new scroll cancels it); the tile snapshot is the poster when a camera opens.

## 0.6.1 — 2026-09-23

- No seek per wheel step: hold = rate 1 in place, landing after 1.5 s quiet; the timeline holds still while settling.

## 0.6.0 — 2026-09-23

- Seek-swap poster timing (measured 2.6 s), scrub profile without restart storms, deep-link race fix.

## 0.5.x — 2026-09-22/23

- 0.5.0: `exchangeSentinelToken` (Scrypted account → access token) and sign-in strings.
- 0.5.1–0.5.5: stage card sized to the picture, columns centred, no rules or hairlines around the picture.

## 0.4.0 — 2026-09-22

- Shared `AppearanceSection` (theme cards, light/dark/auto, language, accent hue).

## 0.3.x — 2026-09-22

- 0.3.0: the whole camera page as one shared component (`CameraPage`, `CameraTitle`).
- 0.3.1: republished with the locales directory intact.

## 0.2.x — 2026-09-18

- 0.2.0: `/ui` — shared React components, i18n dictionaries, themes.
- 0.2.1/0.2.2: timeline ruler fixes (runs to the top edge, guard against `px = 0`).

## 0.1.x — 2026-09-17/18

- One package with subpath exports `/api` and `/player` (`PlayerController`, WebRTC session, telemetry); client
  base override for proxy/login paths; shared playback fixes.
