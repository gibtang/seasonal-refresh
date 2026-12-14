// Payload-contract tests for fetchers that hit Open-Meteo (network stubbed).
import { afterEach, describe, expect, it, vi } from "vitest";
import { SITES } from "../worker/config";
import { forecast } from "../worker/fetchers";

const okResp = (body: unknown) => ({ ok: true, json: async () => body }) as unknown as Response;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("forecast payload contract", () => {
  it("carries the Open-Meteo attribution on every forecast payload", async () => {
    const block = {
      time: ["2026-12-16", "2026-12-17"],
      temperature_2m_max: [18.4, 19.1],
      temperature_2m_min: [11.2, 10.8],
      precipitation_probability_max: [10, 60],
    };
    // Multi-coordinate call: one object per destination (Bali WITA +8, Jakarta WIB +7).
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        okResp([
          { latitude: -8.41, utc_offset_seconds: 28800, daily: block },
          { latitude: -6.21, utc_offset_seconds: 25200, daily: block },
        ])
      )
    );

    const payload = (await forecast(SITES["indonesia-like.com"])) as {
      locations: { location: string; utcOffsetMin: number; days: { date: string; tMaxC: number }[] }[];
      source: string;
      attribution: { text: string; url: string };
    };

    expect(payload.source).toContain("Open-Meteo");
    expect(payload.attribution.text).toBe("Weather data by Open-Meteo.com");
    expect(payload.attribution.url).toBe("https://open-meteo.com/");
    expect(payload.locations.map((l) => l.location)).toEqual(["Bali", "Jakarta"]);
    expect(payload.locations[0].days[0]).toEqual({ date: "2026-12-16", tMaxC: 18.4, tMinC: 11.2, rainProbPct: 10 });
  });

  it("marks a location as errored when its block is missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => okResp([{ latitude: -8.41, utc_offset_seconds: 28800, daily: { time: [], temperature_2m_max: [], temperature_2m_min: [], precipitation_probability_max: [] } }]))
    );
    const payload = (await forecast(SITES["indonesia-like.com"])) as { locations: { location: string; error?: string }[] };
    expect(payload.locations[0].error).toBeUndefined();
    expect(payload.locations[1].error).toBe("response missing this location");
  });
});
