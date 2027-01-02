import type { z } from 'zod';
import { redactChatMessages } from '../privacy/redact.js';
import type { ChatMessage } from '../prompts/index.js';
import { applyNativeWebSearchParams } from '../study/webSearch.js';

export interface LLMConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  visionModel?: string;
  privacyRedact?: boolean;
  temperature?: number;
  /** Optional custom fetch (e.g. tauri-plugin-http in Phase 3 or mock fetch in tests) */
  fetchImpl?: typeof fetch;
}

export interface CompleteJsonOptions {
  temperature?: number;
  maxRetries?: number;
  /** Optional top-level JSON string field (e.g. "reply") to stream live while generating */
  streamField?: string;
  /** Invoked with the incrementally decoded string value of `streamField` */
  onStreamText?: (partialText: string) => void;
  /** Enable provider-native web search parameters when supported by the configured endpoint */
  webSearch?: boolean;
  /** Optional AbortSignal to cancel ongoing requests/streams immediately */
  signal?: AbortSignal;
}

export interface CompleteTextOptions {
  temperature?: number;
  onStreamText?: (partialText: string) => void;
  webSearch?: boolean;
  signal?: AbortSignal;
}

export function createAbortError(): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException('The operation was aborted.', 'AbortError');
  }
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  return err;
}

export function isAbortError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: unknown }).name;
  return name === 'AbortError';
}

export interface LLMClient {
  completeJson<T>(
    messages: ChatMessage[],
    schema: z.ZodType<T, z.ZodTypeDef, unknown>,
    options?: CompleteJsonOptions
  ): Promise<T>;
  completeText?(messages: ChatMessage[], options?: CompleteTextOptions): Promise<string>;
}

/**
 * Resolves the exact `/chat/completions` URL while tolerating users pasting either
 * a base URL (`https://host/v1`) or the full completions endpoint (`https://host/v1/chat/completions`).
 */
export function resolveCompletionsUrl(rawBaseUrl: string): string {
  const cleaned = rawBaseUrl.trim().replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(cleaned)) {
    return cleaned;
  }
  return `${cleaned}/chat/completions`;
}

/**
 * Strips `<think>...</think>` / `<reasoning>...</reasoning>` blocks emitted by reasoning models
 * (DeepSeek-R1, Qwen3, QwQ, etc.) so braces inside chain-of-thought never break JSON extraction.
 */
export function stripReasoningTags(raw: string): string {
  let cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, '')
    .replace(/<thought>[\s\S]*?<\/thought>/gi, '');

  // Handle truncated/unclosed leading <think> block if JSON appears after </think> or at the end
  if (/<think>/i.test(cleaned) && !/<\/think>/i.test(cleaned)) {
    const withoutTag = cleaned.replace(/<think>/gi, '');
    cleaned = withoutTag;
  }
  return cleaned.trim();
}

/**
 * Strips completed reasoning tags while streaming plain text and holds back
 * output while inside an unclosed `<think>` / `<reasoning>` / `<thought>` block.
 */
export function stripStreamingReasoningText(raw: string): string {
  const withoutClosed = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, '')
    .replace(/<thought>[\s\S]*?<\/thought>/gi, '');
  const openMatch = /<(?:think|reasoning|thought)>/i.exec(withoutClosed);
  if (openMatch) {
    return withoutClosed.slice(0, openMatch.index).trimStart();
  }
  return withoutClosed.trimStart();
}

function isUnsupportedVisionError(errText: string): boolean {
  return /image|vision|multimodal|content.*array|unknown variant|unsupported/i.test(errText);
}

function formatApiError(
  status: number,
  errText: string,
  hasImage: boolean,
  visionModel?: string
): Error {
  if (hasImage && (status === 400 || status === 422) && !visionModel?.trim() && isUnsupportedVisionError(errText)) {
    return new Error(
      `当前模型不支持识图，请在「设置 → 模型与 API」中填写支持视觉的模型（如 qwen-vl-max / gpt-4o / gemini-2.5-flash）。原始报错 (${status}): ${errText.slice(0, 180)}`
    );
  }
  return new Error(`LLM API 请求失败 (${status}): ${errText.slice(0, 300)}`);
}

/**
 * Light JSON sanitizer for common open-source LLM formatting slips:
 * - removes trailing commas before `}` or `]`
 * - escapes literal newlines inside double-quoted strings
 */
function repairJsonString(candidate: string): string {
  let out = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < candidate.length; i++) {
    const ch = candidate[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === '\\') {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (ch === '\n') {
        out += '\\n';
      } else if (ch === '\r') {
        // skip raw CR inside JSON strings
      } else if (ch === '\t') {
        out += '\\t';
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') {
        inString = true;
      }
      out += ch;
    }
  }

  // Strip // line comments outside strings? Keep simple & safe: strip trailing commas before } or ]
  return out.replace(/,\s*([}\]])/g, '$1').trim();
}

function tryParseJson(candidate: string): { ok: true; value: unknown } | { ok: false } {
  const trimmed = candidate.trim();
  if (!trimmed) return { ok: false };
  try {
    return { ok: true, value: JSON.parse(trimmed) };
  } catch {
    try {
      return { ok: true, value: JSON.parse(repairJsonString(trimmed)) };
    } catch {
      return { ok: false };
    }
  }
}

/**
 * Scans balanced top-level `{ ... }` JSON object substrings while respecting string quotes & escapes.
 */
function scanBalancedJsonObjects(text: string): string[] {
  const results: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === '}') {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && start !== -1) {
          results.push(text.slice(start, i + 1));
          start = -1;
        }
      }
    }
  }

  return results;
}

/**
 * Incrementally extracts and unescapes a top-level JSON string field (e.g. "reply")
 * from a partially streamed LLM response without leaking `<think>` reasoning or JSON syntax.
 */
export function extractStreamingJsonStringField(raw: string, fieldName: string): string | null {
  // Remove completed reasoning blocks first
  const withoutClosedThinking = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, '')
    .replace(/<thought>[\s\S]*?<\/thought>/gi, '');

  // If the model is currently inside an unclosed reasoning tag, wait until reasoning finishes
  if (/<(?:think|reasoning|thought)>/i.test(withoutClosedThinking)) {
    return null;
  }

  const startBrace = withoutClosedThinking.indexOf('{');
  if (startBrace === -1) return null;

  const s = withoutClosedThinking;
  const len = s.length;
  let i = startBrace;
  let depth = 0;

  const skipWs = () => {
    while (i < len && /\s/.test(s[i])) i += 1;
  };

  const readJsonString = (): { value: string; complete: boolean } => {
    // Expect s[i] === '"'
    i += 1;
    let out = '';
    while (i < len) {
      const ch = s[i];
      if (ch === '"') {
        i += 1;
        return { value: out, complete: true };
      }
      if (ch === '\\') {
        if (i + 1 >= len) {
          // Trailing escape split across chunks: pause right before it
          return { value: out, complete: false };
        }
        const next = s[i + 1];
        if (next === 'n') {
          out += '\n';
          i += 2;
        } else if (next === 'r') {
          i += 2;
        } else if (next === 't') {
          out += '\t';
          i += 2;
        } else if (next === '"' || next === '\\' || next === '/') {
          out += next;
          i += 2;
        } else if (next === 'b') {
          out += '\b';
          i += 2;
        } else if (next === 'f') {
          out += '\f';
          i += 2;
        } else if (next === 'u') {
          if (i + 5 >= len) {
            return { value: out, complete: false };
          }
          const hex = s.slice(i + 2, i + 6);
          const code = Number.parseInt(hex, 16);
          if (!Number.isNaN(code)) {
            out += String.fromCharCode(code);
          }
          i += 6;
        } else {
          out += next;
          i += 2;
        }
      } else {
        out += ch;
        i += 1;
      }
    }
    return { value: out, complete: false };
  };

  while (i < len) {
    skipWs();
    if (i >= len) break;
    const ch = s[i];

    if (ch === '{') {
      depth += 1;
      i += 1;
      continue;
    }
    if (ch === '}') {
      depth -= 1;
      i += 1;
      if (depth <= 0) break;
      continue;
    }

    if (depth === 1 && ch === '"') {
      const key = readJsonString();
      if (!key.complete) return null;
      skipWs();
      if (i < len && s[i] === ':') {
        i += 1;
        skipWs();
        if (key.value === fieldName) {
          if (i < len && s[i] === '"') {
            const val = readJsonString();
            return val.value;
          }
          return null;
        }
      }
      continue;
    }

    // Skip over strings at deeper levels or non-matching values safely
    if (ch === '"') {
      readJsonString();
      continue;
    }
    i += 1;
  }

  return null;
}

/**
 * Extracts a JSON object from raw LLM output.
 * Tolerates:
 * - `<think>...</think>` reasoning tags (DeepSeek-R1 / Qwen3 / QwQ)
 * - markdown code fences (```json ... ```)
 * - prose before/after JSON (even if prose contains extra `{}`)
 * - trailing commas and raw newlines inside string literals
 */
export function extractJsonObject(raw: string): unknown {
  const cleaned = stripReasoningTags(raw);

  // 1. Direct parse on cleaned output
  const direct = tryParseJson(cleaned);
  if (direct.ok && typeof direct.value === 'object' && direct.value !== null) {
    return direct.value;
  }

  // 2. All fenced code blocks (prefer last valid JSON block, since reasoning models put final JSON last)
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  const fencedCandidates: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(cleaned)) !== null) {
    if (match[1]) fencedCandidates.push(match[1]);
  }
  for (let i = fencedCandidates.length - 1; i >= 0; i--) {
    const parsed = tryParseJson(fencedCandidates[i]);
    if (parsed.ok && typeof parsed.value === 'object' && parsed.value !== null) {
      return parsed.value;
    }
  }

  // 3. Balanced top-level `{ ... }` objects in cleaned text (prefer last valid object)
  const balanced = scanBalancedJsonObjects(cleaned);
  for (let i = balanced.length - 1; i >= 0; i--) {
    const parsed = tryParseJson(balanced[i]);
    if (parsed.ok && typeof parsed.value === 'object' && parsed.value !== null) {
      return parsed.value;
    }
  }

  // 4. Fallback: scan original raw text in case the model placed JSON inside <think>
  if (cleaned !== raw.trim()) {
    const rawBalanced = scanBalancedJsonObjects(raw);
    for (let i = rawBalanced.length - 1; i >= 0; i--) {
      const parsed = tryParseJson(rawBalanced[i]);
      if (parsed.ok && typeof parsed.value === 'object' && parsed.value !== null) {
        return parsed.value;
      }
    }
  }

  throw new Error(`无法从模型响应中解析 JSON：${cleaned.slice(0, 220)}`);
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }> | null;
      reasoning_content?: string | null;
    };
    delta?: {
      content?: string | null;
      reasoning_content?: string | null;
    };
    text?: string | null;
  }>;
  error?: {
    message?: string;
    code?: string | number;
  };
  message?: string;
}

/**
 * Reassembles text if a self-hosted proxy ignored `stream: false` and returned SSE `data: ...` lines.
 */
function parseSseFallback(rawText: string): string | null {
  if (!/^\s*data:\s*/m.test(rawText)) return null;
  let assembled = '';
  let reasoningFallback = '';

  for (const line of rawText.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const chunk = JSON.parse(payload) as ChatCompletionResponse;
      const choice = chunk.choices?.[0];
      const deltaText =
        choice?.delta?.content ??
        (typeof choice?.message?.content === 'string' ? choice.message.content : null) ??
        choice?.text;
      if (deltaText) assembled += deltaText;
      const r = choice?.delta?.reasoning_content ?? choice?.message?.reasoning_content;
      if (r) reasoningFallback += r;
    } catch {
      // ignore malformed SSE heartbeat line
    }
  }

  return (assembled || reasoningFallback).trim() || null;
}

function extractResponseContent(rawHttpBody: string): string {
  // Handle proxies that force SSE streaming
  const sseContent = parseSseFallback(rawHttpBody);
  if (sseContent) return sseContent;

  let parsed: ChatCompletionResponse;
  try {
    parsed = JSON.parse(rawHttpBody) as ChatCompletionResponse;
  } catch {
    if (/^\s*<!doctype|^\s*<html/i.test(rawHttpBody)) {
      throw new Error(
        '接口返回了 HTML 网页而非 JSON（请检查 Base URL 是否多填/漏填了 /v1，或校园网是否需要登录认证）'
      );
    }
    throw new Error(`接口返回的不是合法 JSON：${rawHttpBody.slice(0, 220)}`);
  }

  // Some gateways return HTTP 200 with `{ error: { message } }`
  if (parsed.error?.message) {
    throw new Error(`模型接口报错：${parsed.error.message}`);
  }

  const choice = parsed.choices?.[0];
  const rawContent = choice?.message?.content;

  let content = '';
  if (typeof rawContent === 'string') {
    content = rawContent;
  } else if (Array.isArray(rawContent)) {
    content = rawContent
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('\n');
  } else if (typeof choice?.text === 'string') {
    content = choice.text;
  }

  if (!content.trim() && choice?.message?.reasoning_content) {
    content = choice.message.reasoning_content;
  }

  if (!content.trim()) {
    throw new Error(`LLM 响应内容为空：${rawHttpBody.slice(0, 240)}`);
  }

  return content;
}

export class OpenAICompatibleClient implements LLMClient {
  private readonly config: LLMConfig;

  constructor(config: LLMConfig) {
    this.config = {
      ...config,
      baseUrl: config.baseUrl.trim(),
    };
  }

  private async requestRaw(
    messages: ChatMessage[],
    temperature: number,
    useJsonMode: boolean,
    enableWebSearch = false,
    signal?: AbortSignal
  ): Promise<string> {
    if (signal?.aborted) {
      throw createAbortError();
    }
    const fetchFn = this.config.fetchImpl ?? globalThis.fetch;
    const url = resolveCompletionsUrl(this.config.baseUrl);

    const hasImage = messages.some(
      (m) => Array.isArray(m.content) && m.content.some((p) => p.type === 'image_url')
    );
    const effectiveModel =
      hasImage && this.config.visionModel?.trim()
        ? this.config.visionModel.trim()
        : this.config.model;

    const effectiveMessages = this.config.privacyRedact
      ? redactChatMessages(messages).messages
      : messages;

    const body: Record<string, unknown> = {
      model: effectiveModel,
      messages: effectiveMessages,
      temperature,
      stream: false,
    };
    if (useJsonMode) {
      body.response_format = { type: 'json_object' };
    }
    const nativeSearchApplied =
      enableWebSearch && applyNativeWebSearchParams(this.config.baseUrl, body);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const key = this.config.apiKey.trim();
    if (key) {
      headers.Authorization = `Bearer ${key}`;
    } else {
      headers.Authorization = 'Bearer ollama';
    }

    const res = await fetchFn(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });

    const text = await res.text();
    if (signal?.aborted) {
      throw createAbortError();
    }
    if (!res.ok) {
      if (hasImage && (res.status === 400 || res.status === 422) && isUnsupportedVisionError(text)) {
        throw formatApiError(res.status, text, hasImage, this.config.visionModel);
      }
      // Broad fallback: many vLLM / SGLang / university gateways reject `response_format` or provider search params
      if (useJsonMode && (res.status === 400 || res.status === 422 || res.status === 500)) {
        return this.requestRaw(messages, temperature, false, enableWebSearch, signal);
      }
      if (nativeSearchApplied && (res.status === 400 || res.status === 422)) {
        return this.requestRaw(messages, temperature, false, false, signal);
      }
      throw formatApiError(res.status, text, hasImage, this.config.visionModel);
    }

    return extractResponseContent(text);
  }

  private async requestRawStream(
    messages: ChatMessage[],
    temperature: number,
    useJsonMode: boolean,
    onRawUpdate: (assembled: string) => void,
    enableWebSearch = false,
    signal?: AbortSignal
  ): Promise<string> {
    if (signal?.aborted) {
      throw createAbortError();
    }
    const fetchFn = this.config.fetchImpl ?? globalThis.fetch;
    const url = resolveCompletionsUrl(this.config.baseUrl);

    const hasImage = messages.some(
      (m) => Array.isArray(m.content) && m.content.some((p) => p.type === 'image_url')
    );
    const effectiveModel =
      hasImage && this.config.visionModel?.trim()
        ? this.config.visionModel.trim()
        : this.config.model;

    const effectiveMessages = this.config.privacyRedact
      ? redactChatMessages(messages).messages
      : messages;

    const body: Record<string, unknown> = {
      model: effectiveModel,
      messages: effectiveMessages,
      temperature,
      stream: true,
    };
    if (useJsonMode) {
      body.response_format = { type: 'json_object' };
    }
    const nativeSearchApplied =
      enableWebSearch && applyNativeWebSearchParams(this.config.baseUrl, body);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream, application/json',
    };
    const key = this.config.apiKey.trim();
    headers.Authorization = key ? `Bearer ${key}` : 'Bearer ollama';

    const res = await fetchFn(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const errText = await res.text();
      if (signal?.aborted) {
        throw createAbortError();
      }
      if (hasImage && (res.status === 400 || res.status === 422) && isUnsupportedVisionError(errText)) {
        throw formatApiError(res.status, errText, hasImage, this.config.visionModel);
      }
      if (useJsonMode && (res.status === 400 || res.status === 422 || res.status === 500)) {
        return this.requestRawStream(
          messages,
          temperature,
          false,
          onRawUpdate,
          enableWebSearch,
          signal
        );
      }
      if (nativeSearchApplied && (res.status === 400 || res.status === 422)) {
        return this.requestRawStream(messages, temperature, false, onRawUpdate, false, signal);
      }
      throw formatApiError(res.status, errText, hasImage, this.config.visionModel);
    }

    if (!res.body || typeof res.body.getReader !== 'function') {
      const fullText = await res.text();
      if (signal?.aborted) {
        throw createAbortError();
      }
      const extracted = extractResponseContent(fullText);
      onRawUpdate(extracted);
      return extracted;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let rawBody = '';
    let pendingLine = '';
    let sseAssembled = '';
    let sseReasoning = '';

    const onAbort = () => {
      void reader.cancel().catch(() => {});
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
        reader.releaseLock();
        throw createAbortError();
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const consumeLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) return;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      try {
        const chunk = JSON.parse(payload) as ChatCompletionResponse;
        if (chunk.error?.message) {
          throw new Error(`模型接口报错：${chunk.error.message}`);
        }
        const choice = chunk.choices?.[0];
        const deltaText =
          choice?.delta?.content ??
          (typeof choice?.message?.content === 'string' ? choice.message.content : null) ??
          choice?.text;
        if (deltaText) {
          sseAssembled += deltaText;
          onRawUpdate(sseAssembled);
        }
        const r = choice?.delta?.reasoning_content ?? choice?.message?.reasoning_content;
        if (r) sseReasoning += r;
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('模型接口报错：')) {
          throw err;
        }
        // ignore partial/heartbeat SSE frame
      }
    };

    try {
      while (true) {
        if (signal?.aborted) {
          throw createAbortError();
        }
        const { done, value } = await reader.read();
        if (signal?.aborted) {
          throw createAbortError();
        }
        if (done) break;
        const textChunk = decoder.decode(value, { stream: true });
        rawBody += textChunk;
        pendingLine += textChunk;
        const lines = pendingLine.split(/\r?\n/);
        pendingLine = lines.pop() ?? '';
        for (const line of lines) {
          consumeLine(line);
        }
      }
      const tail = decoder.decode();
      if (tail) {
        rawBody += tail;
        pendingLine += tail;
      }
      if (pendingLine.trim()) {
        consumeLine(pendingLine);
      }
    } finally {
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
      reader.releaseLock();
    }

    if (signal?.aborted) {
      throw createAbortError();
    }

    if (sseAssembled.trim()) {
      return sseAssembled;
    }
    if (sseReasoning.trim()) {
      return sseReasoning;
    }
    const fallback = extractResponseContent(rawBody);
    onRawUpdate(fallback);
    return fallback;
  }

  async completeJson<T>(
    messages: ChatMessage[],
    schema: z.ZodType<T, z.ZodTypeDef, unknown>,
    options: CompleteJsonOptions = {}
  ): Promise<T> {
    const temperature = options.temperature ?? this.config.temperature ?? 0.2;
    const maxRetries = options.maxRetries ?? 2;
    const shouldStream = Boolean(options.streamField && options.onStreamText);
    const enableWebSearch = Boolean(options.webSearch);

    let workingMessages = [...messages];
    let lastError: unknown;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (options.signal?.aborted) {
        throw createAbortError();
      }
      // Use json_object mode on attempt 0; disable on retry in case the endpoint dislikes json_object
      const useJsonMode = attempt === 0;
      let raw = '';
      let lastEmitted = '';
      try {
        if (shouldStream && options.streamField && options.onStreamText) {
          const field = options.streamField;
          const emit = options.onStreamText;
          raw = await this.requestRawStream(
            workingMessages,
            temperature,
            useJsonMode,
            (assembled) => {
              const partial = extractStreamingJsonStringField(assembled, field);
              if (partial !== null && partial !== lastEmitted) {
                lastEmitted = partial;
                emit(partial);
              }
            },
            enableWebSearch && attempt === 0,
            options.signal
          );
        } else {
          raw = await this.requestRaw(
            workingMessages,
            temperature,
            useJsonMode,
            enableWebSearch && attempt === 0,
            options.signal
          );
        }
        const json = extractJsonObject(raw);
        const result = schema.safeParse(json);
        if (result.success) {
          return result.data;
        }
        const issueSummary = result.error.issues
          .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
          .join('; ');
        lastError = new Error(`JSON Schema 校验失败: ${issueSummary}`);
        workingMessages = [
          ...messages,
          { role: 'assistant', content: raw.slice(0, 1500) },
          {
            role: 'user',
            content: `你输出的 JSON 字段不符合要求（${issueSummary}）。请直接输出一个严格合法的 JSON 对象，不要包含 Markdown 代码块、解释文字或 <think> 标签。`,
          },
        ];
      } catch (err) {
        if (isAbortError(err, options.signal)) {
          throw err;
        }
        if (
          !raw &&
          err instanceof Error &&
          (/LLM API 请求失败 \(4\d\d\)|当前模型不支持识图/.test(err.message))
        ) {
          throw err;
        }
        lastError = err;
        if (attempt === maxRetries) break;
        if (raw) {
          workingMessages = [
            ...messages,
            { role: 'assistant', content: raw.slice(0, 1500) },
            {
              role: 'user',
              content:
                '你上一次回复不是合法 JSON，无法解析。请直接输出纯 JSON 对象（以 { 开头，以 } 结尾），不要附带多余文字。',
            },
          ];
        }
      }
    }

    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  async completeText(
    messages: ChatMessage[],
    options: CompleteTextOptions = {}
  ): Promise<string> {
    const temperature = options.temperature ?? this.config.temperature ?? 0.25;
    let lastEmitted = '';
    const raw = await this.requestRawStream(
      messages,
      temperature,
      false,
      (assembled) => {
        if (!options.onStreamText) return;
        const cleaned = stripStreamingReasoningText(assembled);
        if (cleaned !== lastEmitted) {
          lastEmitted = cleaned;
          options.onStreamText(cleaned);
        }
      },
      Boolean(options.webSearch),
      options.signal
    );
    return stripReasoningTags(raw);
  }
}
