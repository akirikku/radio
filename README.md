# 茜 Akane Radio · 노을 Noeul

Web radio players styled like a 1980s stereo receiver. They show the current artist, song and album art.

**▶ Listen:** [akirikku.github.io/radio](https://akirikku.github.io/radio/) is a landing page for both radios
- **Japanese:** [akirikku.github.io/radio/japan](https://akirikku.github.io/radio/japan/) plays the [asia DREAM radio](https://asiadreamradio.com) stations, plus NHK Radio 1 news from Tokyo via [NHK WORLD-JAPAN](https://www3.nhk.or.jp/nhkworld/ja/)
- **Korean:** [akirikku.github.io/radio/korea](https://akirikku.github.io/radio/korea/) plays K-pop from [Big B Radio](https://bigbradio.net) and [LISTEN.moe](https://listen.moe), plus Korean news and talk on [KBS](https://www.kbs.co.kr) 1라디오, 한민족방송 and 2라디오, [MBC](https://www.imbc.com) 표준FM, [SBS](https://www.sbs.co.kr) 러브FM, [CBS](https://www.cbs.co.kr) 표준FM and [EBS](https://www.ebs.co.kr) FM. The broadcasters' own Korean commercials play as on air; nothing is inserted for overseas listeners.

## Shared player (`player/`)

All radios run on the same code, so a change there shows up in each:

- `player/radio.css`: the look
- `player/radio.js`: builds the receiver, plays the streams (plain or HLS), and fetches song info. It has a
  song-info source for each kind of station (`asiadream`, `nhk`, `centova`, `listenmoe`, `kbs`, `mbc`, `sbs`, `logo`), and looks
  up cover art on iTunes for songs that arrive without any. A station marked `cors: false` (its stream sends no
  CORS header) plays outside Web Audio, so its spectrum is animated rather than measured.

Each radio's `index.html` is a small config: its labels, FM band, fonts and default song-info source. A station
can name its own source in `stations.js`, which is how the Korean radio mixes three.

## Landing page (`index.html`)

A faceplate for each radio that links to it. Each one scans through its radio's presets, read from the same
`stations.js` the player uses, so it stays current when a station list changes.

## Japanese radio (`japan/`)

- `stations.md`: the station list (a name line, then the asia DREAM player page URL, or NHK WORLD's Japanese-language
  stream `masterpl.hls.nhkworld.jp/hls/r1/live/master.m3u8`)
- `resolve_stations.py`: scrapes each player page for its stream and now-playing endpoints and writes `japan/stations.js`
- `japan/index.html`: the config, in English and Japanese

NHK's domestic streams are blocked outside Japan, but NHK WORLD's Japanese service relays Radio 1 from Tokyo and is
open worldwide. NHK publishes the program on air rather than the song, so the display shows the program, its
segment and time slot from NHK's Tokyo program guide.

After editing `stations.md`, run `python3 resolve_stations.py`, then commit and push `japan/stations.js`.

## Korean radio (`korea/`)

- `stations-korea.md`: the station list (a name line, then the station's page). Three kinds are understood:
  `bigbradio.net/<channel>`, `listen.moe/kpop`, KBS (`onair.kbs.co.kr/...ch_code=<n>`), MBC
  (`miniwebapp.imbc.com/index?channel=sfm`), SBS (`sbs.co.kr/live/<code>`), EBS FM and CBS 98.1. A station's own
  commercials are fine; leave out ad platforms that insert ads for overseas listeners, such as laut.fm.
- `resolve_korea.py`: turns each page into stream and song-info settings and writes `korea/stations.js`
- `korea/index.html`: the config, in English and Korean

KBS, MBC and SBS stream links expire, so the player fetches a fresh one each time you tune in (MBC's link service
only answers JSONP). They publish the program on air rather than the song, so the display shows the program, host
and time slot. EBS and CBS have no program feed a browser may read, so they show their logo.

The 편성표 button (or <kbd>G</kbd>) opens a program guide under the radio for the station you're on: the next 24
hours from KBS's and MBC's published timetables, in your own time zone with Korea time alongside. Tap a program for
its description. For program stations the display's progress bar shows the time slot in your time zone too. A page
turns the guide on by setting `guideZone` (the broadcaster's time zone) in its config. LISTEN.moe shows each song in
Hangul with its romanization alongside.

After editing `stations-korea.md`, run `python3 resolve_korea.py`, then commit and push `korea/stations.js`.
