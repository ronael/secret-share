import { describe, expect, it } from "vitest";
import { inAppBrowser } from "../../src/client/core/in-app-browser";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko)";

describe("navigateur intégré à une application", () => {
  it.each([
    ["Safari sur iPhone", `${IPHONE} Version/18.2 Mobile/15E148 Safari/604.1`],
    ["Chrome sur iPhone", `${IPHONE} CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1`],
    ["Firefox sur iPhone", `${IPHONE} FxiOS/133.0 Mobile/15E148 Safari/605.1.15`],
    ["Chrome sur Android", `${ANDROID} Chrome/131.0.6778.135 Mobile Safari/537.36`],
    ["Safari sur Mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15"],
  ])("ne se trompe pas sur %s", (_, userAgent) => {
    expect(inAppBrowser(userAgent)).toBeNull();
  });

  it.each([
    ["Instagram sur iPhone", `${IPHONE} Mobile/15E148 Instagram 361.0.0.35.82 (iPhone16,2; iOS 18_2; fr_FR; fr; scale=3.00; 1290x2796)`],
    ["Facebook sur iPhone", `${IPHONE} Mobile/15E148 [FBAN/FBIOS;FBAV/495.0.0.45.109;FBBV/680000000;FBDV/iPhone16,2;FBMD/iPhone;FBSN/iOS;FBSV/18.2]`],
    ["une vue web sur iPhone", `${IPHONE} Mobile/15E148`],
  ])("reconnaît %s", (_, userAgent) => {
    expect(inAppBrowser(userAgent)).toBe("ios");
  });

  it("reconnaît une vue web sur Android", () => {
    const webView = "Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 Instagram 361.0.0.35.82 Android";
    expect(inAppBrowser(webView)).toBe("android");
  });
});
