#!/usr/bin/env python3
"""Build Shanghai Metro network JSON from the Wikipedia station-list extract.

The extract is the rendered text of
https://zh.wikipedia.org/zh-hans/上海地铁车站列表
retrieved 2026-12-07. Distances are the 站间距 column (metres), which the
page compiles from design / environmental-assessment figures. They are not
an official fare-mileage table published by 申通地铁.

Stations that the same page marks 规划中 / 暂未开通 / 建设中 are omitted.
"""

from __future__ import annotations

import json
import re
import sys
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(
    "/agent/agent-tools/533522b0-dae3-4448-b32f-d0990afe8ca6.txt"
)
OUT = ROOT / "src" / "data" / "network.json"

# Lines included. fare_scope False = drawn on the map, excluded from the
# ordinary distance fare (沪发改价调〔2026〕58号).
LINE_META = {
    "1": {"name": "1号线", "color": "#E4002B", "fareScope": True},
    "2": {"name": "2号线", "color": "#97D700", "fareScope": True},
    "3": {"name": "3号线", "color": "#FFD100", "fareScope": True},
    "4": {"name": "4号线", "color": "#5F259F", "fareScope": True},
    "5": {"name": "5号线", "color": "#AC4FC6", "fareScope": True},
    "6": {"name": "6号线", "color": "#D9017A", "fareScope": True},
    "7": {"name": "7号线", "color": "#FF6900", "fareScope": True},
    "8": {"name": "8号线", "color": "#009FDF", "fareScope": True},
    "9": {"name": "9号线", "color": "#71C5E8", "fareScope": True},
    "10": {"name": "10号线", "color": "#C1A7E2", "fareScope": True},
    "11": {"name": "11号线", "color": "#76232F", "fareScope": True},
    "12": {"name": "12号线", "color": "#007B5F", "fareScope": True},
    "13": {"name": "13号线", "color": "#EF95CF", "fareScope": True},
    "14": {"name": "14号线", "color": "#827A04", "fareScope": True},
    "15": {"name": "15号线", "color": "#BBA786", "fareScope": True},
    "16": {"name": "16号线", "color": "#2CD5C4", "fareScope": True},
    "17": {"name": "17号线", "color": "#C09C83", "fareScope": True},
    "18": {"name": "18号线", "color": "#D6A461", "fareScope": True},
    "PJ": {"name": "浦江线", "color": "#999999", "fareScope": True},
    "MAG": {"name": "磁浮线", "color": "#009090", "fareScope": False},
    "AIR": {"name": "市域机场线", "color": "#312783", "fareScope": False},
}

HEADING_TO_LINE = {
    "1号线": "1",
    "2号线": "2",
    "3号线": "3",
    "4号线": "4",
    "5号线": "5",
    "6号线": "6",
    "7号线": "7",
    "8号线": "8",
    "9号线": "9",
    "10号线": "10",
    "11号线": "11",
    "12号线": "12",
    "13号线": "13",
    "14号线": "14",
    "15号线": "15",
    "16号线": "16",
    "17号线": "17",
    "18号线": "18",
    "浦江线": "PJ",
    "磁浮线": "MAG",
    "市域机场线": "AIR",
}

# Same display name, but the two lines do not connect. Charged continuously
# only after a future line opens (19号线 / 13号线西延伸). See DATA_SOURCES.md.
SPLIT_PAIRS = {
    "国家会展中心": {"2", "17"},
    "浦东南路": {"2", "14"},
}

# Not in passenger service. Keyword scan also drops 规划中 / 暂未 / 建设中.
MANUAL_CLOSED = {"上海东站"}

# Kunshan section of Line 11. Included in the graph; fare is estimated.
KUNSHAN = {"花桥", "光明路", "兆丰路"}

# 3/4 shared-track corridor (虹桥路—宝山路, inclusive).
SHARED_34 = {
    "虹桥路",
    "延安西路",
    "中山公园",
    "金沙江路",
    "曹杨路",
    "镇坪路",
    "中潭路",
    "上海火车站",
    "宝山路",
}

CLOSED_RE = re.compile(r"规划中|暂未开通|暂未启用|建设中")
YEAR_RE = re.compile(r"(?:19|20)\d{2}年")
NUM_RE = re.compile(r"-?\d+")


def station_id(name: str, line: str) -> str:
    if name in SPLIT_PAIRS and line in SPLIT_PAIRS[name]:
        return f"{name}@@{line}"
    if line == "MAG":
        return f"{name}@@磁浮"
    if line == "AIR":
        return f"{name}@@机场"
    return name


def display_name(name: str, line: str) -> str:
    if name in SPLIT_PAIRS and line in SPLIT_PAIRS[name]:
        return f"{name}（{LINE_META[line]['name']}）"
    if line == "MAG":
        return f"{name}（磁浮）"
    if line == "AIR":
        return f"{name}（市域机场线）"
    return name


def split_row(line: str) -> list[str]:
    raw = line.strip()
    if not raw.startswith("|"):
        return []
    parts = [c.strip() for c in raw.strip("|").split("|")]
    return parts


def parse_numbers(cell: str) -> list[int]:
    return [int(n) for n in NUM_RE.findall(cell or "")]


def section_lines(text: str) -> dict[str, str]:
    parts = re.split(r"\n(?=## )", text)
    found: dict[str, str] = {}
    for part in parts:
        m = re.match(r"##\s+(\S+)", part)
        if not m:
            continue
        title = m.group(1)
        # Drop parenthetical such as （建设中）
        title = re.sub(r"（.*?）", "", title)
        if title in HEADING_TO_LINE:
            found[HEADING_TO_LINE[title]] = part
    return found


def parse_line(line_id: str, body: str) -> list[dict]:
    rows = []
    header_idx: dict[str, int] | None = None
    phase_closed = False
    for raw in body.splitlines():
        cells = split_row(raw)
        if not cells:
            continue
        if all(set(c) <= set("-: ") or c == "" for c in cells):
            continue
        joined = " ".join(cells)
        if "站名" in joined or "车站名称" in joined:
            header_idx = {}
            phase_closed = False
            for i, c in enumerate(cells):
                if "站名" in c or "车站名称" in c:
                    header_idx["name"] = i
                elif "站间距" in c:
                    header_idx["gap"] = i
                elif "里程" in c:
                    header_idx["km"] = i
            continue
        if not header_idx or "name" not in header_idx:
            continue
        if len(cells) <= header_idx["name"]:
            continue
        name = cells[header_idx["name"]]
        name = re.sub(r"\s*注\d+\s*", "", name)
        name = re.sub(r"\s*\[注[^\]]*\]", "", name)
        name = name.strip()
        if not name or name in {"—", "-", "－"}:
            continue
        if not re.search(r"[\u4e00-\u9fff]", name):
            continue
        if len(name) > 20:
            continue
        gap_cell = cells[header_idx["gap"]] if "gap" in header_idx and header_idx["gap"] < len(cells) else ""
        km_cell = cells[header_idx["km"]] if "km" in header_idx and header_idx["km"] < len(cells) else ""
        rest = " ".join(cells)
        mileages = parse_numbers(km_cell)
        # Keep positive gaps only. A negative figure would be a reversed chainage.
        gaps = [g for g in parse_numbers(gap_cell) if g > 0]
        negative = any(m < 0 for m in mileages)
        own_closed = bool(CLOSED_RE.search(rest)) or name in MANUAL_CLOSED or negative
        has_year = bool(YEAR_RE.search(rest))
        if own_closed:
            phase_closed = True
            closed = True
        elif has_year:
            phase_closed = False
            closed = False
        else:
            closed = phase_closed
        # Operating mileage index ignores the negative chainage of unopened extensions.
        open_mileages = [m for m in mileages if m >= 0]
        pairs: list[tuple[int, int]] = []
        if not negative and gaps and open_mileages:
            if len(gaps) == len(open_mileages):
                pairs = list(zip(open_mileages, gaps))
            elif len(gaps) == 1 and len(open_mileages) == 2:
                nonzero = [m for m in open_mileages if m != 0]
                target = nonzero[-1] if nonzero else open_mileages[-1]
                pairs = [(target, gaps[0])]
            elif len(gaps) == 1 and len(open_mileages) == 1:
                pairs = [(open_mileages[0], gaps[0])]
        rows.append(
            {
                "name": name,
                "line": line_id,
                "closed": closed,
                "future": negative,
                "pairs": pairs,
                "mileages": open_mileages if not negative else [],
            }
        )
    return rows


def link_edges(stations: list[dict]) -> list[dict]:
    """Connect each (mileage, spacing) pair to the station at mileage-spacing.

    Unopened extensions use negative chainage and are omitted. Tolerance is
    120 m because a few Wikipedia rows (line 8/9 phase boundaries) disagree
    with the 站间距 column by about 40 m; the edge length kept is the 站间距.
    """
    usable = [st for st in stations if not st.get("future")]
    by_mileage: dict[int, list[int]] = defaultdict(list)
    for i, st in enumerate(usable):
        for m in st["mileages"]:
            by_mileage[m].append(i)

    edges = []
    seen = set()
    for i, st in enumerate(usable):
        for mileage, gap in st["pairs"]:
            if gap > 40000:
                # Not a real inter-station spacing (a whole-line figure leaked in).
                continue
            target = mileage - gap
            best: tuple[tuple[int, int], int] | None = None
            for delta in range(0, 121):
                signs = (0,) if delta == 0 else (1, -1)
                for sign in signs:
                    cand = target + sign * delta
                    for j in by_mileage.get(cand, []):
                        if j == i:
                            continue
                        # Prefer the nearest preceding row when several branches
                        # restart chainage at 0 (花桥 and 嘉定北, 航中路 and 虹桥火车站).
                        prev_rank = (i - j) if j < i else 10**9
                        score = (delta, prev_rank)
                        if best is None or score < best[0]:
                            best = (score, j)
            match_i = best[1] if best else None
            if match_i is None:
                # Extensions often point at a negative-chainage station. Silence those.
                if target >= -50:
                    print(
                        f"  WARN no predecessor {st['line']} {st['name']} m={mileage} gap={gap}",
                        file=sys.stderr,
                    )
                continue
            a = usable[match_i]
            key = (a["name"], st["name"], gap)
            if key in seen:
                continue
            seen.add(key)
            edges.append(
                {
                    "a": a["name"],
                    "b": st["name"],
                    "meters": gap,
                    "a_closed": a["closed"],
                    "b_closed": st["closed"],
                }
            )
    return edges


def contract_closed(stations: list[dict], edges: list[dict]) -> list[dict]:
    open_names = {s["name"] for s in stations if not s["closed"]}
    closed_names = {s["name"] for s in stations if s["closed"]}
    adj: dict[str, list[tuple[str, int]]] = defaultdict(list)
    for e in edges:
        adj[e["a"]].append((e["b"], e["meters"]))
        adj[e["b"]].append((e["a"], e["meters"]))

    # Repeatedly splice out closed stations.
    changed = True
    while changed:
        changed = False
        for name in list(closed_names):
            neigh = adj.get(name, [])
            # Unique neighbours
            uniq: dict[str, int] = {}
            for nb, dist in neigh:
                if nb == name:
                    continue
                uniq[nb] = min(uniq.get(nb, dist), dist) if nb in uniq else dist
            if len(uniq) == 2:
                (n1, d1), (n2, d2) = list(uniq.items())
                adj[n1] = [(b, d) for b, d in adj[n1] if b != name]
                adj[n2] = [(b, d) for b, d in adj[n2] if b != name]
                adj[n1].append((n2, d1 + d2))
                adj[n2].append((n1, d1 + d2))
                adj[name] = []
                closed_names.remove(name)
                changed = True
            elif len(uniq) <= 1:
                # Dangling future terminal: drop it.
                for nb in uniq:
                    adj[nb] = [(b, d) for b, d in adj[nb] if b != name]
                adj[name] = []
                closed_names.discard(name)
                changed = True

    result = []
    seen = set()
    for a, nbs in adj.items():
        if a not in open_names:
            continue
        for b, dist in nbs:
            if b not in open_names:
                continue
            key = tuple(sorted((a, b))) + (dist,)
            if key in seen:
                continue
            seen.add(key)
            result.append({"a": a, "b": b, "meters": dist, "line": stations[0]["line"] if stations else ""})
    # Fix line id properly
    line_id = stations[0]["line"] if stations else ""
    for e in result:
        e["line"] = line_id
    return result


def norm_name(name: str) -> str:
    return (
        name.replace("・", "·")
        .replace("･", "·")
        .replace("站", "")
        .strip()
    )


def load_coord_index() -> dict[str, dict]:
    """WGS-84 coordinates.

    Primary: OpenStreetMap via the Metro-Meet extract
    (NieeiM/Metro-Meet data/shanghai-metro.json, OSM relation snapshot, June 2026).
    Fallback: DAWN-ECNU Example_data 地铁站.geojson (CRS84).
    Overpass itself returned 502 on 2026-12-07, so the extract is the recorded source.
    """
    coords: dict[str, dict] = {}
    osm_path = Path("/tmp/sh-metro.json")
    if osm_path.exists():
        data = json.loads(osm_path.read_text(encoding="utf-8"))
        for st in data.get("stations", []):
            key = norm_name(st["name"])
            coords[key] = {
                "lat": st["lat"],
                "lng": st["lng"],
                "source": "openstreetmap-metro-meet-2026-06",
            }
    geo_path = Path("/agent/agent-tools/9d0c0f16-ded1-481e-81dc-5bac06dc4bec.txt")
    if geo_path.exists():
        raw = geo_path.read_text(encoding="utf-8")
        raw = raw[raw.find("{") :]
        geo = json.loads(raw)
        bucket: dict[str, list[tuple[float, float]]] = defaultdict(list)
        for feat in geo.get("features", []):
            props = feat.get("properties") or {}
            if props.get("mtype") != "地铁站":
                continue
            name = norm_name(str(props.get("name") or ""))
            if len(name) < 2:
                continue
            lng, lat = feat["geometry"]["coordinates"]
            bucket[name].append((lat, lng))
        for name, pts in bucket.items():
            if name in coords:
                continue
            lat = sum(p[0] for p in pts) / len(pts)
            lng = sum(p[1] for p in pts) / len(pts)
            coords[name] = {"lat": lat, "lng": lng, "source": "dawn-ecnu-geojson-crs84"}
    return coords


# Names that differ between the Wikipedia list and the coordinate extract.
ALIASES = {
    "蟠祥路·国家会计学院": ["蟠祥路·国家会计学院", "蟠祥路"],
    "浦东1号2号航站楼": ["浦东1号2号航站楼", "浦东国际机场", "浦东机场"],
    "一大会址·黄陂南路": ["一大会址·黄陂南路", "黄陂南路"],
    "一大会址·新天地": ["一大会址·新天地", "新天地"],
    "蓝天路": ["蓝天路", "东方路"],
}

# These two pairs do not interchange. OSM currently collapses each pair onto
# one node or keeps a stale name on the other alignment. Place them on the
# alignment each line actually follows. See docs/DATA_SOURCES.md.
SPLIT_COORDS = {
    "浦东南路@@2": {
        "lat": 31.238068,
        "lng": 121.509670,
        "source": "openstreetmap-node-pudongnanlu-on-line-2",
    },
    "浦东南路@@14": {
        "lat": 31.240598,
        "lng": 121.508314,
        "source": "openstreetmap-node-labelled-dongchanglu-on-line-14",
    },
}


def lookup_coord(name: str, osm: dict[str, dict]) -> dict | None:
    key = norm_name(name)
    if key in osm:
        return osm[key]
    for alt in ALIASES.get(name, []):
        alt_key = norm_name(alt)
        if alt_key in osm:
            return osm[alt_key]
    return None


def main() -> None:
    text = SOURCE.read_text(encoding="utf-8")
    sections = section_lines(text)
    missing = [k for k in LINE_META if k not in sections]
    if missing:
        raise SystemExit(f"missing sections: {missing}")

    raw_edges_by_line: dict[str, list[dict]] = {}
    open_stations: dict[str, dict] = {}

    for line_id, body in sections.items():
        rows = parse_line(line_id, body)
        edges = link_edges(rows)
        contracted = contract_closed(rows, edges)
        raw_edges_by_line[line_id] = contracted
        opened = [r for r in rows if not r["closed"]]
        closed = [r["name"] for r in rows if r["closed"]]
        print(f"{line_id}: rows {len(rows)} open {len(opened)} closed {closed} edges {len(contracted)}")
        for r in opened:
            sid = station_id(r["name"], line_id)
            rec = open_stations.get(sid)
            if rec is None:
                rec = {
                    "id": sid,
                    "name": display_name(r["name"], line_id),
                    "shortName": r["name"],
                    "lines": [],
                    "fareScope": LINE_META[line_id]["fareScope"],
                    "kunshan": r["name"] in KUNSHAN,
                    "split": sid != r["name"],
                }
                open_stations[sid] = rec
            if line_id not in rec["lines"]:
                rec["lines"].append(line_id)
            # A station is in fare scope if ANY fare-scope line serves the merged node.
            if LINE_META[line_id]["fareScope"]:
                rec["fareScope"] = True

    coords = load_coord_index()
    missing_coord = []
    for rec in open_stations.values():
        hit = SPLIT_COORDS.get(rec["id"]) or lookup_coord(rec["shortName"], coords)
        if hit:
            rec["lat"] = round(hit["lat"], 6)
            rec["lng"] = round(hit["lng"], 6)
            rec["coordSource"] = hit.get("source", "openstreetmap")
        else:
            rec["lat"] = None
            rec["lng"] = None
            rec["coordSource"] = None
            missing_coord.append(rec["id"])

    edges_out = []
    for line_id, edges in raw_edges_by_line.items():
        for e in edges:
            a = station_id(e["a"], line_id)
            b = station_id(e["b"], line_id)
            if a not in open_stations or b not in open_stations:
                print(" drop edge", line_id, e)
                continue
            shared = (
                line_id in {"3", "4"}
                and e["a"] in SHARED_34
                and e["b"] in SHARED_34
            )
            edges_out.append(
                {
                    "from": a,
                    "to": b,
                    "line": line_id,
                    "meters": e["meters"],
                    "sharedTrack": shared,
                }
            )

    # Merge parallel 3/4 shared edges that disagree by a few metres.
    merged = []
    bucket: dict[tuple, list] = defaultdict(list)
    for e in edges_out:
        if e["sharedTrack"]:
            key = tuple(sorted((e["from"], e["to"]))) + ("shared34",)
            bucket[key].append(e)
        else:
            merged.append(e)
    for key, group in bucket.items():
        meters = sorted({g["meters"] for g in group})
        chosen = min(meters)
        merged.append(
            {
                "from": group[0]["from"],
                "to": group[0]["to"],
                "line": "3/4",
                "lines": ["3", "4"],
                "meters": chosen,
                "meterVariants": meters,
                "sharedTrack": True,
            }
        )
    for e in merged:
        e.setdefault("lines", [e["line"]])

    network = {
        "meta": {
            "generatedFrom": "https://zh.wikipedia.org/zh-hans/上海地铁车站列表",
            "retrieved": "2026-12-07",
            "networkAsOf": "2025-12-27",
            "distanceBasis": "wikipedia-station-spacing-metres",
            "distanceIsOfficialFareMileage": False,
            "coordinateBasis": "openstreetmap-wgs84",
            "coordinateSource": "NieeiM/Metro-Meet data/shanghai-metro.json (OSM, June 2026); fallback DAWN-ECNU Example_data 地铁站.geojson (CRS84). Overpass returned HTTP 502 on 2026-12-07.",
            "fareDistanceRule": "shortest-path sum of inter-station spacings; fare does not depend on the displayed ride path",
            "missingCoordinates": missing_coord,
            "notes": [
                "站间距来自维基百科车站列表的「站间距（米）」列，页面写明参照站台全网图并汇编设计/环评资料。",
                "这不是申通地铁公布的计费里程表。用这些间距求最短路径后再套官方票价公式，结果是估算。",
                "坐标来自 OpenStreetMap subway station 节点（WGS-84）。高德底图需另做 GCJ-02 偏移。",
                "国家会展中心（2号线与17号线）和浦东南路（2号线与14号线）按维基百科说明不作连续计费换乘，拆成两个站。",
                "江杨南路、龙居路、平庄公路、浦东3号航站楼、上海东站未纳入运营站。",
                "磁浮线与市域机场线只在地图上显示，不进入普通票价图。",
            ],
        },
        "lines": [
            {"id": lid, **meta}
            for lid, meta in LINE_META.items()
        ],
        "stations": sorted(open_stations.values(), key=lambda s: s["id"]),
        "edges": merged,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(network, ensure_ascii=False, indent=2), encoding="utf-8")
    fare_stations = [s for s in network["stations"] if s["fareScope"]]
    print(f"stations {len(network['stations'])} fare {len(fare_stations)} edges {len(merged)}")
    print(f"missing coords {len(missing_coord)}: {missing_coord[:30]}")


if __name__ == "__main__":
    main()
