// Small jobs around the campus. The box for each stands outside, by the entrance.
import type { Obstacle } from './collision.ts';
import type { Text } from './game.ts';
import type { Pt } from './map.ts';
import type { ZoneId } from './zones.ts';

export type TaskKind = 'wires' | 'order' | 'fill' | 'aim' | 'clean' | 'code';
/** a = direction the box faces. */
export interface Task { id: string; zone: ZoneId; place: Text; title: Text; kind: TaskKind; at: Pt; a: number }

export const TASKS: Task[] = [
  { id: 'gate', zone: 'gate', place: ['মেইন গেট', 'Main Gate'], title: ['গেটের কোড দাও', 'Enter the gate code'], kind: 'code', at: [-210.5, 208], a: -1.6 },
  { id: 'admin', zone: 'gate', place: ['প্রশাসনিক ভবন', 'Administrative Building'], title: ['ফাইল সাজাও', 'Sort the files'], kind: 'order', at: [-232.2, 102.8], a: 1.57 },
  { id: 'fountain', zone: 'gate', place: ['ফোয়ারা', 'Fountain'], title: ['ফোয়ারায় পানি ভরো', 'Fill the fountain'], kind: 'fill', at: [-219, 101.6], a: 0.8 },
  { id: 'chattar', zone: 'gate', place: ['মুক্ত বাংলা', 'Mukto Bangla'], title: ['বাতির তার জোড়া দাও', 'Wire the lights'], kind: 'wires', at: [-215, 84], a: -1.57 },
  { id: 'dorm', zone: 'gate', place: ['শিক্ষক ডরমিটরি', 'Teachers Dormitory'], title: ['পানির ট্যাংক ভরো', 'Fill the water tank'], kind: 'fill', at: [-190, 104], a: 0 },
  { id: 'quarter', zone: 'gate', place: ['টিচার্স লেন', 'Teachers Lane'], title: ['দরজার কোড দাও', 'Enter the door code'], kind: 'code', at: [-192, 143], a: 3.14 },
  { id: 'houses', zone: 'gate', place: ['শিক্ষক অ্যাপার্টমেন্ট', 'Teachers Apartment'], title: ['জানালা পরিষ্কার করো', 'Clean the windows'], kind: 'clean', at: [-168, 143], a: 0.17 },
  { id: 'adminback', zone: 'gate', place: ['অ্যাডমিনের উঠান', 'Admin yard'], title: ['অ্যান্টেনা ঠিক করো', 'Fix the antenna'], kind: 'aim', at: [-252, 136], a: 0.42 },
  { id: 'pond', zone: 'pond', place: ['পুকুর পাড়', 'Pond side'], title: ['পুকুরের পানি মাপো', 'Measure the pond'], kind: 'aim', at: [-194.5, 61], a: 0 },
  { id: 'agri', zone: 'pond', place: ['কৃষি অনুষদ', 'Agriculture Faculty'], title: ['চারায় পানি দাও', 'Water the seedlings'], kind: 'fill', at: [-95.4, 33.4], a: 0 },
  { id: 'fish', zone: 'pond', place: ['এনএফএস ও ফিশারিজ অনুষদ', 'NFS & Fisheries Faculty'], title: ['মাছের ট্যাংক পরিষ্কার করো', 'Clean the fish tank'], kind: 'clean', at: [-188.4, -20], a: -1.57 },
  { id: 'shetu', zone: 'pond', place: ['নীল কমল সেতু', 'Nil Komol Bridge'], title: ['সেতুর বাতি জোড়া দাও', 'Wire the bridge lights'], kind: 'wires', at: [-119, 78], a: 2.6 },
  { id: 'paris', zone: 'pond', place: ['প্যারিস রোড', 'Paris Road'], title: ['রাস্তার বাতি ঠিক করো', 'Fix the street light'], kind: 'aim', at: [-193, 22], a: -1.35 },
  { id: 'agrieast', zone: 'pond', place: ['কৃষি অনুষদ (পূর্ব)', 'Agriculture Faculty (east)'], title: ['বীজ সাজাও', 'Sort the seeds'], kind: 'order', at: [-46, 20], a: 1.5 },
  { id: 'fishback', zone: 'pond', place: ['ফিশারিজ ল্যাব', 'Fisheries lab'], title: ['ল্যাবের কোড দাও', 'Enter the lab code'], kind: 'code', at: [-152, 5], a: 0 },
  { id: 'store', zone: 'pond', place: ['ডিপার্টমেন্টাল স্টোর', 'Departmental Store'], title: ['মালপত্র সাজাও', 'Sort the goods'], kind: 'order', at: [-159, 24], a: 1.57 },
  { id: 'health', zone: 'library', place: ['হেলথ কেয়ার সেন্টার', 'Health Care Centre'], title: ['জীবাণু মোছো', 'Wipe off the germs'], kind: 'clean', at: [-206.4, -41.5], a: 1.6 },
  { id: 'cse', zone: 'library', place: ['সিএসই অনুষদ', 'Faculty of CSE'], title: ['সার্ভারের তার জোড়া দাও', 'Wire the server'], kind: 'wires', at: [-181.8, -58.4], a: -1.57 },
  { id: 'tsc', zone: 'library', place: ['টিএসসি', 'TSC'], title: ['সাউন্ড সিস্টেমের তার জোড়া দাও', 'Wire the sound system'], kind: 'wires', at: [-195.6, -75.6], a: 1.45 },
  { id: 'library', zone: 'library', place: ['কেন্দ্রীয় লাইব্রেরি', 'Central Library'], title: ['বই সাজাও', 'Sort the books'], kind: 'order', at: [-175.2, -80.6], a: -1.57 },
  { id: 'minar', zone: 'library', place: ['শহীদ মিনার', 'Shahid Minar'], title: ['মিনার পরিষ্কার করো', 'Clean the Minar'], kind: 'clean', at: [-226, -88], a: 1.4 },
  { id: 'audi', zone: 'library', place: ['পবিপ্রবি অডিটোরিয়াম', 'PSTU Auditorium'], title: ['প্রজেক্টর ঠিক করো', 'Adjust the projector'], kind: 'aim', at: [-94, -60], a: -1.64 },
  { id: 'adhouse', zone: 'library', place: ['এডি হাউস', 'Ad. house'], title: ['পানির ট্যাংক ভরো', 'Fill the water tank'], kind: 'fill', at: [-135, -73], a: 3.08 },
  { id: 'csesouth', zone: 'library', place: ['সিএসইর দক্ষিণ পাশ', 'South of CSE'], title: ['ল্যাবের কোড দাও', 'Enter the lab code'], kind: 'code', at: [-160, -27], a: 0 },
  { id: 'field', zone: 'field', place: ['খেলার মাঠ', 'Playground'], title: ['ফ্লাডলাইট ঠিক করো', 'Adjust the floodlight'], kind: 'aim', at: [-247.6, 5.4], a: 1.57 },
  { id: 'hall', zone: 'field', place: ['শহীদ জিয়াউর রহমান হল', 'Shaheed Ziaur Rahman Hall'], title: ['হলের কোড দাও', 'Enter the hall code'], kind: 'code', at: [-271.4, -126.2], a: -0.11 },
  { id: 'south', zone: 'field', place: ['খেলার মাঠ (দক্ষিণ)', 'Playground (south)'], title: ['ঘাসে পানি দাও', 'Water the grass'], kind: 'fill', at: [-299, 18], a: 3.14 },
  { id: 'stand', zone: 'field', place: ['গ্যালারি', 'Gallery'], title: ['মাইকের তার জোড়া দাও', 'Wire the microphone'], kind: 'wires', at: [-283, -40], a: 1.57 },
  { id: 'west', zone: 'field', place: ['খেলার মাঠ (পশ্চিম)', 'Playground (west)'], title: ['খেলার জিনিস সাজাও', 'Sort the sports gear'], kind: 'order', at: [-343, -40], a: 1.57 },
  { id: 'northwest', zone: 'field', place: ['মাঠের কোনা', 'Corner of the field'], title: ['স্কোরবোর্ড পরিষ্কার করো', 'Clean the scoreboard'], kind: 'clean', at: [-340, -114], a: 0.8 },
  { id: 'mosque', zone: 'field', place: ['কেন্দ্রীয় মসজিদ', 'Central Mosque'], title: ['ওজুর পানি ভরো', 'Fill the wudu tank'], kind: 'fill', at: [-235, 3], a: -1.74 },
  { id: 'east', zone: 'field', place: ['হাসপাতাল রোড', 'Hospital Road'], title: ['বাতির তার জোড়া দাও', 'Wire the lights'], kind: 'wires', at: [-228, -70], a: -1.57 },
  { id: 'gym', zone: 'halls', place: ['জিমনেসিয়াম', 'Gymnasium'], title: ['জিমের কোড দাও', 'Enter the gym code'], kind: 'code', at: [-187, -146], a: 0 },
  { id: 'sufia', zone: 'halls', place: ['সুফিয়া কামাল হল (পুরোনো)', 'Sufia Kamal Hall (old)'], title: ['হলের তার জোড়া দাও', 'Wire the hall'], kind: 'wires', at: [-131, -141], a: 0 },
  { id: 'sufia2', zone: 'halls', place: ['সুফিয়া কামাল হল', 'Sufia Kamal Hall'], title: ['চিঠি সাজাও', 'Sort the letters'], kind: 'order', at: [-100, -163], a: 0 },
  { id: 'lab1', zone: 'halls', place: ['হল পাড়ার দোকান', 'Shop by the halls'], title: ['টেবিল পরিষ্কার করো', 'Clean the tables'], kind: 'clean', at: [-124, -126], a: 0 },
  { id: 'lab2', zone: 'halls', place: ['হল ক্যান্টিন', 'Hall canteen'], title: ['পানির ট্যাংক ভরো', 'Fill the water tank'], kind: 'fill', at: [-95, -124], a: 0 },
  { id: 'mor', zone: 'halls', place: ['মিনারের মোড়', 'Minar crossing'], title: ['সিগন্যাল ঠিক করো', 'Fix the signal'], kind: 'aim', at: [-214, -112], a: 0 },
  { id: 'staff', zone: 'halls', place: ['স্টাফ কোয়ার্টার', 'Staff Quarter'], title: ['ডিশ অ্যান্টেনা ঠিক করো', 'Aim the dish'], kind: 'aim', at: [-180, -122], a: 0 },
  { id: 'gymback', zone: 'halls', place: ['জিমের পেছনে', 'Behind the gym'], title: ['পাম্পের তার জোড়া দাও', 'Wire the pump'], kind: 'wires', at: [-226, -162], a: 0 },
];
export const TASK_BY_ID = new Map(TASKS.map((t) => [t.id, t]));
export const TASKS_EACH = 5;
export const TASK_RANGE = 2.4;
export const TASK_SECONDS = 2; // nobody can honestly finish one faster

export const taskObstacles = (): Obstacle[] => TASKS.map(({ at: [x, z] }) =>
  ({ ring: [[x - 0.25, z - 0.25], [x + 0.25, z - 0.25], [x + 0.25, z + 0.25], [x - 0.25, z + 0.25]], height: 0 }));
