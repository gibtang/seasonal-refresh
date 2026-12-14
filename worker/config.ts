// Site configuration — data lives in config.json (shared with scripts/climate-pull.mjs).
import configJson from "./config.json";

export type Dest = { name: string; lat: number; lon: number; tzOffsetMin?: number };

export type BloomBase = {
  city: string;
  lat: number;
  lon: number;
  baseFirst: string; // 30-yr average first bloom, MM-DD
  baseFull: string; // 30-yr average full bloom, MM-DD
  gddFirst: number; // cumulative positive daily-mean degrees C triggering first bloom
};

export type SiteCfg = {
  key: string;
  destinations: Dest[];
  holidayCC?: string;
  holidayGoogle?: string; // Google Calendar region id
  currencies?: string[];
  bloom?: BloomBase[];
  sunriseSpots?: Dest[];
  climateLocs?: Dest[];
};

// Own config file, authored in-repo: structural cast at a single reviewed boundary.
export const SITES = configJson.SITES as unknown as Record<string, SiteCfg>;
export const TZ_OFFSETS: Record<string, number> = configJson.TZ_OFFSETS;
export const ALL_CURRENCIES: string[] = configJson.ALL_CURRENCIES;
