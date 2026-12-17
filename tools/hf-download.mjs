// Authenticated, verified download of one gated Hugging Face source file.
//
// The token travels only in an Authorization header, and only to the exact
// origin https://huggingface.co. Redirects are followed by hand so the header
// is never forwarded to a CDN or any other host, and every hop must be HTTPS.
// The body is streamed to <dest>.part while it is hashed; it becomes <dest>
// only when its SHA-256 matches SHA256SUMS and its length metadata.csv size_bytes.
// Every thrown message passes through redact(), so it names the record but
// never the token, a request header or any URL.
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { rename, rm } from "node:fs/promises";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

export const HF_ORIGIN = "https://huggingface.co";
export const DEFAULT_MAX_HOPS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const SHA256 = /^[0-9a-f]{64}$/;

export class HfAccessError extends Error {
  constructor(message) {
    super(message);
    this.name = "HfAccessError";
  }
}

export class HfDownloadError extends Error {
  constructor(message) {
    super(message);
    this.name = "HfDownloadError";
  }
}

// Replace the token value and every http(s) URL with <redacted>.
export function redact(text, token) {
  let value = String(text ?? "");
  if (typeof token === "string" && token.length > 0) value = value.split(token).join("<redacted>");
  return value.replace(/https?:\/\/\S+/g, "<redacted>");
}

async function discard(response) {
  try {
    await response.body?.cancel();
  } catch {
    // The body is not needed; a failure to cancel it changes nothing.
  }
}

function parseHop(value, base, label, token) {
  let url;
  try {
    url = base === undefined ? new URL(value) : new URL(value, base);
  } catch {
    throw new HfDownloadError(redact(`Source URL for ${label} is not a valid URL`, token));
  }
  if (url.protocol !== "https:") {
    throw new HfDownloadError(redact(`Refusing a non-HTTPS source location for ${label}`, token));
  }
  if (url.username || url.password) {
    throw new HfDownloadError(redact(`Refusing a source location with embedded credentials for ${label}`, token));
  }
  return url;
}

export async function downloadVerified({
  url,
  token,
  expectedSha256,
  expectedBytes,
  dest,
  recordId = "the source file",
  fetchImpl = globalThis.fetch,
  maxHops = DEFAULT_MAX_HOPS,
}) {
  const label = String(recordId);
  const fail = (message) => new HfDownloadError(redact(message, token));
  if (!SHA256.test(expectedSha256 ?? "") || !Number.isSafeInteger(expectedBytes) || expectedBytes < 0) {
    throw fail(`Expected SHA-256 and size for ${label} are missing or invalid`);
  }
  if (typeof dest !== "string" || !dest) throw fail(`A destination path for ${label} is required`);
  if (typeof fetchImpl !== "function") throw fail("A fetch implementation is required");
  const hasToken = typeof token === "string" && token.length > 0;

  let hop = parseHop(url, undefined, label, token);
  let response;
  for (let redirects = 0; ; redirects += 1) {
    const headers = {};
    if (hasToken && hop.origin === HF_ORIGIN) headers.authorization = `Bearer ${token}`;
    try {
      response = await fetchImpl(hop.href, { redirect: "manual", headers });
    } catch (error) {
      throw fail(`Source download failed for ${label}: ${error?.message ?? error}`);
    }
    if (!REDIRECT_STATUSES.has(response.status)) break;
    await discard(response);
    const location = response.headers.get("location");
    if (!location) throw fail(`Source redirect without a location for ${label}`);
    if (redirects >= maxHops) throw fail(`Too many redirects for ${label} (more than ${maxHops})`);
    hop = parseHop(location, hop, label, token);
  }

  if (response.status === 401 || response.status === 403) {
    await discard(response);
    throw new HfAccessError(redact(`Approved Hugging Face access is required for ${label}`, token));
  }
  if (response.status < 200 || response.status > 299) {
    await discard(response);
    throw fail(`Source download failed for ${label} (HTTP ${response.status})`);
  }

  const part = `${dest}.part`;
  const mismatch = () => fail(`Source bytes for ${label} do not match SHA256SUMS`);
  const digest = createHash("sha256");
  let received = 0;
  let oversized = false;
  await rm(part, { force: true });
  try {
    const counter = new Transform({
      transform(chunk, _encoding, callback) {
        received += chunk.length;
        if (received > expectedBytes) {
          oversized = true;
          callback(new Error("oversized"));
          return;
        }
        digest.update(chunk);
        callback(null, chunk);
      },
    });
    const body = response.body ? Readable.fromWeb(response.body) : Readable.from([]);
    await pipeline(body, counter, createWriteStream(part, { flags: "wx" }));
  } catch (error) {
    await rm(part, { force: true });
    if (oversized) throw mismatch();
    throw fail(`Source download failed for ${label}: ${error?.message ?? error}`);
  }
  if (received !== expectedBytes || digest.digest("hex") !== expectedSha256) {
    await rm(part, { force: true });
    throw mismatch();
  }
  try {
    await rename(part, dest);
  } catch (error) {
    await rm(part, { force: true });
    throw fail(`Could not keep the verified source for ${label}: ${error?.message ?? error}`);
  }
  return { bytes: received, sha256: expectedSha256 };
}
