// Things OpenStreetMap does not have yet. Placed by eye, so sizes are rounded guesses:
// correct them here, then run: node tools/build-map.mjs
// Boxes are [west, north, east, south] in game meters (x = east, z = south).
export const buildings = [
  { id: 'e1', name: '', levels: 1, kind: 'construction', box: [-198, -193, -151, -180] },
  { id: 'e2', name: '', levels: 2, kind: 'campus', box: [-166, -177, -149, -140] },
  { id: 'e3', name: '', levels: 2, kind: 'campus', box: [-206, -137, -153, -125] },
  { id: 'e4', name: '', levels: 2, kind: 'campus', box: [-233, -181, -219, -164] },
  { id: 'e5', name: 'Sufia Kamal Hall', levels: 3, kind: 'hall', box: [-141, -166, -122, -143] },
  { id: 'e6', name: '', levels: 1, kind: 'campus', box: [-184, 9, -168, 20] },
  { id: 'e7', name: '', levels: 2, kind: 'construction', box: [104, -120, 142, -104] },
  { id: 'e8', name: 'Sher-e-Bangla Hall', levels: 10, kind: 'hall', box: [360, -186, 426, -156] },
  { id: 'e9', name: '', levels: 1, kind: 'campus', box: [387, 4, 407, 20] },
  { id: 'e10', name: 'Ansar Barrack', levels: 2, kind: 'construction', box: [360, 56, 386, 82] },
  { id: 'e11', name: '', levels: 1, kind: 'campus', box: [412, 60, 428, 72] },
  { id: 'e12', name: 'Srijanee Bidyaniketan', levels: 1, kind: 'campus', box: [135, -54, 143, -8] },
  { id: 'e13', name: 'Pirtala Bazar Jame Mosque', levels: 2, kind: 'other', box: [-26, 43, -13, 58] },
  { id: 'e15', name: 'Dumki Medicare Diagnostic Center', levels: 3, kind: 'other', box: [-24, 95, -11, 107] },
  { id: 'e16', name: 'Staff Quarter', levels: 2, kind: 'campus', box: [250, 144, 272, 154] },
  { id: 'e17', name: '', levels: 9, kind: 'construction', box: [-243, 242, -219, 260] }, // across the highway from Main Gate
];

/** Lanes that Google Maps shows and OpenStreetMap does not. */
export const roads = [
  { id: 'x1', name: 'Teachers Lane', kind: 'service', width: 3.5, points: [[-210, 139], [-203, 139], [-199, 145.5], [-132, 148.5], [-46, 155]] },
  { id: 'x2', name: '', kind: 'service', width: 3, points: [[-43.5, 45], [-42.5, -10], [-23, -11.5], [-23, -30]] },
  { id: 'x3', name: '', kind: 'service', width: 3.5, points: [[-217, 211], [-203, 214.5], [-150, 243], [-139, 247], [-133, 240], [-133, 216]] },
];

export const points = [
  { id: 'q1', name: 'Pirtala Bazar', kind: 'place', at: [24, 97] },
  { id: 'q2', name: 'Hotel Goribiya', kind: 'place', at: [31, 9] },
  { id: 'q3', name: 'Research Field Laboratory', kind: 'place', at: [455, -143] },
  { id: 'q4', name: 'Shundarban Courier', kind: 'place', at: [70, 232] },
  { id: 'q5', name: 'Surokkha Diagnostic', kind: 'place', at: [-238, 240] },
  { id: 'q7', name: 'Nil Komol Shetu', kind: 'place', at: [-111.2, 55.7] },
  { id: 'q8', name: 'Obodan Chinho', kind: 'memorial', at: [-354.4, 48.4] },
  { id: 'q6', name: 'Soft Bite Dumki', kind: 'place', at: [-388, 74] },
];

/** Small shops along a street, and blocks of tin-roofed houses. Anything that would touch a road, pond or building is left out. */
export const shopStreets = [
  { line: [[-24, 81], [0, 73], [14, 68], [33, 62], [46, 58.5]], width: 5 },
  { line: [[27, -9], [38, 12], [45, 35], [48, 58], [49, 96], [54, 135]], width: 6 },
  { line: [[-436, 47.4], [-376, 53.5]], width: 5 },
  { line: [[-436, 74], [-372, 120]], width: 5 },
  { line: [[14, 70], [14, 93], [30, 95], [48, 96]], width: 2.4 },
  { line: [[0, 75], [1, 96], [13, 93]], width: 2.4 },
];
export const houseBlocks = [
  { box: [-36, 84, 46, 205], spacing: 11 },
  { box: [70, 40, 130, 135], spacing: 15 },
  { box: [30, -150, 95, -70], spacing: 16 },
  { box: [-436, -60, -372, 40], spacing: 18 },
  { box: [-436, 130, -355, 285], spacing: 17 },
  { box: [-330, 215, -245, 285], spacing: 16 },
];

export const areas = [
  { id: 'a8', name: 'Bus Stopage', surface: 'sand', ring: [[-360, 58], [-337, 60], [-337, 89], [-360, 89]] },
  { id: 'a9', name: 'School Field', ring: [[80, -44], [134, -44], [134, 13], [80, 22]] },
  { id: 'a10', name: 'Bijoy-24 Hall Play Ground', ring: [[240, -36], [281, -36], [282, 1], [240, 4]] },
  { id: 'a11', name: 'Volleyball Court', surface: 'sand', ring: [[529, -58], [547, -58], [547, -46], [529, -46]] },
  { id: 'a12', name: '', surface: 'sand', ring: [[-290.8, -60], [-287.8, -60.4], [-285.4, -40.4], [-288.4, -40]] },
  { id: 'a1', name: 'Mukto Bangla', surface: 'paved', ring: [[-226, 71], [-216, 71.8], [-216, 80], [-226, 80]] },
  { id: 'a7', name: '', surface: 'tile', ring: [[-212.6, 97], [-226, 105.6], [-227, 114.5], [-214, 127]] },
  { id: 'a2', name: '', surface: 'sand', ring: [[-203, 166], [-140, 166], [-140, 232], [-165, 240], [-205, 214]] },
  { id: 'a3', name: '', surface: 'sand', ring: [[355, 4], [534, 0], [534, 132], [355, 138]] },
  { id: 'a4', name: '', surface: 'sand', ring: [[104, -100], [142, -100], [140, -58], [106, -58]] },
  { id: 'a5', name: 'Agronomy Field Laboratory', surface: 'crops', ring: [[272, 8], [344, 4], [344, 50], [272, 54]] },
  { id: 'a6', name: 'Krishi Khamar', surface: 'crops', ring: [[238, 62], [342, 60], [342, 128], [238, 130]] },
];

export const ponds = [{ id: 'p9', name: '', ring: [[-129, 227], [-96, 227], [-94, 279], [-129, 269]] }];
export const water = Array.from({ length: 8 }, (_, i) => ({
  id: `p${i + 1}`, name: i === 3 ? 'Fisheries Ponds' : '', box: [540, -6 + i * 16.5, 550, 6 + i * 16.5],
}));

/** Single rows, planted exactly on the line. Avenue trees have white and red painted trunks. */
export const treeRows = [
  { kind: 'avenue', spacing: 6.5, line: [[-352, 52.2], [-280, 57.6], [-212, 62.8]] },
  { kind: 'avenue', spacing: 6.5, line: [[-336, 60.6], [-280, 64.8], [-213, 70]] },
  { kind: 'avenue', spacing: 6.5, line: [[-197, 64], [-119, 71.2]] },
  { kind: 'avenue', spacing: 6.5, line: [[-109, 72], [-37, 78.6]] },
  { kind: 'avenue', spacing: 6.5, line: [[-126, 78.2], [-37, 85.6]] },
  { kind: 'avenue', spacing: 7, line: [[-337.4, -126], [-357.4, 7], [-364.2, 50]] },
  { kind: 'avenue', spacing: 7, line: [[-330.6, -124], [-350.4, 5]] },
  { kind: 'avenue', spacing: 7, line: [[-243, -108], [-314, -122.4]] },
  { kind: 'avenue', spacing: 7, line: [[-183, -104.8], [-84, -102.2]] },
  { kind: 'avenue', spacing: 9, line: [[-236, 215], [-281, 184], [-358, 125]] },
  { kind: 'avenue', spacing: 9, line: [[75, 32.4], [148, 20], [283, 9]] },
  { kind: 'avenue', spacing: 9, line: [[360, -4.4], [505, -15.5]] },
  { kind: 'debdaru', spacing: 4, line: [[-323, -115], [-242, -102]] },
  { kind: 'debdaru', spacing: 4, line: [[-137.5, 108], [-137.5, 140]] },
  { kind: 'painted', spacing: 9, line: [[-192, 32.4], [-146, 37.3], [-119, 39.6]] },
  { kind: 'painted', spacing: 9, line: [[-105, 41], [-38, 47.2]] },
  { kind: 'palm', spacing: 6, line: [[-346, 4], [-246, 20.5]] },
];

/** Zones filled with trees. spacing = meters between trees. */
export const trees = [
  { kind: 'banana', spacing: 6, ring: [[-34, 110], [44, 110], [44, 205], [-34, 205]] },
  { kind: 'banana', spacing: 7, ring: [[-24, -135], [20, -135], [20, -60], [-4, -60]] },
  { kind: 'palm', spacing: 11, ring: [[-34, 100], [130, 60], [130, 200], [-34, 260]] },
  // Mast trees on the pond banks and palms by the lake, as seen from the main road
  { kind: 'palm', spacing: 7, ring: [[-229, 212], [-223, 212], [-219.5, 165], [-225, 165]] },
  { kind: 'palm', spacing: 6, ring: [[-190, 3], [-160, 4], [-160, 9], [-190, 8]] },
  { kind: 'palm', spacing: 7, ring: [[-226, -29], [-206, -29], [-206, -13], [-226, -13]] },
  // Main campus
  { kind: 'tree', spacing: 5.5, ring: [[-440, -260], [-318, -260], [-326, -125], [-347, 8], [-358, 45], [-440, 45]] },
  { kind: 'tree', spacing: 6, ring: [[-318, -260], [-35, -260], [-35, -195], [-318, -205]] },
  { kind: 'tree', spacing: 7, ring: [[-318, -205], [-205, -200], [-205, -112], [-240, -114], [-318, -130]] },
  { kind: 'tree', spacing: 5, ring: [[-216, -122], [-150, -120], [-150, -104], [-216, -108]] },
  { kind: 'tree', spacing: 6, ring: [[-238, -80], [-230, -80], [-224, -46], [-224, -30], [-233, -10], [-237, 20], [-245, 20]] },
  { kind: 'tree', spacing: 7, ring: [[-145, -135], [-30, -135], [-20, 20], [-60, 20], [-50, -60], [-145, -95]] },
  { kind: 'tree', spacing: 5.5, ring: [[-335, 66], [-226, 66], [-226, 160], [-275, 150], [-335, 120]] },
  { kind: 'tree', spacing: 5, ring: [[-340, 100], [-326, 100], [-226, 200], [-224, 214], [-245, 212], [-340, 140]] },
  { kind: 'tree', spacing: 6.5, ring: [[-200, 88], [-132, 92], [-132, 160], [-200, 158]] },
  { kind: 'tree', spacing: 6, ring: [[-130, 105], [-30, 105], [-30, 285], [-130, 285]] },
  // Across the canal and the east campus
  { kind: 'tree', spacing: 6, ring: [[-35, -260], [100, -260], [100, -60], [50, -20], [10, -20], [-35, -130]] },
  { kind: 'tree', spacing: 7, ring: [[60, 15], [180, 5], [235, 30], [235, 140], [60, 140]] },
  { kind: 'tree', spacing: 5.5, ring: [[75, 135], [580, 142], [580, 195], [75, 215]] },
  { kind: 'tree', spacing: 8, ring: [[75, 215], [580, 195], [580, 290], [75, 290]] },
  { kind: 'tree', spacing: 6, ring: [[146, -140], [232, -140], [232, -50], [146, -50]] },
  { kind: 'palm', spacing: 7, ring: [[338, 4], [354, 4], [354, 140], [338, 140]] },
  { kind: 'tree', spacing: 6, ring: [[554, -130], [566, -130], [566, 140], [554, 140]] },
];
