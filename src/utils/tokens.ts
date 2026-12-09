// Shipped behaviour: tiktoken is only a devDependency, so the published
// package does not bring it along (entry.test.ts pins it out of
// `dependencies`). The bundle loads it through createRequire, which esbuild
// leaves as a runtime lookup that walks up node_modules from the install
// location -- so an installed ctxlint normally counts with approximateTokens
// below (chars/4, dense scripts at 1 token per codepoint), but uses cl100k_base
// whenever tiktoken is resolvable from there (for example, the host project
// depends on it and npm hoisted it). Counts therefore depend on the
// environment; tokenizerName() reports which counter is in use so output never
// claims cl100k for an estimate.
//
// Where tiktoken DOES resolve -- including this repo's own tests and dev
// runs -- counts come from cl100k_base (tiktoken's encoding for 'gpt-4'). Its
// ~5MB WASM is loaded lazily, on the first countTokens() call, so `--version`
// / `--help` never pay for it; that first call loads synchronously, so no count is served
// before the encoder is ready.
//
// Accuracy: both are proxies for Claude's unpublished tokenizer. Expect
// cl100k to diverge ~10-20% on prose and more on code, and the estimate to
// diverge further. Token budgets compared against these counts are soft
// estimates of Claude-loaded context, not exact costs; thresholds downstream
// should carry that tolerance, not treat counts as exact.

import { createRequire } from 'node:module';

interface Encoder {
  encode: (text: string) => ArrayLike<number>;
  free: () => void;
}

type EncodingForModel = (model: string) => Encoder;

let encodingForModel: EncodingForModel | null = null;
let loadAttempted = false;
let encoder: Encoder | null = null;
let _keepAlive = false;

function loadEncodingForModel(): EncodingForModel | null {
  if (loadAttempted) return encodingForModel;
  loadAttempted = true;
  try {
    // Synchronous require so countTokens stays sync. tiktoken ships CJS.
    const req = createRequire(import.meta.url);
    const tiktoken = req('tiktoken') as { encoding_for_model: EncodingForModel };
    encodingForModel = tiktoken.encoding_for_model;
  } catch {
    // tiktoken not installed / not resolvable — stick with char-based fallback
  }
  return encodingForModel;
}

function getEncoder(): Encoder | null {
  if (encoder) return encoder;
  const loader = loadEncodingForModel();
  if (!loader) return null;
  try {
    encoder = loader('gpt-4');
  } catch {
    // Defensive hardening: encoding_for_model has no known throw path once
    // the require succeeded, but if it ever does throw, disable tiktoken for
    // the rest of the process rather than re-running a throwing constructor
    // on every countTokens call.
    encodingForModel = null;
    return null;
  }
  return encoder;
}

// Fallback estimate for when tiktoken is unavailable. ~4 chars per BPE token
// holds for English prose and code, but many scripts encode at roughly one
// token per codepoint, so a flat length/4 undercounts them 3-4x -- enough for
// such a CLAUDE.md to sail under every token budget. Those dense scripts count
// as 1 token each; everything else at 1/4.
//
// Coverage: \p{Script=Han} already includes the CJK Unified Ideographs
// Extensions (Ext A-G are all Han). Hiragana/Katakana/Hangul are the JP/KR
// syllabaries. Thai and the major Brahmic scripts (Devanagari/Bengali/Tamil)
// were previously dropped into the prose bucket and under-counted; they encode
// ~1 token/codepoint too.
// Deliberately conservative: scripts that tokenize closer to prose
// (Latin-extended, Cyrillic, Greek) are intentionally NOT added, and adding a
// script can only raise the estimate, never lower it -- so the budget check
// stays at worst conservative on this fallback path.
const DENSE_SCRIPT_RE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Tamil}]/gu;

export function approximateTokens(text: string): number {
  if (!text) return 0;
  const dense = text.match(DENSE_SCRIPT_RE)?.length ?? 0;
  return dense + Math.ceil((text.length - dense) / 4);
}

export function countTokens(text: string): number {
  if (!text) return 0;
  const enc = getEncoder();
  if (!enc) {
    return approximateTokens(text);
  }
  try {
    return enc.encode(text).length;
  } catch {
    return approximateTokens(text);
  }
}

// Which counter countTokens() uses in this process: 'cl100k_base' when tiktoken
// resolved and its encoder built, 'estimate' when counts come from
// approximateTokens. Reporters print this instead of assuming cl100k. Calling
// it loads tiktoken if it has not loaded yet (the same lazy load countTokens
// does), so call it after counting, not on a path that must stay cheap.
export function tokenizerName(): 'cl100k_base' | 'estimate' {
  return getEncoder() ? 'cl100k_base' : 'estimate';
}

export function freeEncoder(): void {
  if (encoder && !_keepAlive) {
    encoder.free();
    encoder = null;
  }
}

// For long-running processes (MCP server): keep the encoder alive to avoid
// re-creating the ~4MB WASM instance on every request.
export function keepEncoderAlive(keep: boolean): void {
  _keepAlive = keep;
}

// Test-only escape hatch: forcibly tears down the encoder regardless of
// _keepAlive so tests can reset module state between runs. No production
// caller — do not remove in a dead-code sweep.
export function forceFreeEncoder(): void {
  _keepAlive = false;
  if (encoder) {
    encoder.free();
    encoder = null;
  }
}
