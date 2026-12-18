# Nebula (星云)

![Status: Work in Progress](https://img.shields.io/badge/status-work_in_progress-yellow.svg)
[![CI](https://github.com/alexwang-engineering/music-planet/actions/workflows/ci.yml/badge.svg)](https://github.com/alexwang-engineering/music-planet/actions/workflows/ci.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

> 🚧 **Work in progress** — under active development, not feature-complete.
> Feedback and review are welcome via GitHub issues.

A personal-use Electron desktop app that wraps NetEase Cloud Music (网易云音乐)
in a custom Three.js/WebGL player interface, packaged for macOS and Windows.

## Try it in your browser

[Open the demo](https://alexwang-engineering.github.io/music-planet/) — the same
player, running on three short sample tracks made for the demo (no account, no
install). Pick a track and switch the visual mode from the dock. The demo needs a
browser with WebGL; your own music needs the desktop app below.

## Download

Get the latest build from the
[Releases page](https://github.com/alexwang-engineering/music-planet/releases/latest).

**Windows (64-bit):** run `…-windows-setup.exe`, or unzip
`…-windows-portable.zip` and start `Nebula.exe`. The files are not code-signed,
so Windows SmartScreen may show "Windows protected your PC": choose
**More info → Run anyway**. The Windows build is produced and start-tested by
CI; it has not been used day to day the way the macOS build has.

**macOS:** `…-mac-apple-silicon.zip` for M-series Macs, `…-mac-intel.zip` for
Intel Macs.

1. Unzip and move **Nebula** to Applications.
2. Open it once. macOS says it cannot verify the developer, because the build is
   ad-hoc signed and not notarised by Apple.
3. Go to **System Settings → Privacy & Security** and click **Open Anyway**.

Log in with your own NetEase Cloud Music account first: without an account most
songs are locked and will not play (the app says so and points at the login button).
Nebula is an unofficial third-party player for personal use and is not
affiliated with NetEase Cloud Music.

### Or build it yourself

You need a Mac, [Git](https://git-scm.com/) and [Node.js](https://nodejs.org/) 22 or newer.

```bash
git clone https://github.com/alexwang-engineering/music-planet.git
cd music-planet
npm run install:mac      # builds Nebula and puts it in ~/Applications
open ~/Applications/Nebula.app
```

A build made on your own Mac opens without the "unidentified developer"
warning. To update later: `git pull && npm run install:mac`.

## Highlights

- Electron main/renderer separation with a local API lifecycle managed by the
  desktop host.
- A playlist browser that opens instantly after the first time (songs are remembered and only re-fetched when the playlist changes), with search inside the playlist, five sort orders, play-all and shuffle, and a button that jumps to the song that is playing.
- **为你推荐** (a tab next to 我的歌单, once logged in): 私人 FM that plays on and on in your taste, with 不喜欢 to skip a song and steer it, and moods under the card (推荐, 熟悉, 探索, 运动, 专注, 深夜; picking one swaps the songs queued after the current one) (FM picks up again after a restart); 每日推荐 in the same browser as your playlists (search, sort, shuffle, and NetEase's reason for each pick; right-click a song for 不感兴趣，换一首 and NetEase swaps in another); 新歌速递, NetEase's 100 newest releases opened the same way (kept for the day); and today's recommended playlists. Hearts now match your account, so songs liked on your phone show as liked here too.
- A playlist browser that opens instantly after the first time (songs are remembered and only re-fetched when the playlist changes), with search inside the playlist, six sort orders in a menu (默认顺序, 倒序, 按歌名, 按歌手, 按专辑 in track order, 按时长), play-all and shuffle, and a button that jumps to the song that is playing.

  ![为你推荐: 私人 FM (left) and 每日推荐 (right)](docs/media/for-you.jpg)
- **Songs you like are marked.** Every song row (playlists, search, 最近播放…) shows a small red heart before the artist when the song is in 我喜欢的音乐, and it follows the heart as you like or unlike (screen readers hear 已喜欢).
- **Right-click a song** (or press the ContextMenu key / Shift+F10 on it) for 下一首播放, 加入队列, 喜欢, 收藏到歌单 (your own playlists), 从「歌单」删除 when you are browsing one of your own playlists (with 撤销 in the notice that follows), 相似的歌 (NetEase's songs like it, opened like a playlist, with a row of playlists that include the song above them), the song's album, its artists' top songs, 歌曲信息 and 复制歌曲链接. The menu only lists what that song and your login support, and works from the keyboard. (Screenshot: songs from a test server.) The song playing in the dock has the same menu: right-click its title (or press the menu key on its artist).
- **歌单广场** (under 推荐歌单 in 为你推荐): NetEase's popular playlists by category (全部 and the hot tags such as 华语, 流行, 摇滚), six at a time with 再来 6 个.

  ![The song menu, and 收藏到歌单](docs/media/song-menu.jpg)

- **歌曲信息** (`I` for the song playing, or 歌曲信息… in the song menu): title with its aliases and translation, artists, album, length, release date, the stream actually playing (quality, kbps, format, size), the qualities NetEase has for it, VIP or free, popularity and the song's ID, with 复制歌曲链接. Esc, `I` or 关闭 closes it and focus goes back where it was (`app/song-info.js`). (Screenshot: a test server's song.)

  ![歌曲信息 sheet](docs/media/song-info.jpg)

- **Put your own playlist in order**: drag a song to a new place, or press Alt+↑ / Alt+↓ (Option on a Mac) on it. The order is saved to NetEase a moment after the last move. If NetEase refuses, the old order comes back. This works only in the default order with an empty find box, and not for 我喜欢的音乐 (NetEase keeps that one newest first) or playlists over 1000 songs.
- **Your own playlists** have a **⋯** on their page: 重命名… (a small form, NetEase's refusal shown as it comes), 编辑简介… (the description NetEase shows under the title; ⌘Enter saves, empty clears it), 删除歌单…, which asks first, with 取消 focused so a stray Enter deletes nothing, and 复制歌单链接. Other playlists, albums and artists get a ⋯ with just 复制歌单链接 / 复制专辑链接 / 复制歌手链接 (the music.163.com page, to send to someone).
- **Pick several songs** on a playlist, album or artist page: ⌘/Ctrl+click picks one at a time, Shift+click a run, and from the keyboard Shift+↑/↓, ⌘/Ctrl+A (all) and Ctrl+Space. A bar over the foot of the list (or a right-click on a picked song) then offers 下一首 (in the order shown, with 撤销), 加入队列, 收藏 to one of your playlists and, on your own playlist, 删除 (with 撤销, put back where they were). A plain click or Esc lets them go; the rows never move while you pick (`app/song-select.js`).
- **Right-click a lyric line** to copy it (with its translation), copy it as a picture card in the song's colours with its cover (ready to paste into a chat), copy all the lyrics, or play from that line.

  ![The lyric menu, and a 歌词卡片](docs/media/lyric-card.jpg)
- **歌词 options** in the 视觉模式 popover: text size 小 / 标准 / 大 (in every mode, full screen too), and 翻译 / 音译 on or off (also `T` and `R`). Remembered between launches. (Screenshot: a test server's song.)

  ![歌词 options under the visual modes](docs/media/lyric-options.jpg)
- **桌面歌词** (desktop app). The screen-and-note button in the dock, or `D`, floats the sung line over whatever else is on screen, filling word by word in the cover's colours, with the translation (or the next line) under it. Hover it for A-/A+ (text size), 🔒 and ✕. Unlocked it can be dragged anywhere; locked, clicks go through it to the app underneath (the 🔒 still answers). It stays above full-screen apps, and its place, size, lock and whether it was open are remembered. The player keeps it in time from a timer rather than the drawing loop, so it carries on while Nebula is behind other windows. (Screenshot: as it looks over a wallpaper, and while hovered.)

  ![桌面歌词](docs/media/desktop-lyrics.jpg)
- **Bigger jumps.** ← / → seek 5 seconds; with Shift (⇧← / ⇧→) they jump 30 seconds and say where you landed. Handy in podcasts and long mixes.
- **Paste a NetEase link.** Paste a `music.163.com` link to a song, playlist, album or artist into the search box (the app's share text around it is fine) and that page opens; nothing is searched. A short `163cn.tv` link cannot be read here: the box says to open it in a browser and paste the full address instead.
- **Back like a browser.** The mouse's back button, Alt+← (or ⌘[ on a Mac) leaves a playlist, album or artist page, just like its ← button.
- **Search box.** Press `/` (or ⌘F) to jump to it with the last search selected. Clicking into the empty box lists your last ten searches (清除 forgets them all; × on one, or Shift+Delete while it is highlighted, forgets just that one) and NetEase's 热搜榜; while you type it suggests keywords. ↑/↓ and Enter work as in any search box, and Escape closes the list. (Screenshot: a test server's lists.) Song results come 30 at a time; 加载更多 under them adds the next 30 (it says how many NetEase found).

  ![热搜榜 and suggestions](docs/media/search-suggest.jpg)
- **Edit the queue.** The queue (dock list button) shows how many songs it holds and where they came from (来自 歌单「…」, 专辑, 歌手, 每日推荐, 私人 FM, 最近播放; press it to open that list again). Hover a song for × to remove it, drag songs to reorder them, 清空 to keep only the song that is playing, or 去重 (shown when a song is in it more than once) to keep each song once, the playing one where it is. They say what they did with 撤销 in the notice (or ⌘Z / Ctrl+Z while it shows); playback carries on, and nothing is undone if the queue has changed since. A queue of 20 songs or more has a box to find a song by name (↓ to the matches, Enter plays the first, Esc clears); found songs keep their place and number. When you are logged in, 存为歌单 saves the whole queue, in order, as a new NetEase playlist. From the keyboard: Alt+↑/↓ moves the focused song, Delete removes it. Right-click a queued song (or press the ContextMenu key / Shift+F10 on it) for 下一首播放, which moves it up, 从队列移除, and the rest of the song menu. The song that is playing keeps playing whatever moves. Under the header, 「还剩 48 分钟 · 约 21:58 播完」 says how much music is left and when it will end (played in order; hidden on shuffle or repeat).

  ![The play queue](docs/media/queue-edit.jpg)

- **新碟上架** under the charts in 为你推荐: the newest albums on NetEase as a row of covers (scroll sideways, or ←/→). A cover opens the album with its track numbers; back returns to the same cover. Asked once a day.
- **排行榜** under the recommended playlists in 为你推荐: NetEase's official charts (飙升榜, 新歌榜, 热歌榜, 原创榜) with each chart's top three and when it was last updated; click (or Enter) to open the whole chart. **更多榜单** under them opens the rest as covers (说唱榜, 电音榜, ACG 榜, 欧美热歌榜, the regional charts …), and stays open when you come back from one. On a chart's page every song shows its place (1, 2, 3 …, the top three in the accent colour), and keeps it when you sort or search the chart. Play-count badges only show when there is a real count.

  ![排行榜 in 为你推荐 with 更多榜单 open (left) and a chart's page (right)](docs/media/charts.jpg)
- **我的歌单 starts with six small tiles**, three to a row: 我的云盘, 听歌排行 (最近一周, 所有时间), 收藏的专辑, 关注的歌手 and 我的播客, so your own playlists begin right under them. From the keyboard ←/→ move along a row and ↑/↓ a row up or down.
- **Covers work with the arrow keys.** In any grid or row of covers (推荐歌单, 歌单广场, 更多榜单, an artist's albums, the cover rows in search) ←/→ move along a row, ↑/↓ a row up or down and Home/End to the ends; Enter opens. On a cover ↑/↓ never change the volume.
- **听歌排行** at the top of 我的歌单: the songs you played most in the last week or of all time, opened like a playlist (play all, shuffle, search, sort), with each song's place (1, 2, 3 …) and how many times you played it. If the ranking is private in NetEase's settings, it says so.

  ![听歌排行: the tiles at the top of 我的歌单 (left) and all time (right)](docs/media/listening-ranking.jpg)
- **最近播放 across devices.** Once logged in, 最近播放 also lists what the account played elsewhere (NetEase's own record, `/record/recent/song`), merged with this computer's plays, newest first, each song once; songs last played on a phone carry a small iPhone / Android tag. 清除 (it asks once more in place) and 从最近播放中删除 in the song menu hide plays up to that moment; NetEase's record itself is not changed, so anything played later shows again (`app/history.js`).
- **接力.** Open Nebula after listening on your phone and it offers 「刚才在 iPhone 上听「…」 · 接着听」 for a few seconds: one press plays that song here, ahead of what was queued on this computer. Only when the phone played after this computer last did, within the last 6 hours, and once per play.

- **本地音乐.** Drop songs from the computer onto the window (or 本地文件… in the queue) and they play next, with the visuals, crossfades and everything else. Title, artist, album and cover come from the file's own tags (ID3 in MP3, Vorbis comments in FLAC; old GBK-encoded Chinese tags read correctly), or from a name like `周杰伦 - 晴天.mp3`. A `.lrc` with the same name dropped along with it (UTF-8 or GBK), or timed lyrics inside the tags, scroll like NetEase lyrics. Files are not copied: they stay for this session only, so they are left out of 最近播放 and the queue restored at the next start. ♥, comments and the NetEase song menu items don't apply to them (`app/local-files.js`).

- **听歌打卡.** Songs you really listen to in Nebula count on NetEase too: 听歌排行, 每日推荐 and 私人FM learn from them as they do from the official app. A song counts once at least half of it has been heard (30 s minimum, 4 min at most); seeking past the middle or skipping early adds nothing, and replaying a part counts as heard. Logged-in only; 同步听歌记录 in the account menu turns it off (`app/scrobble.js`).


- **我的云盘** in 我的歌单: the songs you uploaded to NetEase's cloud drive (often the ones NetEase has no rights to), opened like a playlist. Uploads NetEase couldn't match keep their own tags, or the file name. The row only shows when the drive has songs.
- **收藏的专辑 and 关注的歌手** in 我的歌单 (two of the tiles at the top): everything the 收藏 / 关注 pills on album and artist pages follow, as a page of covers. A cover opens the album or the artist, and back returns to the same cover (or the one now in its place, if you just let it go).
- **我的播客** in the same section: the podcasts (电台) you subscribed to in NetEase. A podcast opens like a playlist with its episodes, newest first (up to 1000), each marked with when it came out (今天, 昨天, 12月1日), with 订阅 / 已订阅 at the top and a find box for an episode. Search finds podcasts too: a 播客 row of covers above the songs, opening the same episode page. 为你推荐 has a 推荐播客 row under 排行榜 too (NetEase's picks for you, asked once a day). An episode has no lyrics, so the lyric panel shows its notes (节目简介) instead, and they scroll. Episodes keep a playback speed of their own: set 1.5× while an episode plays and songs stay at their speed (both are remembered).
- **我的歌单 in two groups**, as in NetEase's app: 创建的歌单 (我喜欢的音乐 first) and 收藏的歌单. With more than 10 playlists a box finds one by name as you type (every word, case and full-width letters ignored); ↓ goes to the first match, Enter opens it, Esc clears. The groups also show when NetEase is unreachable (the saved list now remembers who made each playlist). **Right-click a playlist** there (or press the ContextMenu key / Shift+F10 on it) to 播放 it, put it 下一首播放 or 加入队列 without opening it (with 撤销), or 复制歌单链接; your own also offer 重命名… and 删除歌单…, ones you follow 取消收藏.

  ![我的歌单: the find box and the two groups](docs/media/playlist-groups.jpg)

- **Playlist pages say whose they are.** Under the title of a NetEase playlist: who made it (left out for your own), how often it was played, up to three tags, and its description in two lines with 展开, all from what the playlist list already brought (no extra request).
- **Album pages number their tracks.** Every row of an album would show the same cover, which is already in the header, so the track number stands there instead (1, 2, 3 …; hover says which CD on a multi-disc album) and stays with the song when you sort or search.
- **歌手 page.** An artist (from search, or 歌手 in the song menu) opens with tabs: 热门 (NetEase's top 50), 全部 (every song, newest first, loaded 200 at a time with the first page showing at once; up to 2000, kept while you switch tabs), and 专辑 with every album's cover, year and song count. An album opens in the same browser, and its back arrow returns to the artist's albums. An album page shows its year next to the song count, its artists (each opens their page, and back from there returns to the album), the release date, label and kind (EP, Live…), and NetEase's description in two lines with 展开 for the rest. An artist page starts with the artist's bio the same way (`/artist/desc`). When logged in, 关注 on an artist and 收藏 on an album follow them on the NetEase account (the same as in the phone app); the pill shows the account's current state (`app/follows.js`). A third tab, 相似歌手, shows NetEase's similar artists as round portraits that open their own pages (needs a NetEase login). Arrow keys switch the tabs.

  ![歌手 page: 热门 50 首 (left) and 专辑 (right)](docs/media/artist-page.jpg)
- **心动模式.** The pink heart next to the title of 我喜欢的音乐 starts NetEase's 心动模式: from one of your liked songs (the one playing, if it is liked), a queue that mixes your liked songs with similar new ones, marked 心动推荐. If NetEase can't make one, it shuffles your liked songs instead.

  ![心动模式 button](docs/media/heartbeat-mode.jpg)
- **Controls outside the window** (desktop app). Right-click Nebula in the macOS Dock for what's playing, 播放/暂停, 下一首, 上一首 and 桌面歌词; on Windows the same three buttons sit under the taskbar thumbnail. They follow the player (暂停 while playing, greyed out with no song).
- **热评.** The speech-bubble button in the dock (or `C`) opens what people wrote under the song that is playing, with the comment each one replied to. 热门 (most liked) and 最新 (newest) switch at the top, and 加载更多 at the bottom reads on, 20 at a time. The heart next to each comment likes it on your NetEase account (press again to take it back); if NetEase refuses, it goes back and says why. Logged in, a box at the bottom posts your own comment (Enter posts, Shift+Enter for a new line, 140 characters), 回复 under a comment answers it, and 删除 (pressed twice) takes back one of yours. It follows the song as it changes. (Screenshot: sample comments from a test server.) A comment that others answered shows **N 条回复**: it opens the replies right under it (20 at a time, 更多回复 for the rest, 收起回复 to fold them), each with who it answered; you can answer or delete your own there too.

  ![热评 panel](docs/media/comments.jpg)
- **音效.** The `1×` popover also holds a five-band equaliser with eight presets (原声, 低音增强, 人声, 流行, 摇滚, 电子, 原木, 轻柔) and a live curve of what each one does (hover to preview). The bands are Web Audio biquads on the output path, after the analysers, so the visuals keep following the music itself; boosts come with matching headroom so loud songs do not clip, and switching glides instead of clicking. The curve is computed in `app/equalizer.js` with the same formulas Chrome's filters use (checked against `getFrequencyResponse`). A dot on `1×` shows a preset is on; it is remembered. **微调** opens five sliders (±12 dB, half-dB steps; double-click one to zero it): moving one turns the sound into **自定义**, starting from the preset you were on, and 自定义 stays one click away after trying other presets. The curve widens past ±7 dB when a band does.

  ![音效](docs/media/equalizer.png)
- **System media controls.** Media keys, AirPods, macOS Now Playing / Control Center and the Windows media overlay can play, pause, skip, drag the progress bar and jump ⏪ / ⏩ (10 s, or whatever the system asks for). The system progress bar stays in step after seeks, speed changes and pauses.
- **音质.** The same popover chooses the level asked for first: 极高 (320k, the default), 无损 (FLAC) or Hi-Res. 无损 and Hi-Res need a NetEase 黑胶 VIP; without one NetEase sends 320k instead, and the badge by the time always shows what actually arrived. A change applies from the next song.
- **音量均衡.** On by default, in the same popover. NetEase measures each song's loudness (a ReplayGain-style `gain`); songs mastered louder than the reference (-8 dB) are turned down to it, by at most 12 dB, so a playlist of old and new masters plays at an even level. Quiet songs are never boosted, and songs NetEase hasn't measured play as they are. Turning it off takes effect at once.

  ![音质 in the speed popover](docs/media/audio-quality.jpg)

- **输出.** When more than one output is plugged in (speakers, AirPods, a display), the `1×` popover lists them: pick one and Nebula plays there without changing the system's sound setting. The choice is remembered; if the device goes away, music carries on through the system output and returns to the device when it is back. 跟随系统 (the default) follows whatever macOS or Windows uses. Device names come from `app/output-device.js`.
- A custom 3D visualiser with user-tunable rhythm and motion controls.
- In 流光 mode the lyrics are the centre-piece: centred and large, tinted with the cover's colours, drifting slowly with the flow, the sung line lifting on each kick. In every mode the lyrics carry a little of the cover's colour.
- One set of interaction rules: every control answers a press in about a tenth of a second, popovers grow from where they were asked for, tab highlights slide, song titles change softly, and all of it switches off under reduced motion.
- Colour character: the cover's colours also set the scene's manner (red turns faster with sharper spikes, blue breathes slower and deeper, yellow and orange throw more sparks, pink glows wider), following published colour–emotion findings; see `app/colour-character.js`.
- Beat-driven light is rate-limited to three flashes per second (WCAG 2.3.1); movement is not limited.
- A quiet interface around the scene: one type scale, three zones with one job each (library sheet, lyrics on the scene, transport dock; the cover and title appear once, in the dock), equal-sized icon buttons and a single solid play button.
- Session-cookie redaction before request or response data reaches logs.
- Packaged builds ask the GitHub API once per start whether a newer release exists and show a notice linking to the download page; nothing is downloaded or installed automatically.
- Electron web security remains enabled, and the companion API binds only to
  `127.0.0.1` instead of the local network.
- `electron-builder` packaging for Apple silicon and Intel macOS targets.

## How it works

- `main.js` is the Electron main process. On launch it spawns a local instance of the [NeteaseCloudMusicApi](https://github.com/Binaryify/NeteaseCloudMusicApi) (an unofficial NetEase Cloud Music API wrapper) on `127.0.0.1:3000` (or on a free port when another program already uses 3000; the window is told which), waits for it to become ready, then opens the app window.
- `app/index.html` is the renderer — the player UI, built with Three.js/WebGL for the 3D visuals.
- API request/response logs are sanitized before being printed (cookies redacted) since NetEase session cookies can appear in query strings.

## How the visuals follow the music

The analysis lives in [`app/audio-analysis.js`](app/audio-analysis.js) and is
unit-tested in `test/audio-analysis.test.mjs`.

- **Bands in Hz.** `AnalyserNode` bins are spaced linearly from 0 Hz to half the
  sample rate, so each bin is `sampleRate / fftSize` wide (about 23 Hz at
  48 kHz with `fftSize` 2048). Bands are set in Hz: kick 40–150, bass 20–250,
  mid 250–2000, high 2000–6000, air 6000–16000.
- **Beats from the kick band only.** A beat is a jump in spectral flux (the sum
  of positive frame-to-frame increases in the spectrum) in the 40–150 Hz band,
  above an adaptive threshold. It is read from a second analyser with
  `smoothingTimeConstant = 0`, because the default 0.8 averaging blurs attacks.
- **One swell per kick.** Each beat pushes the ball outward and lets it ease
  back, settling just before the next expected beat at the measured tempo.
- **Latency compensation.** Features are delayed by
  `AudioContext.outputLatency + baseLatency`, plus the 同步微调 (sync) slider,
  so movement lines up with what you hear on Bluetooth headphones too.
- **Real bloom.** A half-resolution copy of the scene feeds Three.js
  `UnrealBloomPass`; only the glow is added over the normally rendered frame,
  so colours stay exactly as designed. Glow strength follows the bass and kicks
  (辉光强度 slider; 0 turns it off on slower Macs).

  ![Before and after bloom](docs/media/bloom-before-after.png)
- **Immersive lyrics.** Word-timed NetEase lyrics (`/lyric/new`, YRC) fill
  left to right as each word is sung; songs with only line timing (LRC) sweep
  the whole line. Lines move with a staggered spring, fade and blur with
  distance from the sung line, show translations, and long instrumental gaps
  get three breathing dots. Scroll to browse; it eases back after a pause.
  Parsing and timing live in [`app/lyrics.js`](app/lyrics.js) with tests.

  ![Lyrics before and after](docs/media/lyrics-before-after.png)
- **Album-art colours.** The cover is clustered with k-means
  ([`app/palette.js`](app/palette.js)) into a main and a second colour, so an
  orange-on-blue cover gives orange and blue rather than their purple
  average. Orb lines take the main colour; the core, rings, comets and glow
  take the second, easing over instead of snapping. Particles and the nebula
  keep their fixed muted purple.
- **Soft pause.** 暂停 fades the song out over 0.18 s and 继续 brings it back over 0.3 s (button, Space, the FM card, media keys), so there is no click at the cut. Pressing again mid-fade turns it straight round; during a blend between two songs it pauses at once, as before.
- **Song transitions.** On a new song the orb inhales, then blooms in the new
  colours.

  ![Song change: inhale, then bloom in new colours](docs/media/song-transition.png)
- **Immersive mode** (`F`, the corner button, or double-click the planet;
  `Esc` to leave). Panels slide away, the window goes full screen, the camera
  eases into a slow wider orbit, and the sung line is shown large with its
  translation and the next line. Moving the mouse brings the controls back.

  ![Immersive mode](docs/media/immersive-mode.png)
- **Spectrum ring and beat sparks.** 96 glowing bars circle the orb, mirrored
  left/right with bass at the bottom and treble at the top (48 log-spaced
  bands, so the bass is not crammed into one bar). Strong kicks throw a burst
  of sparks off the orb surface. Both follow the cover colours and have their
  own sliders (频谱光环, 鼓点火花; 0 turns them off).

  ![Spectrum ring](docs/media/spectrum-ring.png)
- **Rhythm engine.** Besides the kick, snares/claps (1.8–5 kHz, minus part of
  the hat band so cymbals don't count) and hi-hats (8–15 kHz) are detected
  separately, and a beat clock (`TempoTracker`) estimates tempo and phase with
  a phase-locked loop. Kick → swell, glow and sparks; snare → the ring flashes
  and the glow lifts; hats → a faint glow lift; every beat on the grid → a
  soft glow pulse, even through bars where the kick drops out. The tuner
  shows the detected BPM; 节奏联动 scales it (0 = off). On the 118 BPM lab
  track through real Web Audio: 117.9 BPM, 17/17 snares on beats 2 and 4 with
  no false hits, 67 hats for 67 eighth notes.

  ![Rhythm: metronome swing and snare accents](docs/media/rhythm-sequence.png)
- **Easier to use.** The tuner is grouped (节奏 / 星球 / 光效 / 镜头与环境)
  with 柔和 / 标准 / 燃 presets, a hint on each name and double-click to reset
  one slider. Press `?` for a keyboard-shortcut sheet (`S` 随机播放 and `O` 循环模式 among them); a one-time hint
  mentions `F` and `?`. If the music service isn't reachable the list says so
  and retries, then offers a 重试 button. A badge next to the time shows the
  quality you actually got (极高 / 标准 / 普通 / 试听). Icon buttons have
  accessible names for VoiceOver, and VoiceOver says which song is playing
  when it changes (also when one song runs into the next; skipping fast says
  only the last).

  ![Tuner, shortcuts and connection state](docs/media/ux-tuner-shortcuts-service.png)
- **Calm motion.** One rule: only the kick and bass move the orb. It turns
  steadily (rolling a little further on each kick, always the same way),
  breathes gently and swells once on each kick, with its surface relief
  swelling at the same moment; the rings, comets and halo swell with it.
  Snares, hats, mids, highs and the beat grid change light (glow, ring flash)
  but never shape or position, and the camera only drifts slowly. Top: before
  (11 motion sources); bottom: after.
- **Visible pulse.** Measured on five real songs at 60 fps, the first calm
  version only changed the orb's size by about 5% per beat, which read as a
  still ball. The orb now rests at 0.96 while music plays and swells about
  10% per beat (soft ceiling under the 1.12 cap), and a fast bass-note pulse
  keeps it moving with the bass line between kicks.

  ![Orb size over 5 s of a real song: before vs after](docs/media/motion-presence.png)
- **动漫 mode.** A third visual mode (视觉模式 → 动漫) puts your own anime
  picture in the centre instead of the orb: an image, GIF or short mp4/webm
  loop, chosen with a click or dragged onto the window, and kept locally in
  IndexedDB for next time (换图 swaps it). It follows the same motion rule as
  the orb: it swells on each kick (up to +8%), floats slowly, and snares, hats
  and the beat grid only brighten it. Its edges are feathered, a blurred copy
  of the picture is its glow, petals drift past and gust on kicks, and a video
  loop plays only while the music does. (The test picture below is an
  original drawing.)

  ![动漫 mode](docs/media/anime-mode.jpg)
- **Count-in (full screen).** In immersive mode, 3-2-1 appears just before
  singing starts (after the intro or any gap of 6 s or more); the edges darken
  a little, the camera moves in, and the first line arrives with a soft bloom.
- **The screen stays on in full screen.** While a song plays in full screen the display does not dim or sleep (a screen wake lock, `app/screen-awake.js`). It is given back when you pause, leave full screen or hide the window, so a paused Nebula never keeps the screen awake.
- **Speed.** The `1×` button (or `[` / `]`, `\` to reset) plays at 0.75× to
  1.5×. Visuals, beat clock and lyrics follow by themselves because they read
  the speed-changed audio; the orb's own drift slows or quickens too. "音调跟着
  速度变" switches between keeping the pitch and tape-style pitch change.
- **Songs start faster.** NetEase quality levels are requested at the same
  time instead of one after another (each refused level used to cost about
  1.3 s), audio no longer waits for lyrics or cover details, the next song in
  the queue and any song you hover are fetched ahead, and clicking another
  song while one is loading switches straight to it.
- **One world.** Sky, distance haze, hills and drifting dust take the orb's
  colour (blended part-way from the old fixed purple), and a soft haze behind
  the orb breathes with the bass and kick.
- **Pronunciation line.** When NetEase has a romanisation for a song (for
  example romaji for Japanese), it is shown under each lyric line and in full
  screen, alongside the translation. `R` turns it on or off.
- **睡眠定时 fades you out.** The moon button stops playback after 15 / 30 / 45 / 60
  minutes or at the end of this song (本曲). In the last minute (the last 20 s
  of the song with 本曲) the music gets quieter evenly, down 40 dB, before it
  stops, instead of cutting off. The volume slider keeps your own setting, and
  turning the timer off brings the volume straight back (`app/sleep-timer.js`).
- **即将播放.** In a song's last seconds (a little before the blend starts), a
  small note above the controls names the next song and its artists, also for
  screen readers. Not before an album's next track (it follows on without a
  gap), on 单曲循环, during A-B 循环 or in 私人FM.
- **Songs overlap.** Two audio decks share one Web Audio graph. A few seconds
  before a song ends (节奏调节器 → 歌曲衔接, 0–12 s, default 5) the next one
  starts on the other deck and the two blend on equal-power curves, so the
  loudness stays level. At 0 there is no overlap and no silence either: the
  next song is buffered on the standby deck about 15 s ahead and starts as the
  last one ends. Picking another song by hand blends over 0.7 s instead of
  fading to silence first. Pausing during a blend stops both.
- **跳过结尾静音.** Many tracks end in long silence, or a "hidden track" after
  it. In a song's last 40 s, once the music has been silent for 3 s, the next
  song starts (a notice says why). The level is read before the volume, EQ and
  compressor, and the bar moves with the volume, so a quiet setting never cuts
  a quiet ending; muted, it never skips. Songs under a minute are left alone.
  节奏调节器 → 跳过结尾静音 turns it off (`app/tail-silence.js`).
- **长音频续播.** A track of 10 minutes or more (a podcast episode, a DJ mix) that you leave part-way starts where you left it the next time you play it, with a 从头播放 button in the note that says so. Its last 45 seconds count as finished. The 60 most recent places are kept for 60 days.
- **A-B 循环.** Press `A` to mark where a part starts, `A` again where it ends, and
  that part repeats (shown as a band on the progress bar) until you press `A` a third
  time, seek well past it, or change songs. For learning a riff or a line.
  An album played in order (track n, then n+1 from the same album and disc)
  joins without a blend, so live albums and run-on tracks stay seamless;
  shuffle and 私人FM still blend.
- **星系 and 极光.** Two more centre-pieces (视觉模式). 星系 is a spiral of
  9,000 stars that turns steadily and swells once per kick, with bass lighting
  the core, mids the arms and highs the rim. 极光 is four curtains of light
  whose folds drift slowly and rise once per kick, each mirrored faintly on
  still water below it (the same curtain, flipped and rippled). Both take their two colours
  from the cover, and both keep the orb's rule: kick and bass move things,
  everything else only changes light.

  ![星系 (left) and 极光 (right)](docs/media/galaxy-aurora.jpg)
- **黑胶.** A record turning where the orb sits, with the album cover as its
  label. It plays at 33⅓ rpm (times the playback speed), coasts to a stop on
  pause and spins up again on play, like a platter. As with the others, the kick
  moves it (a small swell) and everything else is light: the sheen across the
  grooves brightens with the snare, hats and highs, tinted by the cover. Dragging
  the stage gives it a push. A tonearm swings onto the lead-in when the music
  starts, creeps toward the label as the song plays and lifts off on pause.
  (`createVinyl` in `app/visual-modes.js`.)

  ![黑胶 (left) and in full screen (right)](docs/media/vinyl.jpg)
- **Modes blend.** Changing mode is never a cut: the orb draws into a point
  while the galaxy or aurora opens out (about 0.6 s), and the 流光 canvas and
  the 动漫 picture crossfade with the 3D scene.
- **Night sky.** The backdrop is a shader sky: a deep top-to-horizon gradient,
  a soft low band of light in the cover's main colour that breathes with the
  bass, and two faint, slowly drifting cloud layers in its second colour
  (dithered, so the dark gradient does not band). The old hill silhouettes are
  gone, and the blurred-cover wash is much quieter, so covers with mixed
  colours no longer turn the scene grey.
- **Two-tone everything.** The orb's lines flow from the cover's main colour
  into its second colour across a slowly turning diagonal; the galaxy runs
  warm-white heart → main colour → second colour at the rim over a soft
  luminous disc; the sky carries a wash of the second colour high on one side.
  Drifting dust is drawn as fine motes rather than blurry blobs.
- **Colour mixer.** Cover colours are not used raw (`app/colour-mixer.js`).
  Each hue gets the lightness that suits it (blue and violet are lifted,
  green and red are kept off full saturation); the second colour is chosen
  for contrast with the first, and skin tones count for little; highlights are
  a mix round the hue wheel for neighbouring colours and a pale tint of the
  main colour for contrasting ones; near-greyscale covers become pale, soft
  tones instead of brown.
- **On the beat (look-ahead).** The sound goes to the speakers 100 ms after it
  is analysed (a `DelayNode` on the output path), so the visuals know about a
  kick before it is heard. Reactions start 45 ms early and peak on the kick,
  instead of starting at the moment of detection and landing late. Lyrics use
  the heard position, so they stay where they were.
- **GIFs that dance in time.** In 动漫 mode an animated image (GIF, animated
  WebP/PNG) is decoded into frames and shown by the beat clock: one loop spans
  a whole number of beats (the count closest to its natural length) and
  restarts on a beat. Without a locked tempo it plays at its own speed; small
  pixel art is enlarged with crisp pixels.
- **Drag to spin, like water.** Dragging the orb (or the galaxy) does not turn
  it 1:1: its spin eases toward the pointer, it glides on after release, and
  the soft body leans against each change of speed, wobbles back and sends
  ripples over its surface (`app/fluid-drag.js`).
- **Count-in, quieter.** Each number lasts one beat of the song (1.2–2.4 s in
  all) and is drawn as a very large, soft numeral of light in the sky rather
  than a ring in front of the picture.
- **Tempo from the whole mix.** The beat period comes from the
  autocorrelation of the full-band onset strength over the last 10 s, scored
  at 1×, 2×, 3× and 4× each candidate lag so 4/3 and 3/2 mistakes lose. On
  five real songs the old estimate (gaps between detected kicks) wandered
  between 68 and 174 BPM inside one song; the new one held within 1 BPM of
  the listed tempo for four of them and at half-time for the fifth. Detected
  kicks now only set the phase of the grid.
- **A search that finds nothing** says what to try and offers six 热搜 words to go on from (click or Tab + Enter). It is not kept under 最近搜索.
- **Search finds artists and playlists too.** When the search is an artist's name (or an alias, or "artist + song"), that artist comes first with a ▶ for their top 50 songs; other artists whose name holds the search (周 → 周杰伦, 周深, 周华健…) sit in a 歌手 row with round pictures; matching albums (cover, artist, year) and playlists sit in sideways rows above the songs (hover one for ‹ › to page it with a mouse that only scrolls up and down); NetEase's loosely related album padding is left out. Both open in the playlist browser inside 搜索结果, and the back arrow returns to the results instantly (`app/search-extras.js`). The artist under the title in the dock is clickable too.

  ![Search: artist and playlists](docs/media/search-artist-playlists.jpg)
- **Search by a line of lyrics.** Type a phrase you remember (4+ Chinese characters, or 3+ words) and 歌词里有「…」 lists up to five songs that sing it, with the line under each. Spaces and punctuation don't matter. Playing one starts at that line.
- **Search results have covers.** Search uses `/cloudsearch`, which returns
  each song's album art and duration (`/search` stays as the fallback).
  **播放全部** next to the 单曲 heading queues every result, as on a playlist page.
- **Colour follows the cover.** The bottom-bar colour dots were removed: each
  song's cover already sets the orb, rings and accent colours, so a manual
  picker only fought it.

  ![Calm motion: before (top) and after (bottom)](docs/media/calm-motion.png)
- **One coherent picture.** Every effect takes its colour from the cover or the
  orb and fades with the music: the current cover, heavily blurred, washes the
  scene as a faint ambient light (crossfading between songs, dimming when
  paused); a barely-there film grain adds texture; the spectrum ring's bars
  fade towards their tips in a blend of the orb and cover colours and fade
  out when paused or quiet; sparks are fewer and gentler.

  ![Spectrum ring before (left) and softened (right)](docs/media/ambient-softened.png)
- **Adaptive quality.** Frame time is measured every second; below ~45 fps for
  3 s the bloom (then render) resolution steps down, and above ~57 fps for 12 s
  it steps back up.
- **Quiet when paused.** With the music paused and nobody touching the window, the scene is drawn at 30 fps (15 when the window is in the background) instead of every display frame (120 on ProMotion), which saves GPU and battery on a Mac left open. Moving the mouse, scrolling, a key or a mode change brings full rate back at once, and playing is always full rate (`app/frame-pacer.js`).
- **Frame-rate independent.** All smoothing and decay is scaled by frame time,
  so 60 Hz and 120 Hz displays look the same.

On a generated 120 BPM test track with off-beat vocal bursts, played through
real Web Audio analysers in Chrome, the previous detector fired 24 times
(10 on the vocals) and estimated 194 BPM; the new one fired 14 times, all on
kicks, at 120 BPM.

## Run locally

```bash
npm install
npm start
```

## Install on your own Mac

```bash
npm run install:mac
```

Builds Nebula and copies it to `~/Applications/Nebula.app` (a previous copy is
moved to the Trash). Open it from Launchpad or Spotlight.

## Build a distributable

```bash
npm run dist
```

This runs two steps:

1. `predist` stages a minimal, production-only copy of
   [NeteaseCloudMusicApi](https://github.com/Binaryify/NeteaseCloudMusicApi) into
   `api-staging/`, which `electron-builder` bundles into the app's
   `extraResources` as `api-runtime`.
2. `electron-builder --mac --dir` packages an **unpacked** `.app` (no installer)
   for both Apple silicon and Intel.

The built app appears under `dist/`:

```bash
open "dist/mac-arm64/Nebula.app"   # Apple silicon
open "dist/mac/Nebula.app"         # Intel
```

On first launch the app spawns the bundled NetEase API on `127.0.0.1:3000` (a free
port instead if something else already listens there),
waits for it to become ready, then opens the player window — no separate server
step is needed for the packaged build.

## Notes for reviewers

This is a personal-use project — it does not ship or host any music itself; it talks to NetEase's own (unofficial, community-reverse-engineered) API to play back a user's own accessible content.

The upstream API is unofficial and may change without notice. Users are
responsible for following the service's terms and local copyright rules.

## Verify

```bash
npm ci
node scripts/audit-gate.mjs
npm run check
npm test
```

GitHub Actions ([`ci.yml`](.github/workflows/ci.yml)) runs these installation,
high-severity dependency-audit, syntax and unit-test checks on every push and
pull request. The `node:test` suite covers the main-process helpers in
`lib/main-helpers.js`: cookie redaction in API logs, the allow-list that only
lets `http`/`https` links open in the system browser, and the API start-up
wait loop.

Two browser checks run after them, on the player itself:

```bash
npm ci --prefix tools/a11y && (cd tools/a11y && npx playwright install chromium)
node tools/a11y/check.mjs     # axe + keyboard, logged out (demo songs)
node tools/e2e/journeys.mjs   # everyday use, logged in against a NetEase stand-in
```

The journeys start [`tools/e2e/stub-api.mjs`](tools/e2e/stub-api.mjs), a small
local stand-in for the NetEase API with one account, its playlists, songs,
lyrics, search, comments, 每日推荐 and 私人 FM, and walk through the library, playing
a playlist, lyrics, the song menu, search, comments, the shortcut sheet,
play/pause, pausing a song that is still loading, editing the queue (and 撤销),
每日推荐 and 私人 FM. A step that does not happen, a page error or a console error
fails the run.

## Dependencies

The unofficial [NeteaseCloudMusicApi](https://github.com/Binaryify/NeteaseCloudMusicApi)
is pinned to `4.32.0` and staged at build time rather than listed as a runtime
dependency, so the bundled API is reproducible and does not shift when upstream
publishes a breaking change. The `predist` step also forces a
`music-metadata@13.0.5` override, the patched release, for that staging install
(the API loads it with a dynamic `import()` and only for cloud uploads). The root
dependency tree forces `brace-expansion@5.0.12`, `basic-ftp@6.2.6`, `tar@8.0.5`
and `minimatch@11.0.10` (for the vulnerable 7–11.0.7 range) to keep the patched
releases; `npm audit` reports no known vulnerabilities.

`scripts/audit-gate.mjs` fails CI on any high or critical advisory except the
reviewed exceptions recorded in that file. There are no exceptions today: the
earlier node-forge exception
([GHSA-86w9-cpqp-85rv](https://github.com/advisories/GHSA-86w9-cpqp-85rv)) was
removed once node-forge 1.4.4 shipped a fix.

## License

Licensed under the [Apache License 2.0](LICENSE).
