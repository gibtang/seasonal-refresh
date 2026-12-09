// Per-site seasonal data configuration.
export type Dest = { name: string; lat: number; lon: number };

export type BloomBase = {
  city: string;
  lat: number;
  lon: number;
  // 30-yr average first/full bloom, MM-DD
  baseFirst: string;
  baseFull: string;
  // cumulative positive daily-mean degrees C at which first bloom triggers
  gddFirst: number;
};

export type SiteCfg = {
  key: string;
  destinations: Dest[];
  holidayCC?: string; // nager.date country code
  currencies?: string[]; // local currency codes
  bloom?: BloomBase[];
  sunriseSpots?: Dest[]; // named sunrise locations (yearly table)
  climateLocs?: Dest[]; // defaults to destinations when omitted
};

const JP: Dest[] = [
  { name: "Tokyo", lat: 35.68, lon: 139.69 },
  { name: "Kyoto", lat: 35.01, lon: 135.77 },
  { name: "Osaka", lat: 34.69, lon: 135.5 },
  { name: "Hakone", lat: 35.2, lon: 139.02 },
  { name: "Sapporo", lat: 43.06, lon: 141.35 },
  { name: "Fukuoka", lat: 33.59, lon: 130.4 },
];

const JP_BLOOM: BloomBase[] = [
  { city: "Tokyo", lat: 35.68, lon: 139.69, baseFirst: "03-24", baseFull: "03-31", gddFirst: 220 },
  { city: "Kyoto", lat: 35.01, lon: 135.77, baseFirst: "03-26", baseFull: "04-03", gddFirst: 220 },
  { city: "Osaka", lat: 34.69, lon: 135.5, baseFirst: "03-28", baseFull: "04-04", gddFirst: 210 },
  { city: "Fukuoka", lat: 33.59, lon: 130.4, baseFirst: "03-26", baseFull: "04-03", gddFirst: 210 },
  { city: "Sapporo", lat: 43.06, lon: 141.35, baseFirst: "05-03", baseFull: "05-08", gddFirst: 330 },
];

const KR_BLOOM: BloomBase[] = [
  { city: "Seoul", lat: 37.57, lon: 126.98, baseFirst: "04-03", baseFull: "04-10", gddFirst: 260 },
  { city: "Busan", lat: 35.18, lon: 129.08, baseFirst: "03-28", baseFull: "04-04", gddFirst: 230 },
  { city: "Jeju", lat: 33.5, lon: 126.53, baseFirst: "03-20", baseFull: "03-27", gddFirst: 200 },
];

const TW_BLOOM: BloomBase[] = [
  { city: "Yangmingshan", lat: 25.17, lon: 121.53, baseFirst: "02-20", baseFull: "03-01", gddFirst: 140 },
  { city: "Wuling", lat: 24.39, lon: 121.3, baseFirst: "02-25", baseFull: "03-05", gddFirst: 150 },
];

export const SITES: Record<string, SiteCfg> = {
  "japan-like.com": {
    key: "japan-like",
    destinations: JP,
    holidayCC: "JP",
    currencies: ["JPY"],
    bloom: JP_BLOOM,
    sunriseSpots: [
      { name: "Tokyo Bay", lat: 35.63, lon: 139.79 },
      { name: "Mt Fuji area (Kawaguchiko)", lat: 35.5, lon: 138.77 },
      { name: "Kyoto (Kiyomizu ridge)", lat: 34.99, lon: 135.78 },
    ],
  },
  "korea-like.com": {
    key: "korea-like",
    destinations: [
      { name: "Seoul", lat: 37.57, lon: 126.98 },
      { name: "Busan", lat: 35.18, lon: 129.08 },
      { name: "Jeju", lat: 33.5, lon: 126.53 },
    ],
    holidayCC: "KR",
    currencies: ["KRW"],
    bloom: KR_BLOOM,
    sunriseSpots: [{ name: "Seongjasan sunrise, Jeju", lat: 33.46, lon: 126.94 }],
  },
  "taiwan-like.com": {
    key: "taiwan-like",
    destinations: [
      { name: "Taipei", lat: 25.03, lon: 121.57 },
      { name: "Taichung", lat: 24.15, lon: 120.68 },
      { name: "Tainan", lat: 22.99, lon: 120.21 },
      { name: "Kaohsiung", lat: 22.63, lon: 120.3 },
      { name: "Kenting", lat: 21.95, lon: 120.79 },
    ],
    holidayCC: "TW",
    currencies: ["TWD"],
    bloom: TW_BLOOM,
    sunriseSpots: [{ name: "Alishan Zhushan sunrise", lat: 23.51, lon: 120.79 }],
  },
  "hotel-like.co": {
    key: "hotel-like",
    destinations: [
      ...JP.slice(0, 4),
      { name: "Seoul", lat: 37.57, lon: 126.98 },
      { name: "Busan", lat: 35.18, lon: 129.08 },
      { name: "Taipei", lat: 25.03, lon: 121.57 },
    ],
    holidayCC: undefined, // multi-country site: holidays from each country page
    currencies: ["JPY", "KRW", "TWD"],
    bloom: [...JP_BLOOM, ...KR_BLOOM.slice(0, 1)],
  },
  "vietnam-like.com": {
    key: "vietnam-like",
    destinations: [
      { name: "Hanoi", lat: 21.03, lon: 105.85 },
      { name: "Ho Chi Minh City", lat: 10.82, lon: 106.63 },
      { name: "Da Nang", lat: 16.05, lon: 108.27 },
    ],
    holidayCC: "VN",
    currencies: ["VND"],
  },
  "cambodia-like.com": {
    key: "cambodia-like",
    destinations: [
      { name: "Siem Reap", lat: 13.36, lon: 103.86 },
      { name: "Phnom Penh", lat: 11.56, lon: 104.92 },
    ],
    holidayCC: "KH",
    currencies: ["KHR"],
  },
  "thailand-like.com": {
    key: "thailand-like",
    destinations: [
      { name: "Bangkok", lat: 13.76, lon: 100.5 },
      { name: "Chiang Mai", lat: 18.79, lon: 98.98 },
      { name: "Phuket", lat: 7.88, lon: 98.39 },
    ],
    holidayCC: "TH",
    currencies: ["THB"],
  },
  "indonesia-like.com": {
    key: "indonesia-like",
    destinations: [
      { name: "Bali", lat: -8.41, lon: 115.19 },
      { name: "Jakarta", lat: -6.21, lon: 106.85 },
    ],
    holidayCC: "ID",
    currencies: ["IDR"],
  },
  "philippines-like.com": {
    key: "philippines-like",
    destinations: [
      { name: "Manila", lat: 14.6, lon: 120.98 },
      { name: "Cebu", lat: 10.32, lon: 123.9 },
    ],
    holidayCC: "PH",
    currencies: ["PHP"],
  },
  "malaysia-like.com": {
    key: "malaysia-like",
    destinations: [
      { name: "Kuala Lumpur", lat: 3.14, lon: 101.69 },
      { name: "Penang", lat: 5.41, lon: 100.33 },
      { name: "Kota Kinabalu", lat: 5.98, lon: 116.07 },
    ],
    holidayCC: "MY",
    currencies: ["MYR"],
  },
  "singapore-like.com": {
    key: "singapore-like",
    destinations: [{ name: "Singapore", lat: 1.35, lon: 103.82 }],
    holidayCC: "SG",
    currencies: ["SGD"],
  },
  "laos-like.com": {
    key: "laos-like",
    destinations: [
      { name: "Luang Prabang", lat: 19.88, lon: 102.13 },
      { name: "Vientiane", lat: 17.97, lon: 102.63 },
    ],
    holidayCC: "LA",
    currencies: ["LAK"],
  },
  "taiwantrainprice.com": {
    key: "taiwantrainprice",
    destinations: [
      { name: "Taipei", lat: 25.03, lon: 121.57 },
      { name: "Taichung", lat: 24.15, lon: 120.68 },
      { name: "Kaohsiung", lat: 22.63, lon: 120.3 },
    ],
    holidayCC: "TW",
    currencies: ["TWD"],
  },
  "alishansunrise.com": {
    key: "alishansunrise",
    destinations: [
      { name: "Alishan", lat: 23.51, lon: 120.79 },
      { name: "Chiayi", lat: 23.48, lon: 120.45 },
    ],
    holidayCC: "TW",
    currencies: ["TWD"],
    sunriseSpots: [
      { name: "Alishan (Zhushan viewing platform)", lat: 23.51, lon: 120.79 },
      { name: "Chiayi city", lat: 23.48, lon: 120.45 },
      { name: "Yushan north peak viewpoint", lat: 23.47, lon: 120.96 },
    ],
  },
  "hakone-day-trip.com": {
    key: "hakone-day-trip",
    destinations: [
      { name: "Hakone", lat: 35.2, lon: 139.02 },
      { name: "Tokyo", lat: 35.68, lon: 139.69 },
      { name: "Kawaguchiko", lat: 35.5, lon: 138.77 },
    ],
    holidayCC: "JP",
    currencies: ["JPY"],
    bloom: JP_BLOOM.slice(0, 3),
    sunriseSpots: [{ name: "Lake Ashi dawn", lat: 35.2, lon: 139.02 }],
  },
};

// Fixed UTC offsets — none of these countries observe DST.
export const TZ_OFFSETS: Record<string, number> = {
  JP: 9 * 60,
  KR: 9 * 60,
  TW: 8 * 60,
  VN: 7 * 60,
  KH: 7 * 60,
  TH: 7 * 60,
  LA: 7 * 60,
  ID: 8 * 60, // WITA (Bali); Jakarta is +7 — site-level display chooses
  PH: 8 * 60,
  MY: 8 * 60,
  SG: 8 * 60,
};

export const ALL_CURRENCIES = [
  "JPY", "KRW", "TWD", "VND", "KHR", "THB", "LAK", "IDR", "PHP", "MYR", "SGD",
];
