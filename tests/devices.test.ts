import { describe, expect, it } from "vitest";
import { detectDevice, isBot } from "@/lib/devices";

const UA = {
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  androidPhone:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36",
  androidTablet:
    "Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
  ipad: "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
  headlessChrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0 Safari/537.36",
  googlebot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
};

describe("detectDevice", () => {
  it("classifies phones, tablets and computers", () => {
    expect(detectDevice(UA.iphone)).toBe("mobile");
    expect(detectDevice(UA.androidPhone)).toBe("mobile");
    expect(detectDevice(UA.androidTablet)).toBe("tablet");
    expect(detectDevice(UA.ipad)).toBe("tablet");
    expect(detectDevice(UA.windows)).toBe("desktop");
    expect(detectDevice(UA.mac)).toBe("desktop");
  });
  it("returns unknown for a missing or odd header", () => {
    expect(detectDevice(null)).toBe("unknown");
    expect(detectDevice("")).toBe("unknown");
    expect(detectDevice("SomethingElse/1.0")).toBe("unknown");
  });
});

describe("isBot", () => {
  it("spots crawlers and command-line clients", () => {
    expect(isBot(UA.googlebot)).toBe(true);
    expect(isBot("curl/8.4.0")).toBe(true);
    expect(isBot("python-requests/2.31")).toBe(true);
  });
  it("does not treat browsers (including headless test browsers) as bots", () => {
    expect(isBot(UA.windows)).toBe(false);
    expect(isBot(UA.iphone)).toBe(false);
    expect(isBot(UA.headlessChrome)).toBe(false);
    expect(isBot(null)).toBe(false);
  });
});
