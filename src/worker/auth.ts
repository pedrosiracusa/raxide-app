const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 dias
export const SESSION_COOKIE_NAME = "raxide_session";

interface GoogleJwk extends JsonWebKey {
  kid: string;
  alg?: string;
}

interface GoogleJwtHeader {
  alg: string;
  kid: string;
  typ?: string;
}

export interface GoogleIdTokenPayload {
  iss: string;
  aud: string;
  sub: string;
  email: string;
  email_verified: boolean;
  exp: number;
  iat?: number;
  name?: string;
}

export interface SessionPayload {
  email: string;
  exp: number;
}

let cachedJwks: { keys: GoogleJwk[]; fetchedAt: number } | null = null;
const JWKS_CACHE_MS = 1000 * 60 * 60; // 1 hora

function base64UrlToUint8Array(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeJsonPart<T>(part: string): T {
  const bytes = base64UrlToUint8Array(part);
  const json = new TextDecoder().decode(bytes);
  return JSON.parse(json) as T;
}

async function fetchGoogleJwks(forceRefresh: boolean, fetchFn: typeof fetch): Promise<GoogleJwk[]> {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && now - cachedJwks.fetchedAt < JWKS_CACHE_MS) {
    return cachedJwks.keys;
  }

  const res = await fetchFn(GOOGLE_JWKS_URL);
  if (!res.ok) {
    throw new Error(`Falha ao buscar JWKS do Google: HTTP ${res.status}`);
  }
  const data = (await res.json()) as { keys?: GoogleJwk[] };
  if (!Array.isArray(data.keys)) {
    throw new Error("Resposta JWKS inválida");
  }
  cachedJwks = { keys: data.keys, fetchedAt: now };
  return data.keys;
}

export async function verifyGoogleIdToken(
  idToken: string,
  expectedClientId: string,
  fetchFn: typeof fetch = fetch,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<GoogleIdTokenPayload> {
  const parts = idToken.split(".");
  if (parts.length !== 3) {
    throw new Error("Token JWT malformado");
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeJsonPart<GoogleJwtHeader>(headerB64);
  const payload = decodeJsonPart<GoogleIdTokenPayload>(payloadB64);

  if (header.alg !== "RS256" || !header.kid) {
    throw new Error("Algoritmo ou kid inválido no token Google");
  }

  if (payload.iss !== "https://accounts.google.com" && payload.iss !== "accounts.google.com") {
    throw new Error("Emissor (iss) inválido");
  }

  if (!expectedClientId || payload.aud !== expectedClientId) {
    throw new Error("Audiência (aud) divergente");
  }

  if (typeof payload.exp !== "number" || payload.exp <= nowSec) {
    throw new Error("Token Google expirado");
  }

  if (!payload.email_verified || typeof payload.email !== "string" || !payload.email) {
    throw new Error("E-mail Google não verificado");
  }

  let keys = await fetchGoogleJwks(false, fetchFn);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await fetchGoogleJwks(true, fetchFn);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) {
    throw new Error("Chave pública Google não encontrada para o kid informado");
  }

  const cryptoKey = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );

  const signedData = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signature = base64UrlToUint8Array(signatureB64);

  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", cryptoKey, signature, signedData);
  if (!valid) {
    throw new Error("Assinatura do token Google inválida");
  }

  return payload;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function signSessionToken(
  email: string,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<string> {
  const payload: SessionPayload = {
    email,
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const payloadB64 = uint8ArrayToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64));
  const sigB64 = uint8ArrayToBase64Url(new Uint8Array(sig));
  return `${payloadB64}.${sigB64}`;
}

export async function verifySessionToken(
  token: string,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<SessionPayload | null> {
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [payloadB64, sigB64] = parts;
  try {
    const key = await importHmacKey(secret);
    const sigBytes = base64UrlToUint8Array(sigB64);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes,
      new TextEncoder().encode(payloadB64),
    );
    if (!valid) return null;

    const payload = decodeJsonPart<SessionPayload>(payloadB64);
    if (typeof payload.email !== "string" || typeof payload.exp !== "number") return null;
    if (payload.exp <= nowSec) return null;
    return payload;
  } catch {
    return null;
  }
}

export function buildSessionCookieHeader(
  token: string,
  isSecure: boolean,
  maxAge = SESSION_TTL_SECONDS,
): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  if (isSecure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function isSecureRequest(urlStr: string): boolean {
  try {
    const url = new URL(urlStr);
    return url.protocol === "https:";
  } catch {
    return true;
  }
}
