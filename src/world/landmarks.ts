import type { Point } from "./chennai";
import visits from "./visits.json" with { type: "json" };

/**
 * Landmarks modelled by shape, not photographed or scanned. Positions and footprints follow OpenStreetMap.
 * `turn` is the compass-like direction the front faces in degrees: 0 is +z (south), 90 is +x (east).
 */
export type LandmarkKind = "station" | "palace" | "gopuram" | "church" | "mosque" | "stadium" | "tower" | "mall" | "terminal" | "chariot" | "memorial" | "bridge";
export type Landmark = {
  name: string; tamil: string; x: number; z: number; turn: number; width: number; depth: number; height: number; kind: LandmarkKind;
  /** Wall and trim colours. */
  wall?: number; trim?: number;
  /** Height of the main tower or spire, and where it stands across the front from -0.5 to 0.5. */
  tower?: number; towerAt?: number; cap?: "spire" | "dome" | "none";
  /** Train sheds behind the head house: width, depth, sideways offset. */
  shed?: [number, number, number];
  storeys?: number;
  /** Other spellings people search for. */
  also?: string;
};
const RED = 0xa05a47, WHITE = 0xe9e4d6, CREAM = 0xe8dcbc;

export const LANDMARKS: Landmark[] = [
  { name: "Chennai Central", tamil: "சென்னை சென்ட்ரல்", also: "mgr chennai central, central railway station, madras central, railway station, train", x: -946, z: -12754, turn: 10, width: 113, depth: 20, height: 15, kind: "station", wall: 0x9b4d3d, trim: 0xf1ece0, tower: 42, towerAt: 0.06, cap: "spire", shed: [118, 420, -4] },
  { name: "Egmore Railway Station", tamil: "சென்னை எழும்பூர்", also: "chennai egmore station, train", x: -2452, z: -12262, turn: 9, width: 104, depth: 22, height: 14, kind: "station", wall: 0xa85c49, trim: 0xf1ece0, tower: 27, towerAt: 0, cap: "dome", shed: [190, 44, 0] },
  { name: "Suburban Terminal", tamil: "புறநகர் முனையம்", x: -1099, z: -12847, turn: 9, width: 88, depth: 34, height: 15, kind: "palace", wall: RED, trim: WHITE, tower: 24, cap: "dome" },
  { name: "Ripon Building", tamil: "ரிப்பன் மாளிகை", x: -1367, z: -12703, turn: 11, width: 88, depth: 42, height: 17, kind: "palace", wall: 0xf1eee4, trim: 0xffffff, tower: 43, cap: "spire" },
  { name: "Victoria Public Hall", tamil: "விக்டோரியா மண்டபம்", x: -1252, z: -12717, turn: 10, width: 48, depth: 25, height: 15, kind: "palace", wall: 0x9f5a45, trim: WHITE, tower: 34, towerAt: -0.42, cap: "spire" },
  { name: "Madras High Court", tamil: "உயர் நீதிமன்றம்", also: "high court, chennai high court", x: 473, z: -13348, turn: 160, width: 118, depth: 96, height: 18, kind: "palace", wall: 0x97503f, trim: 0xe4d5b4, tower: 53, cap: "dome" },
  { name: "Senate House", tamil: "செனட் மாளிகை", x: -142, z: -10844, turn: 79, width: 90, depth: 30, height: 19, kind: "palace", wall: 0xb07358, trim: CREAM, cap: "dome" },
  { name: "Chepauk Palace", tamil: "சேப்பாக்கம் அரண்மனை", x: -285, z: -10730, turn: 76, width: 60, depth: 50, height: 14, kind: "palace", wall: 0xa56249, trim: CREAM, tower: 36, cap: "dome" },
  { name: "Government Museum", tamil: "அரசு அருங்காட்சியகம்", also: "egmore museum", x: -2972, z: -11538, turn: 70, width: 100, depth: 60, height: 15, kind: "palace", wall: 0xa35e4a, trim: CREAM, tower: 32, towerAt: 0.3, cap: "dome" },
  { name: "National Art Gallery", tamil: "தேசிய கலைக்கூடம்", x: -3052, z: -11365, turn: 134, width: 42, depth: 24, height: 13, kind: "palace", wall: 0xb5806a, trim: CREAM, tower: 27, cap: "dome" },
  { name: "Vivekananda House", tamil: "விவேகானந்தர் இல்லம்", x: -427, z: -9118, turn: 77, width: 36, depth: 28, height: 15, kind: "palace", wall: 0xe9d3a8, trim: 0xffffff, tower: 23, cap: "dome" },
  { name: "Bharat Insurance Building", tamil: "பாரத் கட்டிடம்", x: -1840, z: -10842, turn: 69, width: 46, depth: 38, height: 17, kind: "palace", wall: 0x9a5644, trim: WHITE, tower: 32, towerAt: -0.4, cap: "dome" },
  { name: "Fort St. George", tamil: "புனித ஜார்ஜ் கோட்டை", also: "secretariat, assembly", x: 263, z: -12640, turn: 82, width: 126, depth: 28, height: 19, kind: "palace", wall: 0xeeeadf, trim: 0xffffff, cap: "none" },
  { name: "Kapaleeshwarar Temple", tamil: "கபாலீசுவரர் கோயில்", also: "kapali, kapaleeswarar temple, mylapore temple", x: -1566, z: -7374, turn: 76, width: 84, depth: 84, height: 37, kind: "gopuram" },
  { name: "Parthasarathy Temple", tamil: "பார்த்தசாரதி கோயில்", also: "triplicane temple", x: -846, z: -9615, turn: 85, width: 38, depth: 48, height: 27, kind: "gopuram" },
  { name: "Vadapalani Murugan Temple", tamil: "வடபழனி முருகன் கோயில்", x: -7664, z: -9526, turn: 91, width: 64, depth: 61, height: 40, kind: "gopuram" },
  { name: "Marundeeswarar Temple", tamil: "மருந்தீசுவரர் கோயில்", also: "thiruvanmiyur temple", x: -2590, z: -2050, turn: 90, width: 73, depth: 55, height: 30, kind: "gopuram" },
  { name: "Ashtalakshmi Temple", tamil: "அஷ்டலட்சுமி கோயில்", x: -1526, z: -2824, turn: 79, width: 44, depth: 52, height: 22, kind: "gopuram" },
  { name: "ISKCON Temple", tamil: "இஸ்கான் கோயில்", x: -4659, z: 6720, turn: 354, width: 60, depth: 30, height: 30, kind: "gopuram" },
  { name: "Santhome Cathedral", tamil: "சாந்தோம் பேராலயம்", also: "san thome church, basilica", x: -710, z: -7364, turn: 255, width: 26, depth: 62, height: 16, kind: "church", wall: 0xf3f1ea, tower: 47 },
  { name: "St. Andrew's Kirk", tamil: "புனித ஆண்ட்ரூ ஆலயம்", x: -2182, z: -12450, turn: 192, width: 30, depth: 44, height: 13, kind: "church", wall: 0xefece2, tower: 50 },
  { name: "Velankanni Church", tamil: "வேளாங்கண்ணி ஆலயம்", also: "besant nagar church, annai velankanni", x: -1376, z: -3446, turn: 77, width: 22, depth: 44, height: 14, kind: "church", wall: 0xf4f2ee, tower: 30 },
  { name: "Little Mount Church", tamil: "சின்னமலை ஆலயம்", x: -6190, z: -5482, turn: 45, width: 28, depth: 36, height: 13, kind: "church", wall: 0xeae5da, tower: 26 },
  { name: "St. Thomas Mount Shrine", tamil: "பரங்கிமலை ஆலயம்", x: -9854, z: -4240, turn: 87, width: 14, depth: 34, height: 9, kind: "church", wall: 0xf4f2ec, tower: 18 },
  { name: "Armenian Church", tamil: "ஆர்மேனியன் தேவாலயம்", x: 342, z: -13509, turn: 9, width: 18, depth: 30, height: 9, kind: "church", wall: 0xf0eadc, tower: 20 },
  { name: "Thousand Lights Mosque", tamil: "ஆயிரம் விளக்கு மசூதி", x: -3147, z: -9735, turn: 88, width: 42, depth: 36, height: 13, kind: "mosque", tower: 40 },
  { name: "Triplicane Big Mosque", tamil: "வாலாஜா பெரிய பள்ளிவாசல்", x: -1242, z: -10693, turn: 89, width: 50, depth: 32, height: 11, kind: "mosque", wall: 0xc9bfae, tower: 30 },
  { name: "M. A. Chidambaram Stadium", tamil: "சேப்பாக்கம் மைதானம்", also: "chepauk stadium, cricket stadium, csk", x: -542, z: -10599, turn: 243, width: 214, depth: 181, height: 24, kind: "stadium", wall: 0xe8d44a },
  { name: "Jawaharlal Nehru Stadium", tamil: "நேரு விளையாட்டரங்கம்", also: "periamet stadium", x: -1357, z: -13109, turn: 271, width: 180, depth: 245, height: 21, kind: "stadium", wall: 0x3f78a8 },
  { name: "LIC Building", tamil: "எல்.ஐ.சி கட்டிடம்", x: -1870, z: -10778, turn: 61, width: 32, depth: 40, height: 54, kind: "tower", wall: 0xe5e0d2, storeys: 15 },
  { name: "TIDEL Park", tamil: "டைடல் பூங்கா", x: -3700, z: -2482, turn: 86, width: 58, depth: 76, height: 48, kind: "tower", wall: 0x9db4bf, storeys: 13 },
  { name: "Spencer Plaza", tamil: "ஸ்பென்சர் பிளாசா", x: -2508, z: -10479, turn: 40, width: 120, depth: 70, height: 26, kind: "mall", wall: 0xb5694f },
  { name: "Express Avenue", tamil: "எக்ஸ்பிரஸ் அவென்யூ", also: "ea mall", x: -2173, z: -10137, turn: 5, width: 205, depth: 78, height: 25, kind: "mall", wall: 0xdcd6c8 },
  { name: "Phoenix Marketcity", tamil: "பீனிக்ஸ் மார்க்கெட்சிட்டி", also: "phoenix mall", x: -7308, z: -2728, turn: 262, width: 240, depth: 124, height: 24, kind: "mall", wall: 0xcbb79a },
  { name: "Chennai Airport", tamil: "சென்னை விமான நிலையம்", also: "domestic airport, airport, meenambakkam airport", x: -12770, z: -1889, turn: 21, width: 190, depth: 60, height: 19, kind: "terminal" },
  { name: "Chennai Airport International", tamil: "பன்னாட்டு முனையம்", also: "international airport", x: -13500, z: -1618, turn: 21, width: 200, depth: 66, height: 20, kind: "terminal" },
  { name: "Valluvar Kottam", tamil: "வள்ளுவர் கோட்டம்", x: -4608, z: -9743, turn: 178, width: 15, depth: 15, height: 39, kind: "chariot" },
  { name: "M.G.R. Memorial", tamil: "எம்.ஜி.ஆர் நினைவிடம்", also: "mgr samadhi, jayalalithaa memorial", x: 117, z: -10753, turn: 256, width: 34, depth: 26, height: 14, kind: "memorial", wall: 0xf4f3ee },
  { name: "Victory War Memorial", tamil: "போர் நினைவுச் சின்னம்", x: 157, z: -11773, turn: 256, width: 18, depth: 18, height: 12, kind: "memorial", wall: 0xc9bca2 },
  { name: "Napier Bridge", tamil: "நேப்பியர் பாலம்", x: 36, z: -11300, turn: 346, width: 24, depth: 96, height: 9, kind: "bridge" },
];

/** Extra well-known spots that need no model. The last entry lists other spellings people search for. */
export const POPULAR: [name: string, tamil: string, category: number, x: number, z: number, also?: string][] = [
  ["T. Nagar", "தியாகராய நகர்", 0, -5487, -8140, "t nagar, tnagar, thyagaraya nagar, theagaraya nagar, panagal park"],
  ["Ranganathan Street", "ரங்கநாதன் தெரு", 7, -5933, -7887, "saravana stores"], ["Pondy Bazaar", "பாண்டி பஜார்", 7, -4921, -8177, "pandy bazar"],
  ["Marina Beach", "மெரினா கடற்கரை", 1, -291, -8943, "beach, gandhi statue"], ["Marina Lighthouse", "கலங்கரை விளக்கம்", 1, -530, -8036, "light house"],
  ["Elliot's Beach", "எலியட்ஸ் கடற்கரை", 1, -1280, -3500, "besant nagar beach, bessie"],
  ["Mylapore Tank", "மயிலாப்பூர் தெப்பக்குளம்", 1, -1697, -7347, "temple tank"], ["Semmozhi Poonga", "செம்மொழிப் பூங்கா", 9, -3550, -9256, "botanical garden, gemini"],
  ["Guindy National Park", "கிண்டி தேசியப் பூங்கா", 9, -6116, -3576], ["Chennai Snake Park", "பாம்புப் பண்ணை", 1, -5004, -4029], ["Birla Planetarium", "பிர்லா கோளரங்கம்", 1, -4378, -4980],
  ["Theosophical Society", "பிரம்மஞான சபை", 9, -1833, -4544, "adyar banyan tree"], ["Anna Centenary Library", "அண்ணா நூற்றாண்டு நூலகம்", 5, -4836, -5541, "kotturpuram"],
  ["Anna Nagar Tower Park", "அண்ணா நகர் கோபுரப் பூங்கா", 9, -7631, -13212], ["Kalakshetra", "கலாக்ஷேத்ரா", 1, -2388, -2388], ["IIT Madras", "ஐ.ஐ.டி மெட்ராஸ்", 5, -5537, -3073],
  ["Anna University", "அண்ணா பல்கலைக்கழகம்", 5, -5316, -4831], ["Loyola College", "லயோலா கல்லூரி", 5, -5371, -10508], ["Anna Memorial", "அண்ணா நினைவிடம்", 1, 146, -10885],
  ["Triumph of Labour", "உழைப்பாளர் சிலை", 1, -53, -10735, "labour statue"], ["Koyambedu Bus Terminus", "கோயம்பேடு பேருந்து நிலையம்", 3, -8451, -11028, "cmbt"], ["Koyambedu Market", "கோயம்பேடு சந்தை", 7, -9303, -11205],
  ["Parrys Corner", "பாரிமுனை", 0, 422, -13547, "broadway, parrys"], ["Burma Bazaar", "பர்மா பஜார்", 7, 784, -13723], ["Ritchie Street", "ரிச்சி தெரு", 7, -1432, -11378, "electronics"],
  ["Chennai Beach Station", "சென்னை கடற்கரை நிலையம்", 3, 832, -13772], ["Rajiv Gandhi Government Hospital", "அரசு பொது மருத்துவமனை", 4, -744, -12594, "gh, general hospital"],
  ["VR Chennai", "வி.ஆர் மால்", 7, -9497, -12640], ["Nexus Vijaya Mall", "விஜயா மால்", 7, -8099, -9292, "forum"], ["Ampa Skywalk", "ஆம்பா ஸ்கைவாக்", 7, -6806, -11799], ["Sathyam Cinemas", "சத்யம் சினிமாஸ்", 1, -2827, -9780, "spi cinemas"],
  ["Nungambakkam Tennis Stadium", "டென்னிஸ் அரங்கம்", 1, -4941, -9829, "sdat"], ["VGP Universal Kingdom", "வி.ஜி.பி", 1, -3410, 5870], ["Kasimedu Harbour", "காசிமேடு துறைமுகம்", 1, 1381, -17532, "fishing harbour, royapuram harbour"],
  ["Kathipara Junction", "கத்திப்பாரா", 1, -8680, -4500, "cloverleaf, guindy flyover"], ["Tambaram", "தாம்பரம்", 0, -18397, 4645], ["Velachery", "வேளச்சேரி", 0, -6895, -1150], ["Adyar", "அடையாறு", 0, -2900, -4300],
];

const CATEGORY: Record<LandmarkKind, number> = { station: 3, palace: 1, gopuram: 2, church: 2, mosque: 2, stadium: 1, tower: 11, mall: 7, terminal: 3, chariot: 1, memorial: 1, bridge: 1 };
/** Everything the map treats as a headline destination. */
export const FAMOUS: { name: string; tamil: string; category: number; x: number; z: number; also: string }[] = [
  ...LANDMARKS.map(l => ({ name: l.name, tamil: l.tamil, category: CATEGORY[l.kind], x: l.x, z: l.z, also: l.also ?? "" })),
  ...POPULAR.map(([name, tamil, category, x, z, also = ""]) => ({ name, tamil, category, x, z, also })),
];

/** The landmark whose name or grounds were picked, so any click on a building leads to its entrance. */
export const landmarkAt = (x: number, z: number) => LANDMARKS.find(l => Math.hypot(l.x - x, l.z - z) < 1) ?? LANDMARKS.find(l => l.kind !== "bridge" && replaced(x, z, [l]));
/** Clear spot in front of a landmark's entrance. Written by tools/world/visits.mjs. */
export function approach(x: number, z: number): Point {
  const l = landmarkAt(x, z);
  return l ? (visits as unknown as Record<string, Point | undefined>)[l.name] ?? [l.x, l.z] : [x, z];
}

/** Offset of a world point in a landmark's own frame: across the front, then outward. */
export function local(l: Landmark, x: number, z: number): Point {
  const c = Math.cos(l.turn * Math.PI / 180), s = Math.sin(l.turn * Math.PI / 180), dx = x - l.x, dz = z - l.z;
  return [dx * c - dz * s, dx * s + dz * c];
}
/** True where a modelled landmark replaces the generic building. */
export function replaced(x: number, z: number, list: readonly Landmark[], pad = 1) {
  return list.some(l => {
    const [a, b] = local(l, x, z);
    // Memorial gardens hold open canopies that would otherwise become solid blocks.
    if (l.kind === "memorial" && pad > 1 && Math.hypot(a, b) < 75) return true;
    if (Math.abs(a) < l.width / 2 + pad && Math.abs(b) < l.depth / 2 + pad) return true;
    return l.shed !== undefined && Math.abs(a - l.shed[2]) < l.shed[0] / 2 && b < 0 && b > -l.depth / 2 - l.shed[1];
  });
}
