#!/usr/bin/env node
// Local dev auth bridge & RS256 OIDC/JWKS server strictly for AOHYS_ENV=local.
//
// Provides:
//   1. Better Auth-compatible session endpoints (`/get-session`, `/api/auth/get-session`)
//      with persona switching (`admin` -> admin@aohys.local, `unauthorized` -> intruder@example.com,
//      `anonymous` -> null) via `aohys_local_persona` cookie or `/__local/persona`.
//   2. Real RS256 OIDC/JWKS + JWT minting (`/.well-known/openid-configuration`,
//      `/.well-known/jwks.json`, `/token`, `/api/auth/convex/token`) so Convex can
//      verify real RS256 JWTs locally without Google OAuth or production secrets.
//
// Security boundary:
//   - Refuses to start if AOHYS_ENV is set to anything other than "local".
//   - Refuses to bind to non-loopback hosts.
import {
  createHash,
  createPrivateKey,
  createSign,
  generateKeyPairSync,
} from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_PORTS, mkdir, writeJson, writePrivate } from "./util.mjs";

export const PERSONA_COOKIE_NAME = "aohys_local_persona";
export const VALID_PERSONAS = Object.freeze([
  "admin",
  "unauthorized",
  "anonymous",
]);

export const LOCAL_PERSONAS = Object.freeze({
  admin: Object.freeze({
    persona: "admin",
    id: "local_admin_01",
    sub: "local_admin_01",
    email: "admin@aohys.local",
    name: "AOHYS Local Admin",
    role: "admin",
  }),
  unauthorized: Object.freeze({
    persona: "unauthorized",
    id: "local_unauthorized_01",
    sub: "local_unauthorized_01",
    email: "intruder@example.com",
    name: "Unauthorized Local User",
    role: "unauthorized",
  }),
  anonymous: null,
});

function assertLocalEnvironment() {
  const envName = process.env.AOHYS_ENV?.trim();
  if (envName && envName !== "local") {
    throw new Error(
      `local-auth.mjs refuses to run when AOHYS_ENV="${envName}" (strictly requires AOHYS_ENV=local).`,
    );
  }
}

function assertLoopbackHost(host) {
  if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1") {
    throw new Error(
      `local-auth.mjs refuses to bind to non-loopback host "${host}".`,
    );
  }
}

function base64Url(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input, "utf8");
  return buf
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export function ensureKeyMaterial(stateDir) {
  mkdir(stateDir);
  const privPath = join(stateDir, "local-auth-private.pem");
  const jwkPath = join(stateDir, "local-auth-public.jwk.json");

  if (existsSync(privPath) && existsSync(jwkPath)) {
    const privateKeyPem = readFileSync(privPath, "utf8");
    const publicJwk = JSON.parse(readFileSync(jwkPath, "utf8"));
    return {
      privateKey: createPrivateKey(privateKeyPem),
      publicJwk,
      kid: publicJwk.kid,
    };
  }

  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const privateKeyPem = privateKey.export({ type: "pkcs8", format: "pem" });
  const exportedJwk = publicKey.export({ format: "jwk" });
  const kid = createHash("sha256")
    .update(`${exportedJwk.n}.${exportedJwk.e}`)
    .digest("base64url")
    .slice(0, 16);

  const publicJwk = {
    ...exportedJwk,
    kid,
    alg: "RS256",
    use: "sig",
  };

  writePrivate(privPath, String(privateKeyPem));
  writePrivate(jwkPath, `${JSON.stringify(publicJwk, null, 2)}\n`);
  return { privateKey, publicJwk, kid };
}

function personaStatePath(stateDir) {
  return join(stateDir, "local-persona.json");
}

export function readPersistedPersona(stateDir) {
  try {
    const parsed = JSON.parse(readFileSync(personaStatePath(stateDir), "utf8"));
    if (VALID_PERSONAS.includes(parsed?.persona)) {
      return parsed.persona;
    }
  } catch {
    // Default to admin when no persona file exists yet.
  }
  return "admin";
}

export function writePersistedPersona(stateDir, persona) {
  if (!VALID_PERSONAS.includes(persona)) {
    throw new Error(
      `invalid persona "${persona}" (expected one of: ${VALID_PERSONAS.join(", ")})`,
    );
  }
  writeJson(personaStatePath(stateDir), {
    persona,
    updatedAt: new Date().toISOString(),
  });
  return persona;
}

function parseCookies(cookieHeader) {
  const out = {};
  if (typeof cookieHeader !== "string" || !cookieHeader.trim()) return out;
  for (const part of cookieHeader.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

function resolveCookiePersona(request) {
  const cookies = parseCookies(request.headers.cookie);
  const raw = cookies[PERSONA_COOKIE_NAME];
  return VALID_PERSONAS.includes(raw) ? raw : null;
}

function resolveEffectivePersona(request, url, stateDir) {
  const queryPersona = url.searchParams.get("persona");
  if (queryPersona && VALID_PERSONAS.includes(queryPersona)) {
    return queryPersona;
  }
  const cookiePersona = resolveCookiePersona(request);
  if (cookiePersona) return cookiePersona;
  return readPersistedPersona(stateDir);
}

function buildBetterAuthSession(persona) {
  const account = LOCAL_PERSONAS[persona];
  if (!account) return null;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  return {
    session: {
      id: `local_session_${account.persona}`,
      userId: account.id,
      token: `local-dev-session-${account.persona}`,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    },
    user: {
      id: account.id,
      email: account.email,
      name: account.name,
      emailVerified: true,
      role: account.role,
    },
  };
}

export function mintLocalJwt({
  persona = "admin",
  issuer,
  privateKey,
  kid,
  ttlSeconds = 3600,
}) {
  if (!VALID_PERSONAS.includes(persona)) {
    throw new Error(
      `unknown local persona "${persona}" (expected one of: ${VALID_PERSONAS.join(", ")})`,
    );
  }
  const account = LOCAL_PERSONAS[persona];
  if (!account) {
    throw new Error("cannot mint JWT for anonymous persona");
  }

  const now = Math.floor(Date.now() / 1000);
  const clampedTtl = Math.min(Math.max(Number(ttlSeconds) || 3600, 60), 86400);
  const exp = now + clampedTtl;

  const header = { alg: "RS256", typ: "JWT", kid };
  const payload = {
    iss: issuer,
    sub: account.sub,
    aud: "aohys-local-dev",
    iat: now,
    nbf: now - 5,
    exp,
    email: account.email,
    email_verified: true,
    name: account.name,
    role: account.role,
  };

  const signingInput = `${base64Url(JSON.stringify(header))}.${base64Url(JSON.stringify(payload))}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(privateKey);
  const token = `${signingInput}.${base64Url(signature)}`;

  return {
    token,
    account,
    issuer,
    aud: "aohys-local-dev",
    issuedAt: new Date(now * 1000).toISOString(),
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

function loopbackCorsHeaders(request) {
  const origin = request.headers.origin;
  if (!origin) return {};
  try {
    const parsed = new URL(origin);
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return {
        "access-control-allow-origin": origin,
        "access-control-allow-credentials": "true",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "content-type, authorization",
        vary: "origin",
      };
    }
  } catch {
    return {};
  }
  return {};
}

function sendJson(response, status, body, extraHeaders = {}) {
  const payload = `${JSON.stringify(body)}\n`;
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    ...extraHeaders,
  });
  response.end(payload);
}

function readRequestJson(request) {
  return new Promise((resolvePromise, reject) => {
    const chunks = [];
    let totalBytes = 0;
    request.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > 64 * 1024) {
        reject(new Error("request body too large"));
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolvePromise({});
        return;
      }
      try {
        resolvePromise(JSON.parse(raw));
      } catch {
        reject(new Error("invalid JSON body"));
      }
    });
    request.on("error", reject);
  });
}

function buildPersonaCookie(persona) {
  return `${PERSONA_COOKIE_NAME}=${encodeURIComponent(persona)}; Path=/; HttpOnly; SameSite=Lax`;
}

function isSafeRelativeRedirect(target) {
  return (
    typeof target === "string" &&
    target.startsWith("/") &&
    !target.startsWith("//")
  );
}

export function createLocalAuthServer({
  port = DEFAULT_PORTS.auth,
  host = "127.0.0.1",
  stateDir,
}) {
  assertLocalEnvironment();
  assertLoopbackHost(host);

  const issuer = `http://${host}:${port}`;
  const { privateKey, publicJwk, kid } = ensureKeyMaterial(stateDir);

  const server = createServer(async (request, response) => {
    const cors = loopbackCorsHeaders(request);
    if (request.method === "OPTIONS") {
      response.writeHead(204, cors);
      response.end();
      return;
    }

    const url = new URL(request.url ?? "/", issuer);
    const pathname = url.pathname;

    if (request.method === "GET" && pathname === "/health") {
      const activePersona = readPersistedPersona(stateDir);
      sendJson(
        response,
        200,
        {
          service: "aohys-local-auth",
          status: "ok",
          env: "local",
          issuer,
          kid,
          activePersona,
          account: LOCAL_PERSONAS[activePersona],
          personas: VALID_PERSONAS,
        },
        cors,
      );
      return;
    }

    if (
      request.method === "GET" &&
      (pathname === "/get-session" || pathname === "/api/auth/get-session")
    ) {
      const persona = resolveEffectivePersona(request, url, stateDir);
      sendJson(response, 200, buildBetterAuthSession(persona), cors);
      return;
    }

    if (request.method === "GET" && pathname === "/__local/persona") {
      const activePersona = readPersistedPersona(stateDir);
      const cookiePersona = resolveCookiePersona(request);
      const effectivePersona = cookiePersona ?? activePersona;
      sendJson(
        response,
        200,
        {
          activePersona,
          cookiePersona,
          effectivePersona,
          account: LOCAL_PERSONAS[effectivePersona],
          personas: VALID_PERSONAS,
        },
        cors,
      );
      return;
    }

    if (request.method === "POST" && pathname === "/__local/persona") {
      try {
        const body = await readRequestJson(request);
        const nextPersona =
          body?.persona ?? url.searchParams.get("persona") ?? "";
        writePersistedPersona(stateDir, nextPersona);
        sendJson(
          response,
          200,
          {
            ok: true,
            persona: nextPersona,
            account: LOCAL_PERSONAS[nextPersona],
          },
          {
            ...cors,
            "set-cookie": buildPersonaCookie(nextPersona),
          },
        );
      } catch (error) {
        sendJson(response, 400, { error: error.message }, cors);
      }
      return;
    }

    if (request.method === "GET" && pathname === "/__local/persona/switch") {
      const nextPersona = url.searchParams.get("persona") ?? "";
      if (!VALID_PERSONAS.includes(nextPersona)) {
        sendJson(
          response,
          400,
          {
            error: `invalid persona "${nextPersona}" (expected one of: ${VALID_PERSONAS.join(", ")})`,
          },
          cors,
        );
        return;
      }
      writePersistedPersona(stateDir, nextPersona);
      const redirect = url.searchParams.get("redirect");
      if (isSafeRelativeRedirect(redirect)) {
        response.writeHead(302, {
          ...cors,
          "cache-control": "no-store",
          location: redirect,
          "set-cookie": buildPersonaCookie(nextPersona),
        });
        response.end();
        return;
      }
      sendJson(
        response,
        200,
        {
          ok: true,
          persona: nextPersona,
          account: LOCAL_PERSONAS[nextPersona],
        },
        {
          ...cors,
          "set-cookie": buildPersonaCookie(nextPersona),
        },
      );
      return;
    }

    if (
      request.method === "POST" &&
      (pathname === "/sign-out" || pathname === "/api/auth/sign-out")
    ) {
      writePersistedPersona(stateDir, "anonymous");
      sendJson(
        response,
        200,
        { success: true },
        {
          ...cors,
          "set-cookie": buildPersonaCookie("anonymous"),
        },
      );
      return;
    }

    if (
      request.method === "GET" &&
      pathname === "/.well-known/openid-configuration"
    ) {
      sendJson(
        response,
        200,
        {
          issuer,
          jwks_uri: `${issuer}/.well-known/jwks.json`,
          id_token_signing_alg_values_supported: ["RS256"],
          response_types_supported: ["id_token"],
          subject_types_supported: ["public"],
        },
        cors,
      );
      return;
    }

    if (request.method === "GET" && pathname === "/.well-known/jwks.json") {
      sendJson(response, 200, { keys: [publicJwk] }, cors);
      return;
    }

    if (request.method === "GET" && pathname === "/accounts") {
      sendJson(
        response,
        200,
        {
          issuer,
          personas: LOCAL_PERSONAS,
        },
        cors,
      );
      return;
    }

    if (
      request.method === "GET" &&
      (pathname === "/token" || pathname === "/api/auth/convex/token")
    ) {
      const persona = resolveEffectivePersona(request, url, stateDir);
      const ttl = Number(url.searchParams.get("ttl") ?? "3600");
      if (persona === "anonymous") {
        sendJson(
          response,
          401,
          { error: "Authentication is required for token issuance." },
          cors,
        );
        return;
      }
      try {
        const minted = mintLocalJwt({
          persona,
          issuer,
          privateKey,
          kid,
          ttlSeconds: ttl,
        });
        sendJson(response, 200, minted, cors);
      } catch (error) {
        sendJson(response, 400, { error: error.message }, cors);
      }
      return;
    }

    if (request.method !== "GET" && request.method !== "POST") {
      sendJson(response, 405, { error: "Method Not Allowed" }, cors);
      return;
    }

    sendJson(response, 404, { error: "Not Found" }, cors);
  });

  return { server, issuer, kid };
}

export async function startLocalAuthServer(options) {
  const { server, issuer, kid } = createLocalAuthServer(options);
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? DEFAULT_PORTS.auth;
  await new Promise((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolvePromise();
    });
  });
  return { server, issuer, kid };
}

function parseCliArgs(argv) {
  const out = {
    port: DEFAULT_PORTS.auth,
    host: "127.0.0.1",
    stateDir: null,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--port") out.port = Number(argv[++index]);
    else if (token === "--host") out.host = argv[++index];
    else if (token === "--state-dir") out.stateDir = resolve(argv[++index]);
  }
  if (!out.stateDir) {
    throw new Error("local-auth.mjs requires --state-dir <path>");
  }
  return out;
}

const isEntrypoint =
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  const args = parseCliArgs(process.argv.slice(2));
  startLocalAuthServer(args)
    .then(({ issuer, kid }) => {
      console.log(
        `[local-auth] AOHYS local auth bridge + OIDC/JWKS listening at ${issuer} (kid ${kid})`,
      );
    })
    .catch((error) => {
      console.error(`[local-auth] failed: ${error.message}`);
      process.exit(1);
    });
}
