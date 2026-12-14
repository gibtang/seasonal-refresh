// End-to-end THSRC detector test: fingerprint stability + change sensitivity
// against the real API response shape (network stubbed, fixture from live API).
import { afterEach, describe, expect, it, vi } from "vitest";
import { thsrcCheck } from "../worker/fetchers";
import type { ThsrcSearchData } from "../worker/pure";
import { thsrcFixture as fixture } from "./fixtures/thsrc-fixture";

const okResp = (body: unknown) => ({ ok: true, json: async () => body }) as unknown as Response;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("thsrcCheck", () => {
  it("posts the station-name/HH:MM form the THSR API accepts", async () => {
    const fetchMock = vi.fn(async () => okResp(fixture));
    vi.stubGlobal("fetch", fetchMock);
    await thsrcCheck("https://example.invalid/Search");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://example.invalid/Search");
    expect(init.method).toBe("POST");
    const body = String(init.body);
    expect(body).toContain("StartStation=TaiPei");
    expect(body).toContain("EndStation=TaiZhong");
    expect(body).toMatch(/OutWardSearchDate=\d{4}%2F\d{2}%2F\d{2}/);
    expect(body).toContain("OutWardSearchTime=08%3A00");
    expect((init.headers as Record<string, string>)["X-Requested-With"]).toBe("XMLHttpRequest");
  });

  it("fingerprint is stable across identical responses", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => okResp(fixture)));
    const a = await thsrcCheck();
    const b = await thsrcCheck();
    expect(a.summary).toBe(b.summary);
    expect(a.trainCount).toBe(3);
    expect(a.fareLines).toEqual(["Business $1250/$625", "Coach $700/$350", "Unreserved $675/$335"]);
  });

  it("a single changed departure time produces a different fingerprint", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => okResp(fixture)));
    const before = await thsrcCheck();
    vi.unstubAllGlobals();
    const drifted = JSON.parse(JSON.stringify(fixture)) as ThsrcSearchData;
    drifted.data!.DepartureTable!.TrainItem![0].DepartureTime = "06:27";
    vi.stubGlobal("fetch", vi.fn(async () => okResp(drifted)));
    const after = await thsrcCheck();
    expect(after.summary).not.toBe(before.summary);
  });

  it("a fare change alone produces a different fingerprint", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => okResp(fixture)));
    const before = await thsrcCheck();
    vi.unstubAllGlobals();
    const repriced = JSON.parse(JSON.stringify(fixture)) as ThsrcSearchData;
    repriced.data!.PriceTable!.Coach = ["$720", "$360"];
    vi.stubGlobal("fetch", vi.fn(async () => okResp(repriced)));
    const after = await thsrcCheck();
    expect(after.summary).not.toBe(before.summary);
    expect(after.fareLines).toContain("Coach $720/$360");
  });

  it("rejects responses missing the departure table", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => okResp({ success: false })));
    await expect(thsrcCheck()).rejects.toThrow("missing DepartureTable");
  });
});
