import { expect, it } from "vitest";
import { base64UrlCases } from "../shared/base64url-cases";

base64UrlCases();

it("passe, dans le runtime de Cloudflare, par les fonctions natives", () => {
  expect(typeof (Uint8Array as unknown as { fromBase64?: unknown }).fromBase64).toBe("function");
  expect(typeof (new Uint8Array() as unknown as { toBase64?: unknown }).toBase64).toBe("function");
});
