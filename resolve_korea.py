#!/usr/bin/env python3
"""Resolve stations-korea.md into korea/stations.js for the Korean player.

stations-korea.md holds blocks of "Station name" followed by the station's page. Each kind
of station is recognized by its page URL. Korean broadcasters' own commercials are welcome
(they're part of listening like a local); ad platforms that insert ads aimed at overseas
listeners, such as laut.fm, are left out.

  bigbradio.net/<channel>   Big B Radio, a nonprofit on Centova Cast. The page names the
                            Centova host; the stream and "now playing" call follow from it.
  listen.moe/kpop           LISTEN.moe, listener-funded. Its stream sends no CORS header, so
                            it plays outside Web Audio (cors: false); songs arrive over a
                            WebSocket.
  onair.kbs.co.kr/...ch_code=<n>
                            KBS. Its stream links are signed and expire, so the player
                            asks KBS for a fresh one each time; here we only keep the code.
  miniwebapp.imbc.com/index?channel=<sfm|mfm>
                            MBC. Signed links too, from a service the player reads as JSONP.
  sbs.co.kr/live/<code>     SBS. Signed links; SBS's on-air feed names the stream.
  ebs.co.kr/..., cbs.co.kr/...
                            EBS FM and CBS 98.1: fixed streams, no program feed a browser may
                            read, so the player shows their logo.

Run again whenever stations-korea.md changes:  python3 resolve_korea.py
"""
import json
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

from resolve_stations import parse_md

HERE = Path(__file__).resolve().parent
SRC = HERE / "stations-korea.md"
OUT = HERE / "korea" / "stations.js"


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    return urllib.request.urlopen(req, timeout=15).read().decode("utf-8", "replace")


def bigb(s, url):
    channel = url.path.strip("/").split("/")[-1]
    m = re.search(r"https://([a-z0-9.-]+\.dribbcast\.com)(?::\d+)?/system/streaminfo\.js", get(url.geturl()))
    if not m:
        raise ValueError("no Centova host on the page")
    host = m.group(1)
    rpc = f"https://{host}/rpc/{channel}/streaminfo.get"
    info = json.loads(get(rpc))["data"][0]
    return {
        "stream": f"https://{host}/proxy/{channel}?mp=/s",
        "source": "centova", "rpc": rpc, "tagline": info.get("title"),
    }


def listenmoe(s, url):
    channel = url.path.strip("/") or "jpop"  # listen.moe/ is J-pop, listen.moe/kpop is K-pop
    base = "https://listen.moe" + ("/kpop" if channel == "kpop" else "")
    return {
        "stream": f"{base}/fallback",  # MP3, which every browser plays (/stream is Ogg)
        "cors": False,
        "source": "listenmoe", "gateway": base.replace("https:", "wss:") + "/gateway_v2",
    }


def kbs(s, url):
    code = urllib.parse.parse_qs(url.query)["ch_code"][0]
    info = json.loads(get(f"https://cfpwwwapi.kbs.co.kr/api/v1/landing/live/channel_code/{code}"))
    if info.get("ret") != 0:
        raise ValueError(info.get("msg"))
    return {
        "stream": None, "source": "kbs", "kbs": code,
        "logo": info["channelMaster"].get("image_path_channel_logo"),
    }


MBC_SCHEDULE = {"sfm": "STFM", "mfm": "FM4U"}  # stream channel -> channel in MBC's timetable


def mbc(s, url):
    channel = urllib.parse.parse_qs(url.query)["channel"][0]
    if channel not in MBC_SCHEDULE:
        raise ValueError(f"unknown MBC channel {channel}")
    if ".m3u8" not in get(f"https://sminiplay.imbc.com/aacplay.ashx?agent=webapp&channel={channel}"):
        raise ValueError("MBC gave no stream link")
    return {
        "stream": None, "source": "mbc", "mbc": channel, "mbcSchedule": MBC_SCHEDULE[channel],
        "logo": "https://mini.imbc.com/v2/img/mbcradio_icon.png",
    }


def sbs(s, url):
    code = url.path.rstrip("/").split("/")[-1]  # sbs.co.kr/live/S08
    info = json.loads(get(f"https://apis.sbs.co.kr/play-api/1.0/onair/channel/{code}?v_type=2&platform=pcweb&protocol=hls&ssl=Y"))
    src = info["onair"]["source"]
    stream = f"{src['channel']}/{src['stream']}"
    if ".m3u8" not in get(f"https://apis.sbs.co.kr/play-api/1.0/livestream/{stream}?protocol=hls&ssl=Y"):
        raise ValueError("SBS gave no stream link")
    return {
        "stream": None, "source": "sbs", "sbs": code, "sbsStream": stream,
        "logo": "https://program-image.cloud.sbs.co.kr/og/2025/sbs_live.png",
    }


def fixed(stream, logo, tagline):
    """Stations with a fixed stream and no program feed that a browser may read."""
    def resolve(s, url):
        if "#EXTM3U" not in get(stream):
            raise ValueError("stream is down")
        return {"stream": stream, "source": "logo", "logo": logo, "tagline": tagline}
    return resolve


KINDS = {
    "bigbradio.net": bigb, "listen.moe": listenmoe, "onair.kbs.co.kr": kbs,
    "miniwebapp.imbc.com": mbc, "sbs.co.kr": sbs,
    # EBS's usual stream is its "visible radio" video; this is the audio-only one its Bandi app plays.
    "ebs.co.kr": fixed("https://ebsonair.ebs.co.kr/fmradiobandiaod/bandiappaac/playlist.m3u8",
                       "https://m.ebs.co.kr/common/img/ebs_logo.png", "교육방송 · 서울 104.5MHz"),
    "cbs.co.kr": fixed("https://m-aac.cbs.co.kr/mweb_cbs981/_definst_/cbs981.stream/playlist.m3u8",
                       "https://www.cbs.co.kr/data/cbs/upload/save/company/cbs16932936474782.png",
                       "기독교방송 · 서울 98.1MHz"),
}


def main():
    resolved = []
    for s in parse_md(SRC.read_text(encoding="utf-8")):
        url = urllib.parse.urlparse(s["page"])
        kind = KINDS.get(url.hostname.removeprefix("www."))
        try:
            if not kind:
                raise ValueError(f"don't know how to read {url.hostname}")
            r = {**s, **kind(s, url)}
            resolved.append(r)
            print(f"ok   {s['name']}: {r['source']} {r['stream'] or 'signed link, fetched on each tune'}")
        except Exception as e:  # keep going; one dead page shouldn't break the radio
            print(f"FAIL {s['name']}: {e}", file=sys.stderr)
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(
        "// Generated by resolve_korea.py from stations-korea.md. Do not edit by hand.\n"
        "window.STATIONS = " + json.dumps(resolved, ensure_ascii=False, indent=2) + ";\n",
        encoding="utf-8",
    )
    print(f"wrote {len(resolved)} stations to {OUT.relative_to(HERE)}")


if __name__ == "__main__":
    main()
