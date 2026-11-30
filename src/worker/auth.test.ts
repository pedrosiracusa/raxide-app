import { describe, expect, it } from "vitest";
import { signSessionToken, verifyGoogleIdToken, verifySessionToken } from "./auth";

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

describe("session token HMAC-SHA256", () => {
  const secret = "super-secret-test-key";

  it("assina e valida um token de sessão dentro da validade", async () => {
    const now = 1_700_000_000;
    const token = await signSessionToken("admin@casa199.com.br", secret, now);
    const payload = await verifySessionToken(token, secret, now + 60);

    expect(payload).not.toBeNull();
    expect(payload?.email).toBe("admin@casa199.com.br");
  });

  it("rejeita token adulterado ou assinado com segredo diferente", async () => {
    const now = 1_700_000_000;
    const token = await signSessionToken("admin@casa199.com.br", secret, now);
    const [payloadPart] = token.split(".");
    const tampered = `${payloadPart}.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`;

    expect(await verifySessionToken(tampered, secret, now + 60)).toBeNull();
    expect(await verifySessionToken(token, "wrong-secret", now + 60)).toBeNull();
  });

  it("rejeita token expirado", async () => {
    const now = 1_700_000_000;
    const token = await signSessionToken("admin@casa199.com.br", secret, now);

    expect(await verifySessionToken(token, secret, now + 60 * 60 * 24 * 8)).toBeNull();
  });
});

describe("verifyGoogleIdToken RS256", () => {
  it("valida um id_token assinado com chave RSA e rejeita aud ou expiração inválidos", async () => {
    const keyPair = (await crypto.subtle.generateKey(
      {
        name: "RSASSA-PKCS1-v1_5",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;

    const publicJwk = (await crypto.subtle.exportKey("jwk", keyPair.publicKey)) as JsonWebKey;
    const kid = "test-key-1";
    const now = Math.floor(Date.now() / 1000);

    const header = toBase64Url(
      new TextEncoder().encode(JSON.stringify({ alg: "RS256", kid, typ: "JWT" })),
    );
    const payload = toBase64Url(
      new TextEncoder().encode(
        JSON.stringify({
          iss: "https://accounts.google.com",
          aud: "client-123.apps.googleusercontent.com",
          sub: "google-sub-1",
          email: "pedro@casa199.com.br",
          email_verified: true,
          exp: now + 3600,
        }),
      ),
    );
    const signingInput = new TextEncoder().encode(`${header}.${payload}`);
    const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keyPair.privateKey, signingInput);
    const jwt = `${header}.${payload}.${toBase64Url(new Uint8Array(sig))}`;

    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ keys: [{ ...publicJwk, kid, alg: "RS256" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });

    const verified = await verifyGoogleIdToken(
      jwt,
      "client-123.apps.googleusercontent.com",
      mockFetch,
      now,
    );
    expect(verified.email).toBe("pedro@casa199.com.br");

    await expect(
      verifyGoogleIdToken(jwt, "other-client-id", mockFetch, now),
    ).rejects.toThrow(/Audiência/);

    await expect(
      verifyGoogleIdToken(jwt, "client-123.apps.googleusercontent.com", mockFetch, now + 4000),
    ).rejects.toThrow(/expirado/);
  });
});
