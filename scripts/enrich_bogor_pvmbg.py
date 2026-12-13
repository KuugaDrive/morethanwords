#!/usr/bin/env python3
"""
Memperkaya 812 sel grid Kabupaten Bogor (backend/app/data_bogor/bogor_grid.json)
dengan zonasi multi-bencana geologi resmi dari PVMBG Geospatial API:
    GET https://vsi.esdm.go.id/data/api/public/geohazard/my-location?lat=...&lng=...

Rate limit resmi: 60 req/detik (tanpa token). Skrip ini menggunakan konkurensi
terkendali (~12-15 req/detik) dengan retry otomatis agar sopan terhadap server PVMBG.
"""

import concurrent.futures
import json
import sys
import time
import urllib.error
import urllib.request
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "backend" / "app" / "data_bogor"
GRID_PATH = DATA_DIR / "bogor_grid.json"
SUMMARY_PATH = DATA_DIR / "bogor_summary.json"
API_URL = "https://vsi.esdm.go.id/data/api/public/geohazard/my-location"

GM_LEVEL_MAP = {
    "sangat rendah": 1,
    "rendah": 2,
    "menengah": 3,
    "tinggi": 4,
}


def parse_eq_level(kelas: str | None) -> int:
    if not kelas:
        return 0
    low = kelas.lower()
    if "tinggi" in low:
        return 3
    if "menengah" in low:
        return 2
    if "rendah" in low:
        return 1
    return 1


def parse_gm_level(unsur: str | None) -> int:
    if not unsur:
        return 0
    low = unsur.strip().lower()
    if low in GM_LEVEL_MAP:
        return GM_LEVEL_MAP[low]
    if "tinggi" in low or "rombakan" in low or "aliran" in low:
        return 4
    if "menengah" in low:
        return 3
    if "sangat rendah" in low:
        return 1
    if "rendah" in low:
        return 2
    return 1


def fetch_one(cell: dict) -> tuple[str, dict | None, str | None]:
    lat = cell["lat"]
    lon = cell["lon"]
    url = f"{API_URL}?lat={lat}&lng={lon}"
    for attempt in range(4):
        try:
            req = urllib.request.Request(
                url,
                headers={"Accept": "application/json", "User-Agent": "GeoCluster-ID/1.0"},
            )
            with urllib.request.urlopen(req, timeout=20) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            if payload.get("success") and isinstance(payload.get("data"), dict):
                return cell["id"], payload["data"], None
            return cell["id"], None, f"Unexpected payload: {payload}"
        except urllib.error.HTTPError as exc:
            if exc.code == 429 or exc.code >= 500:
                time.sleep(0.8 * (attempt + 1))
                continue
            return cell["id"], None, f"HTTP {exc.code}"
        except Exception as exc:
            time.sleep(0.5 * (attempt + 1))
            if attempt == 3:
                return cell["id"], None, str(exc)
    return cell["id"], None, "max retries exceeded"


def main() -> None:
    if not GRID_PATH.exists():
        print(f"ERROR: {GRID_PATH} tidak ditemukan.", file=sys.stderr)
        sys.exit(1)

    with GRID_PATH.open("r", encoding="utf-8") as f:
        grid_doc = json.load(f)
    cells = grid_doc.get("cells", [])
    total = len(cells)
    print(f"Memperkaya {total} sel grid Kab. Bogor dari PVMBG Geospatial API...")

    results: dict[str, dict] = {}
    errors: list[tuple[str, str]] = []
    t0 = time.time()

    # Batasi ke 8 worker agar throughput sekitar ~15-25 req/s (jauh di bawah batas 60 req/s)
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as executor:
        futures = [executor.submit(fetch_one, c) for c in cells]
        done_count = 0
        for fut in concurrent.futures.as_completed(futures):
            cid, data, err = fut.result()
            done_count += 1
            if data is not None:
                results[cid] = data
            else:
                errors.append((cid, err or "unknown"))
            if done_count % 100 == 0 or done_count == total:
                elapsed = time.time() - t0
                print(
                    f"  Progress: {done_count}/{total} "
                    f"({len(errors)} error) dalam {elapsed:.1f}s",
                    flush=True,
                )

    if errors:
        print(f"WARNING: {len(errors)} sel gagal diambil, contoh: {errors[:5]}")

    gm_counter: Counter[str] = Counter()
    volc_counter: Counter[str] = Counter()
    eq_counter: Counter[str] = Counter()
    tsunami_count = 0
    advisory_count = 0

    gm_pop: Counter[str] = Counter()
    volc_pop: Counter[str] = Counter()
    eq_pop: Counter[str] = Counter()
    gm_blds: Counter[str] = Counter()
    volc_blds: Counter[str] = Counter()

    for cell in cells:
        raw = results.get(cell["id"])
        if not raw:
            continue

        volc = raw.get("volcano") or None
        volc_adv = raw.get("volcano_advisory") or None
        gm = raw.get("ground_movement") or None
        eq = raw.get("earthquake") or None
        tsu = raw.get("tsunami") or None

        gm_label = (gm.get("unsur") or "").strip() if isinstance(gm, dict) else None
        gm_level = parse_gm_level(gm_label)

        volc_name = (volc.get("namobj") or "").strip() if isinstance(volc, dict) else None
        volc_krb = int(volc.get("indga") or 0) if isinstance(volc, dict) else 0
        volc_adv_label = (
            (volc_adv.get("namobj") or volc_adv.get("remark") or "").strip()[:120]
            if isinstance(volc_adv, dict)
            else None
        )

        eq_class = (eq.get("kelas") or "").strip() if isinstance(eq, dict) else None
        eq_level = parse_eq_level(eq_class)
        eq_krbid = str(eq.get("krbid") or "") if isinstance(eq, dict) else None

        tsu_label = (tsu.get("unsur") or "").strip() if isinstance(tsu, dict) else None

        cell["pvmbg_gm_label"] = gm_label or None
        cell["pvmbg_gm_level"] = gm_level
        cell["pvmbg_volcano_name"] = volc_name or None
        cell["pvmbg_volcano_krb"] = volc_krb
        cell["pvmbg_volcano_advisory"] = volc_adv_label or None
        cell["pvmbg_eq_class"] = eq_class or None
        cell["pvmbg_eq_level"] = eq_level
        cell["pvmbg_eq_krbid"] = eq_krbid or None
        cell["pvmbg_tsunami_label"] = tsu_label or None

        pop = int(cell.get("population") or 0)
        bld = int(cell.get("building_count") or 0)

        gm_key = gm_label or "Tidak Terpetakan"
        gm_counter[gm_key] += 1
        gm_pop[gm_key] += pop
        gm_blds[gm_key] += bld

        if volc_name and volc_krb > 0:
            vkey = f"{volc_name} (KRB {volc_krb})"
            volc_counter[vkey] += 1
            volc_pop[vkey] += pop
            volc_blds[vkey] += bld
        if volc_adv_label:
            advisory_count += 1

        eq_key = eq_class or "Tidak Terpetakan"
        eq_counter[eq_key] += 1
        eq_pop[eq_key] += pop

        if tsu_label:
            tsunami_count += 1

    enriched_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    grid_doc["pvmbg_enriched_at"] = enriched_at
    grid_doc["pvmbg_enriched_cells"] = len(results)

    with GRID_PATH.open("w", encoding="utf-8") as f:
        json.dump(grid_doc, f, ensure_ascii=False, separators=(",", ":"))

    # Update bogor_summary.json dengan ringkasan multi-hazard PVMBG
    if SUMMARY_PATH.exists():
        with SUMMARY_PATH.open("r", encoding="utf-8") as f:
            summary_doc = json.load(f)

        pvmbg_summary = {
            "enriched_at": enriched_at,
            "enriched_cells": len(results),
            "failed_cells": len(errors),
            "ground_movement": [
                {
                    "level_label": label,
                    "level_rank": parse_gm_level(label),
                    "cells": count,
                    "population": gm_pop[label],
                    "buildings": gm_blds[label],
                }
                for label, count in sorted(
                    gm_counter.items(),
                    key=lambda kv: parse_gm_level(kv[0]),
                    reverse=True,
                )
            ],
            "volcano_krb": [
                {
                    "label": label,
                    "cells": count,
                    "population": volc_pop[label],
                    "buildings": volc_blds[label],
                }
                for label, count in sorted(volc_counter.items())
            ],
            "volcano_advisory_cells": advisory_count,
            "earthquake_krb": [
                {
                    "kelas": label,
                    "level_rank": parse_eq_level(label),
                    "cells": count,
                    "population": eq_pop[label],
                }
                for label, count in sorted(
                    eq_counter.items(),
                    key=lambda kv: parse_eq_level(kv[0]),
                    reverse=True,
                )
            ],
            "tsunami_cells": tsunami_count,
        }
        summary_doc["pvmbg_geohazard"] = pvmbg_summary

        sources = summary_doc.get("sources") or []
        has_pvmbg_source = any(
            s.get("layer") == "Zonasi Multi-Bahaya Geologi" for s in sources
        )
        if not has_pvmbg_source:
            sources.append(
                {
                    "layer": "Zonasi Multi-Bahaya Geologi",
                    "source": "PVMBG / MAGMA Geospatial API (Gerakan Tanah, KRB Gunung Api, KRB Gempa)",
                    "file": "/api/public/geohazard/my-location & WMS Jabar_Zonasi",
                }
            )
            summary_doc["sources"] = sources

        with SUMMARY_PATH.open("w", encoding="utf-8") as f:
            json.dump(summary_doc, f, ensure_ascii=False, indent=2)

    print("\n=== RINGKASAN PVMBG MULTI-HAZARD KAB. BOGOR ===")
    print("Gerakan Tanah:", dict(gm_counter))
    print("Populasi per Gerakan Tanah:", dict(gm_pop))
    print("KRB Gunung Api:", dict(volc_counter))
    print("Populasi per KRB Gunung Api:", dict(volc_pop))
    print("KRB Gempabumi:", dict(eq_counter))
    print("Volcano advisory cells:", advisory_count, "| Tsunami cells:", tsunami_count)


if __name__ == "__main__":
    main()
