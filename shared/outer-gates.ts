// Exact outer-gate shop & building footprints surveyed from Google Maps Street View (Apr 2023 - Apr 2025).
// Strictly OUTSIDE the campus gates (1st Gate west wall at s = 6m, Main Gate across highway, 2nd Gate east Market Rd).
import type { Obstacle } from './collision.ts';
import type { Pt } from './map.ts';

export type OuterGateKind =
  // 1st Gate (West along Varsity Rd, starting right outside the 1st Gate white wall at s = 6m)
  | 'tawhid-homeo'
  | 'brick-market-1st'
  | 'shahjahan-bkash'
  | 'agrani-bank'
  | 'blue-corner-1st'
  | 'tea-stalls-1st'
  | 'khushi-krishi-bank'
  | 'turquoise-mobile-1st'
  // Main Gate (South across Dumki-Bauphal Highway & Muslim Para)
  | 'surokkha-hospital'
  | 'sundarban-courier'
  | 'gp-tea-stalls'
  | 'lime-house-main'
  | 'moazzem-hostel'
  | 'skyblue-house-main'
  // 2nd Gate / Pirtala Bazar (East along Market Rd & Bank Rd)
  | 'tea-tin-2nd'
  | 'zahir-telecom'
  | 'mehedi-medical'
  | 'pirtala-mosque'
  | 'union-parishad'
  | 'produce-market-2nd'
  | 'bashar-enterprise'
  | 'janata-pharmacy'
  | 'hawlader-photostat';

export interface OuterBuilding {
  kind: OuterGateKind;
  at: Pt;
  a: number; // local +z = front facade facing the road
  w: number; // width along road (local x)
  d: number; // depth back from road (local z)
  h: number; // roof height (for collision & camera)
}

/** Places a building along road segment [ax, az] -> [bx, bz] at distance `s`, offset `off` to side (`1` = right, `-1` = left), facing the road. */
function along(
  kind: OuterGateKind,
  ax: number, az: number, bx: number, bz: number,
  s: number, side: 1 | -1, off: number, w: number, d: number, h: number,
): OuterBuilding {
  const len = Math.hypot(bx - ax, bz - az);
  const dx = (bx - ax) / len, dz = (bz - az) / len;
  const nx = -dz * side, nz = dx * side;
  const cx = ax + dx * s + nx * (off + d / 2);
  const cz = az + dz * s + nz * (off + d / 2);
  return { kind, at: [+cx.toFixed(2), +cz.toFixed(2)], a: +Math.atan2(-nx, -nz).toFixed(3), w, d, h };
}

export const REPLACED_OUTER_BUILDING_IDS = new Set([
  'w367323762', // generic OSM "Market place" rectangle outside 1st Gate (replaced by exact Street View shops/banks)
  'w367339586', // generic OSM "Sikdar Restaurant" rectangle outside 1st Gate (replaced by exact Street View Krishi Bank/Khushi Market)
]);

export const OUTER_BUILDINGS: OuterBuilding[] = [
  // =========================================================================
  // 1. OUTSIDE 1ST GATE (Varsity Rd heading West from [-360.9, 55.1]; First Gate white wall sits at s = 6.0m)
  // =========================================================================
  // North side (side = 1): Tawhid Homeo right outside gate wall -> Exposed-Brick Market -> Shahjahan/bKash/DBBL -> Agrani Bank -> Blue Corner
  along('tawhid-homeo', -360.9, 55.1, -440, 47.3, 10.6, 1, 5.7, 6.4, 4.6, 3.4),
  along('brick-market-1st', -360.9, 55.1, -440, 47.3, 22.0, 1, 5.8, 16.0, 6.8, 6.9),
  along('shahjahan-bkash', -360.9, 55.1, -440, 47.3, 38.4, 1, 5.8, 16.4, 7.6, 9.7),
  along('agrani-bank', -360.9, 55.1, -440, 47.3, 54.4, 1, 5.9, 15.0, 7.6, 9.7),
  along('blue-corner-1st', -360.9, 55.1, -440, 47.3, 67.2, 1, 6.4, 9.6, 7.4, 9.8),

  // South side (side = -1): Gate-side Tea & Snack Stalls clear of Bus Garage -> Khushi Market / Krishi Bank ATM -> Turquoise Mobile
  along('tea-stalls-1st', -360.9, 55.1, -440, 47.3, 18.0, -1, 5.4, 9.6, 4.0, 3.2),
  along('khushi-krishi-bank', -360.9, 55.1, -440, 47.3, 32.6, -1, 5.8, 18.8, 7.6, 9.5),
  along('turquoise-mobile-1st', -360.9, 55.1, -440, 47.3, 48.2, -1, 5.8, 11.4, 6.6, 6.7),

  // =========================================================================
  // 2. OUTSIDE MAIN GATE (South across Dumki-Bauphal Highway & Muslim Para)
  // =========================================================================
  // SW along south side of Highway (facing NE toward highway & campus) — GP/Tea Stalls flush next to Sundarban & Surokkha Hospital!
  along('gp-tea-stalls', -285, 186.7, -221.7, 231.4, 21.0, 1, 7.2, 14.0, 4.6, 3.2),
  along('sundarban-courier', -285, 186.7, -221.7, 231.4, 32.4, 1, 7.2, 8.6, 5.2, 3.6),
  along('surokkha-hospital', -285, 186.7, -221.7, 231.4, 45.4, 1, 7.3, 17.0, 8.8, 10.8),

  // Set back behind grassy ditch directly South & SE of Main Gate (Muslim Para)
  { kind: 'lime-house-main', at: [-209.5, 258.5], a: 0.62, w: 10.5, d: 7.4, h: 6.6 },
  { kind: 'moazzem-hostel', at: [-180.5, 272.5], a: 0.56, w: 15.0, d: 8.4, h: 9.8 },
  { kind: 'skyblue-house-main', at: [-158.0, 281.0], a: 0.52, w: 10.0, d: 7.2, h: 6.6 },

  // =========================================================================
  // 3. OUTSIDE 2ND GATE / PIRTALA BAZAR (Market Rd [-28.4, 82] -> [47.6, 57.9])
  // =========================================================================
  // South side of Market Rd (side = 1): Hotel/Singara Tin Stall -> Zahir Telecom -> Mehedi Medical Hall (SW corner of T-junction)
  along('tea-tin-2nd', -28.4, 82.0, 47.6, 57.9, 14.0, 1, 5.8, 12.0, 6.4, 6.4),
  along('zahir-telecom', -28.4, 82.0, 47.6, 57.9, 31.0, 1, 5.8, 11.4, 5.6, 3.9),
  along('mehedi-medical', -28.4, 82.0, 47.6, 57.9, 49.5, 1, 5.8, 11.2, 6.2, 6.2),

  // North side of Market Rd (side = -1): Pirtala Bazar Jame Mosque -> Srirampur Union Parishad -> Open-Air Produce Market
  along('pirtala-mosque', -28.4, 82.0, 47.6, 57.9, 15.0, -1, 6.2, 13.0, 8.2, 6.8),
  along('union-parishad', -28.4, 82.0, 47.6, 57.9, 34.0, -1, 6.8, 12.0, 6.8, 4.4),
  along('produce-market-2nd', -28.4, 82.0, 47.6, 57.9, 53.0, -1, 6.0, 13.0, 6.0, 3.2),

  // SE Corner of T-junction (dry west side of N-S bazar road) & Bank Road (east side outside campus)
  along('bashar-enterprise', 47.6, 57.9, 49.0, 81.3, 12.0, 1, 5.6, 11.5, 7.2, 6.8),
  along('janata-pharmacy', -27.1, 91.5, -43.4, 262.4, 24.0, -1, 4.6, 9.5, 5.4, 3.8),
  along('hawlader-photostat', -27.1, 91.5, -43.4, 262.4, 38.0, -1, 4.6, 9.0, 5.2, 3.6),
];

/** Red-and-white Dumki highway welcome arch spanning Varsity Rd just west of 1st Gate bazaar. */
export const FIRST_GATE_ARCH = { at: [-428.5, 48.4] as Pt, a: -1.472 };

export function outerBuildingRing({ at: [x, z], a, w, d }: OuterBuilding): Pt[] {
  const c = Math.cos(a), s = Math.sin(a), hw = w / 2, hd = d / 2;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [x + c * u + s * v, z - s * u + c * v]);
}

/** True if a generic bazaar house at (x, z) falls under one of our Street-View-accurate outer buildings and should be skipped. */
export function isReplacedByOuterGate(x: number, z: number): boolean {
  for (const b of OUTER_BUILDINGS) {
    const r = Math.hypot(b.w, b.d) * 0.5 + 2.4;
    if (Math.hypot(x - b.at[0], z - b.at[1]) < r) return true;
  }
  return false;
}

export function outerGateObstacles(): Obstacle[] {
  return OUTER_BUILDINGS.map((b) => ({ ring: outerBuildingRing(b), height: b.h }));
}
