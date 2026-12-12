import fs from "fs";
import path from "path";
import readline from "readline";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const INPUT_DIR = path.join(ROOT_DIR, "data-maben");
const OUTPUT_DIR = path.join(ROOT_DIR, "backend", "app", "data_bogor");

// Grid ~2 km x 2 km (0.018 derajat ~= 2.0 km di lintang -6.5)
const GRID_STEP_DEG = 0.018;
const EARTH_RADIUS_KM = 6371.0088;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function round(val, decimals = 4) {
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

// Douglas-Peucker untuk menyederhanakan batas poligon agar ringan di Leaflet
function perpendicularDistance(pt, lineStart, lineEnd) {
  const [x, y] = pt;
  const [x1, y1] = lineStart;
  const [x2, y2] = lineEnd;
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) {
    return Math.hypot(x - x1, y - y1);
  }
  const t = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy);
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(x - projX, y - projY);
}

function simplifyDP(points, tolerance) {
  if (points.length <= 3) return points;
  let maxDist = 0;
  let index = 0;
  const end = points.length - 1;
  for (let i = 1; i < end; i++) {
    const d = perpendicularDistance(points[i], points[0], points[end]);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }
  if (maxDist > tolerance) {
    const left = simplifyDP(points.slice(0, index + 1), tolerance);
    const right = simplifyDP(points.slice(index), tolerance);
    return left.slice(0, -1).concat(right);
  }
  return [points[0], points[end]];
}

function simplifyRing(ring, tolerance) {
  const simplified = simplifyDP(ring, tolerance).map(([lon, lat]) => [
    round(lon, 5),
    round(lat, 5),
  ]);
  if (simplified.length < 4) return null;
  const first = simplified[0];
  const last = simplified[simplified.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    simplified.push([...first]);
  }
  return simplified;
}

function cellKeyFor(lat, lon) {
  const row = Math.floor(lat / GRID_STEP_DEG);
  const col = Math.floor(lon / GRID_STEP_DEG);
  return { row, col, key: `${row}:${col}` };
}

function ensureCell(gridMap, row, col) {
  const key = `${row}:${col}`;
  let cell = gridMap.get(key);
  if (!cell) {
    const south = row * GRID_STEP_DEG;
    const north = (row + 1) * GRID_STEP_DEG;
    const west = col * GRID_STEP_DEG;
    const east = (col + 1) * GRID_STEP_DEG;
    cell = {
      key,
      row,
      col,
      lat: round((south + north) / 2, 5),
      lon: round((west + east) / 2, 5),
      bounds: [round(south, 5), round(west, 5), round(north, 5), round(east, 5)],
      population: 0,
      pop_subcells: 0,
      building_count: 0,
      building_area_m2: 0,
      schools: 0,
      hospitals: 0,
      gov_offices: 0,
      other_facilities: 0,
      districtVotes: {},
    };
    gridMap.set(key, cell);
  }
  return cell;
}

async function processBoundary() {
  const filePath = path.join(INPUT_DIR, "KAB_Bogor.geojson");
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const feat = raw.features[0];
  const props = feat.properties || {};

  let minLat = Infinity,
    maxLat = -Infinity,
    minLon = Infinity,
    maxLon = -Infinity;

  const newPolygons = [];
  for (const polygon of feat.geometry.coordinates) {
    const newRings = [];
    for (const ring of polygon) {
      for (const [lon, lat] of ring) {
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
      }
      const simp = simplifyRing(ring, 0.0008);
      if (simp) newRings.push(simp);
    }
    if (newRings.length > 0) newPolygons.push(newRings);
  }

  const boundaryGeoJSON = {
    type: "FeatureCollection",
    name: "KAB_Bogor_Simplified",
    features: [
      {
        type: "Feature",
        properties: {
          name: props.NAMOBJ || "Bogor",
          kabupaten: props.WADMKK || "Bogor",
          provinsi: props.WADMPR || "Jawa Barat",
          kode_kab: props.KDPKAB || "32.01",
          luas_km2: round(Number(props.LUASWH || 2991.78), 2),
          source_metadata: props.METADATA || "TASWIL5000020221227KABKOTA",
        },
        geometry: {
          type: "MultiPolygon",
          coordinates: newPolygons,
        },
      },
    ],
  };

  fs.writeFileSync(
    path.join(OUTPUT_DIR, "bogor_boundary.geojson"),
    JSON.stringify(boundaryGeoJSON)
  );

  return {
    bbox: [round(minLat, 5), round(minLon, 5), round(maxLat, 5), round(maxLon, 5)],
    center: [round((minLat + maxLat) / 2, 5), round((minLon + maxLon) / 2, 5)],
    luas_km2: round(Number(props.LUASWH || 2991.78), 2),
    kode_kab: props.KDPKAB || "32.01",
    provinsi: props.WADMPR || "Jawa Barat",
  };
}

async function processFacilities(gridMap) {
  const filePath = path.join(INPUT_DIR, "Fasilitas_KAB_Bogor.geojson");
  const rl = readline.createInterface({
    input: fs.createReadStream(filePath, { encoding: "utf8" }),
    crlfDelay: Infinity,
  });

  const hospitals = [];
  const governments = [];
  const schools = [];
  const others = [];
  const districtAnchors = [];
  const districtCounts = {};

  for await (const line of rl) {
    const s = line.trim();
    if (!s.startsWith('{ "type": "Feature"') && !s.startsWith('{"type":"Feature"')) {
      continue;
    }
    const feat = JSON.parse(s.replace(/,$/, ""));
    const coords = feat.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;

    const lon = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const p = feat.properties || {};
    const name = (p.name || p["alt_name"] || "Tanpa Nama").trim();
    const district = (p["addr:district"] || "").trim() || null;
    const subdistrict = (p["addr:subdistrict"] || "").trim() || null;
    const operator = (p.operator || "").trim() || null;

    let category = "other";
    if (p.amenity === "hospital" || p.healthcare === "hospital") {
      category = "hospital";
    } else if (p.office === "government" || p.amenity === "townhall") {
      category = "government";
    } else if (p.amenity === "school" || p.education === "school") {
      category = "school";
    }

    const { row, col } = cellKeyFor(lat, lon);
    const cell = ensureCell(gridMap, row, col);

    if (category === "hospital") {
      cell.hospitals += 1;
      hospitals.push({
        id: p.id || `hosp-${hospitals.length + 1}`,
        name,
        category,
        lat: round(lat, 5),
        lon: round(lon, 5),
        district,
        subdistrict,
        operator,
      });
    } else if (category === "government") {
      cell.gov_offices += 1;
      governments.push({
        id: p.id || `gov-${governments.length + 1}`,
        name,
        category,
        lat: round(lat, 5),
        lon: round(lon, 5),
        district,
        subdistrict,
      });
    } else if (category === "school") {
      cell.schools += 1;
      schools.push({
        name,
        lat: round(lat, 5),
        lon: round(lon, 5),
        district,
      });
    } else {
      cell.other_facilities += 1;
      others.push({
        name,
        category: p.amenity || "facility",
        lat: round(lat, 5),
        lon: round(lon, 5),
        district,
      });
    }

    if (district) {
      cell.districtVotes[district] = (cell.districtVotes[district] || 0) + 1;
      districtCounts[district] = (districtCounts[district] || 0) + 1;
      districtAnchors.push({ lat, lon, district });
    }
  }

  // Isi district untuk RS & kantor pemerintah yang belum punya tag addr:district
  const fillDistrict = (items) => {
    for (const item of items) {
      if (item.district || districtAnchors.length === 0) continue;
      let bestDist = Infinity;
      let bestDistrict = null;
      for (const anchor of districtAnchors) {
        const d = (anchor.lat - item.lat) ** 2 + (anchor.lon - item.lon) ** 2;
        if (d < bestDist) {
          bestDist = d;
          bestDistrict = anchor.district;
        }
      }
      item.district = bestDistrict;
    }
  };
  fillDistrict(hospitals);
  fillDistrict(governments);

  const facilitiesPayload = {
    counts: {
      hospital: hospitals.length,
      government: governments.length,
      school: schools.length,
      other: others.length,
      total: hospitals.length + governments.length + schools.length + others.length,
    },
    hospitals,
    governments,
    schools,
  };

  fs.writeFileSync(
    path.join(OUTPUT_DIR, "bogor_facilities.json"),
    JSON.stringify(facilitiesPayload)
  );

  return {
    hospitals,
    governments,
    schools,
    others,
    districtAnchors,
    districtCounts,
  };
}

async function processPopulation(gridMap) {
  const filePath = path.join(INPUT_DIR, "Populasi_KAB_Bogor.geojson");
  const rl = readline.createInterface({
    input: fs.createReadStream(filePath, { encoding: "utf8" }),
    crlfDelay: Infinity,
  });

  let totalPop = 0;
  let totalFeatures = 0;

  for await (const line of rl) {
    const s = line.trim();
    if (!s.startsWith('{ "type": "Feature"') && !s.startsWith('{"type":"Feature"')) {
      continue;
    }
    const feat = JSON.parse(s.replace(/,$/, ""));
    const dn = Number(feat.properties?.DN ?? 0);
    const ring = feat.geometry?.coordinates?.[0]?.[0];
    if (!Array.isArray(ring) || ring.length === 0) continue;

    // Hitung centroid poligon grid kecil
    let sumLon = 0,
      sumLat = 0;
    const n = ring.length > 1 ? ring.length - 1 : ring.length;
    for (let i = 0; i < n; i++) {
      sumLon += ring[i][0];
      sumLat += ring[i][1];
    }
    const lon = sumLon / n;
    const lat = sumLat / n;

    const { row, col } = cellKeyFor(lat, lon);
    const cell = ensureCell(gridMap, row, col);
    cell.population += dn;
    cell.pop_subcells += 1;

    totalPop += dn;
    totalFeatures += 1;
  }

  return { totalPop, totalFeatures };
}

async function processBuildings(gridMap) {
  const filePath = path.join(INPUT_DIR, "Buildings_KAB_Bogor.geojson");
  const rl = readline.createInterface({
    input: fs.createReadStream(filePath, { encoding: "utf8" }),
    crlfDelay: Infinity,
  });

  let totalBuildings = 0;
  let totalAreaM2 = 0;

  // Regex cepat tanpa full JSON.parse untuk 588 ribu baris (jauh lebih cepat & hemat memori)
  const reLat = /"latitude":\s*"?(-?\d+(?:\.\d+)?)"?/;
  const reLon = /"longitude":\s*"?(-?\d+(?:\.\d+)?)"?/;
  const reArea = /"area_in_me":\s*"?(\d+(?:\.\d+)?)"?/;

  for await (const line of rl) {
    if (!line.includes('"latitude"')) continue;
    const mLat = reLat.exec(line);
    const mLon = reLon.exec(line);
    if (!mLat || !mLon) continue;

    const lat = Number(mLat[1]);
    const lon = Number(mLon[1]);
    const mArea = reArea.exec(line);
    const area = mArea ? Number(mArea[1]) : 0;

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const { row, col } = cellKeyFor(lat, lon);
    const cell = ensureCell(gridMap, row, col);
    cell.building_count += 1;
    cell.building_area_m2 += area;

    totalBuildings += 1;
    totalAreaM2 += area;
  }

  return { totalBuildings, totalAreaM2: round(totalAreaM2, 1) };
}

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const t0 = Date.now();

  console.log("1/4 Memproses batas administrasi KAB_Bogor.geojson...");
  const boundaryInfo = await processBoundary();

  const gridMap = new Map();

  console.log("2/4 Memproses fasilitas Fasilitas_KAB_Bogor.geojson...");
  const facInfo = await processFacilities(gridMap);

  console.log("3/4 Memproses populasi Populasi_KAB_Bogor.geojson...");
  const popInfo = await processPopulation(gridMap);

  console.log("4/4 Memproses bangunan Buildings_KAB_Bogor.geojson (588k fitur)...");
  const bldInfo = await processBuildings(gridMap);

  // Finalisasi grid: hitung jarak RS terdekat & label kecamatan dominan
  const cells = [];
  for (const cell of gridMap.values()) {
    const facilityCount =
      cell.schools + cell.hospitals + cell.gov_offices + cell.other_facilities;
    // Abaikan sel kosong total (tanpa populasi, bangunan, maupun fasilitas)
    if (cell.population <= 0 && cell.building_count <= 0 && facilityCount <= 0) {
      continue;
    }

    // Kecamatan dominan dari voting fasilitas dalam sel, atau fasilitas terdekat
    let district = null;
    const votes = Object.entries(cell.districtVotes);
    if (votes.length > 0) {
      votes.sort((a, b) => b[1] - a[1]);
      district = votes[0][0];
    } else if (facInfo.districtAnchors.length > 0) {
      let bestDist = Infinity;
      for (const anchor of facInfo.districtAnchors) {
        const d = (anchor.lat - cell.lat) ** 2 + (anchor.lon - cell.lon) ** 2;
        if (d < bestDist) {
          bestDist = d;
          district = anchor.district;
        }
      }
    }

    // RS terdekat (Haversine km)
    let nearestHospitalKm = null;
    let nearestHospitalName = null;
    for (const h of facInfo.hospitals) {
      const d = haversineKm(cell.lat, cell.lon, h.lat, h.lon);
      if (nearestHospitalKm === null || d < nearestHospitalKm) {
        nearestHospitalKm = d;
        nearestHospitalName = h.name;
      }
    }

    cells.push({
      id: `BGR-${cell.row}_${cell.col}`,
      lat: cell.lat,
      lon: cell.lon,
      bounds: cell.bounds,
      district: district || "Kabupaten Bogor",
      population: Math.round(cell.population),
      building_count: cell.building_count,
      building_area_m2: round(cell.building_area_m2, 1),
      schools: cell.schools,
      hospitals: cell.hospitals,
      gov_offices: cell.gov_offices,
      facilities_total: facilityCount,
      nearest_hospital_km:
        nearestHospitalKm !== null ? round(nearestHospitalKm, 2) : null,
      nearest_hospital_name: nearestHospitalName,
    });
  }

  // Urutkan agar deterministik
  cells.sort((a, b) => a.id.localeCompare(b.id));

  fs.writeFileSync(
    path.join(OUTPUT_DIR, "bogor_grid.json"),
    JSON.stringify({
      grid_step_deg: GRID_STEP_DEG,
      approx_cell_km: 2.0,
      cell_count: cells.length,
      cells,
    })
  );

  const summary = {
    region: "Kabupaten Bogor",
    province: boundaryInfo.provinsi,
    kode_kab: boundaryInfo.kode_kab,
    area_km2: boundaryInfo.luas_km2,
    bbox: boundaryInfo.bbox,
    center: boundaryInfo.center,
    grid_cell_count: cells.length,
    approx_cell_km: 2.0,
    totals: {
      population: Math.round(popInfo.totalPop),
      population_subcells: popInfo.totalFeatures,
      buildings: bldInfo.totalBuildings,
      building_area_m2: bldInfo.totalAreaM2,
      facilities_total:
        facInfo.hospitals.length +
        facInfo.governments.length +
        facInfo.schools.length +
        facInfo.others.length,
      hospitals: facInfo.hospitals.length,
      governments: facInfo.governments.length,
      schools: facInfo.schools.length,
      districts_identified: Object.keys(facInfo.districtCounts).length,
    },
    sources: [
      {
        layer: "Batas Administrasi",
        source: "BIG / Ina-Geoportal (TASWIL 1:50.000)",
        file: "KAB_Bogor.geojson",
      },
      {
        layer: "Sebaran Populasi",
        source: "Grid Kepadatan Penduduk Kab. Bogor (~93 m)",
        file: "Populasi_KAB_Bogor.geojson",
      },
      {
        layer: "Tapak Bangunan",
        source: "Google Open Buildings (Kab. Bogor)",
        file: "Buildings_KAB_Bogor.geojson",
      },
      {
        layer: "Fasilitas Publik",
        source: "OpenStreetMap & Disdik Jabar 2025",
        file: "Fasilitas_KAB_Bogor.geojson",
      },
    ],
    generated_at: new Date().toISOString(),
  };

  fs.writeFileSync(
    path.join(OUTPUT_DIR, "bogor_summary.json"),
    JSON.stringify(summary, null, 2)
  );

  const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
  console.log(`\nSelesai dalam ${elapsed} dtk!`);
  console.log("Ringkasan output:");
  console.log(JSON.stringify(summary.totals, null, 2));
  console.log("Grid cells aktif:", cells.length);

  for (const fname of [
    "bogor_boundary.geojson",
    "bogor_facilities.json",
    "bogor_grid.json",
    "bogor_summary.json",
  ]) {
    const sz = (fs.statSync(path.join(OUTPUT_DIR, fname)).size / 1024).toFixed(1);
    console.log(`  - ${fname}: ${sz} KB`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
