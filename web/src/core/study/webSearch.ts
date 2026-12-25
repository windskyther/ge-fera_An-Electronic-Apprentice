/**
 * Lightweight web search adapter for ge-fēra chat.
 * - Normalizes conversational queries & expands relative dates ("今年" -> "2026年")
 * - Supports DeepSeek official Search API (`POST https://api.deepseek.com/v1/tools/search`) & built-in `deepseek_web_search` tool
 * - Detects provider-native search endpoints (DeepSeek, Qwen DashScope, Zhipu GLM, OpenRouter, Perplexity)
 * - Supports optional Tavily (`tvly-...`) and Bocha (`sk-...`) API keys
 * - Filters out low-relevance / region-mismatched noise (e.g. Taiwan VPN exit bias when querying Simplified Chinese)
 * - Uses Mainland Simplified Chinese Wikipedia (`variant=zh-cn`) and gates OpenAlex to academic queries only
 */

export type NativeWebSearchProvider =
  | 'deepseek'
  | 'dashscope'
  | 'zhipu'
  | 'openrouter'
  | 'perplexity'
  | null;

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  score?: number;
  /** Optional publisher homepage URL (e.g. RSS <source url="...">) used for regional noise filtering */
  sourceUrl?: string;
}

const TAIWAN_EXPLICIT_RE = /台湾|台灣|台北|臺北|台中|臺中|高雄|台南|桃園|新竹|taiwan|taipei/i;
const ACADEMIC_QUERY_RE =
  /论文|文献|期刊|综述|引用|定理|证明|公式|算法|方程|微积分|线代|矩阵|概率|量子|神经网络|模型架构|arxiv|doi|paper|citation|theorem|proof|algorithm|survey|journal|transformer|ieee|acm|springer|nature|science/i;

const TAIWAN_NOISE_HOST_SUFFIXES = [
  '.tw',
  'ettoday.net',
  'udn.com',
  'chinatimes.com',
  'setn.com',
  'storm.mg',
  'nownews.com',
  'ptt.cc',
  'tw.news.yahoo.com',
  'tw.stock.yahoo.com',
  'tw.sports.yahoo.com',
  'tw.entertainment.yahoo.com',
  'tw.yahoo.com',
];

export function detectNativeWebSearchProvider(baseUrl: string): NativeWebSearchProvider {
  const lower = baseUrl.trim().toLowerCase();
  if (!lower) return null;
  if (lower.includes('api.deepseek.com')) {
    return 'deepseek';
  }
  if (lower.includes('dashscope.aliyuncs.com') || lower.includes('dashscope-intl.aliyuncs.com')) {
    return 'dashscope';
  }
  if (lower.includes('open.bigmodel.cn') || lower.includes('api.z.ai')) {
    return 'zhipu';
  }
  if (lower.includes('openrouter.ai')) {
    return 'openrouter';
  }
  if (lower.includes('api.perplexity.ai')) {
    return 'perplexity';
  }
  return null;
}

/**
 * Applies provider-native web search parameters directly onto an OpenAI-compatible request body.
 * Returns true if a native search parameter was attached.
 */
export function applyNativeWebSearchParams(
  baseUrl: string,
  body: Record<string, unknown>
): boolean {
  const provider = detectNativeWebSearchProvider(baseUrl);
  if (provider === 'deepseek') {
    body.tools = [
      {
        type: 'deepseek_web_search',
        name: 'deepseek_web_search',
      },
    ];
    return true;
  }
  if (provider === 'dashscope') {
    body.enable_search = true;
    body.search_options = { enable_source: true };
    return true;
  }
  if (provider === 'zhipu') {
    body.tools = [
      {
        type: 'web_search',
        web_search: {
          enable: true,
          search_result: true,
        },
      },
    ];
    return true;
  }
  if (provider === 'openrouter') {
    if (typeof body.model === 'string' && !body.model.endsWith(':online')) {
      body.model = `${body.model}:online`;
    }
    return true;
  }
  if (provider === 'perplexity') {
    return true;
  }
  return false;
}

/**
 * Cleans conversational phrasing and resolves relative dates ("今年" -> "2026年")
 * so search engines receive crisp, high-signal keywords.
 */
export function normalizeSearchQuery(raw: string, now = new Date()): string {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();

  let q = raw
    .trim()
    .replace(
      /^(?:请|麻烦|帮我|帮忙|能不能|可以)?(?:联网|上网)?(?:搜索|搜一下|搜一搜|查一下|查一查|查询|查找|找一下|看一下|了解一下|告诉我|请问)+[：:，,\s]*/i,
      ''
    )
    .replace(/^(?:please\s+)?(?:search(?:\s+for)?|look\s+up|find(?:\s+out)?)\s+/i, '')
    .replace(/今年/g, `${year}年`)
    .replace(/去年/g, `${year - 1}年`)
    .replace(/明年/g, `${year + 1}年`)
    .replace(/今天|今日/g, `${year}年${month}月${day}日`)
    .replace(/[？?！!。]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!q) q = raw.trim();
  return q.slice(0, 128);
}

export function isTaiwanNoiseHost(urlStr: string): boolean {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    return TAIWAN_NOISE_HOST_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(suffix.startsWith('.') ? suffix : `.${suffix}`)
    );
  } catch {
    return false;
  }
}

export function isAcademicSearchQuery(query: string): boolean {
  return ACADEMIC_QUERY_RE.test(query);
}

function extractQueryTerms(query: string): string[] {
  const latin = query.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [];
  const cjkChunks = query.match(/[\u4e00-\u9fff]{2,}/g) ?? [];
  const cjkTerms: string[] = [];
  for (const chunk of cjkChunks) {
    cjkTerms.push(chunk);
    if (chunk.length > 2) {
      for (let i = 0; i <= chunk.length - 2; i += 1) {
        cjkTerms.push(chunk.slice(i, i + 2));
      }
    }
  }
  return Array.from(new Set([...latin, ...cjkTerms]));
}

/**
 * Deduplicates, scores relevance, and filters out region-mismatched Taiwan noise
 * (common when browsing via a Taiwan VPN exit node) unless the user asked about Taiwan.
 */
export function filterAndRankWebResults(
  results: WebSearchResult[],
  query: string,
  lang: 'zh' | 'en' = 'zh',
  limit = 5
): WebSearchResult[] {
  const wantsTaiwan = TAIWAN_EXPLICIT_RE.test(query);
  const terms = extractQueryTerms(query);
  const seenUrls = new Set<string>();

  const scored: Array<{ item: WebSearchResult; rank: number; isTwNoise: boolean }> = [];

  for (const item of results) {
    const normUrl = item.url.trim();
    if (!normUrl || seenUrls.has(normUrl)) continue;
    seenUrls.add(normUrl);

    const hay = `${item.title} ${item.snippet}`.toLowerCase();
    let matchedTerms = 0;
    for (const term of terms) {
      if (hay.includes(term)) matchedTerms += 1;
    }
    const termRatio = terms.length > 0 ? matchedTerms / Math.min(terms.length, 4) : 0.5;
    const baseScore = typeof item.score === 'number' ? item.score : 1.0;
    const isTwNoise =
      lang === 'zh' &&
      !wantsTaiwan &&
      (isTaiwanNoiseHost(normUrl) || (item.sourceUrl ? isTaiwanNoiseHost(item.sourceUrl) : false));

    // Drop completely off-topic results when we have meaningful query terms
    if (terms.length > 0 && matchedTerms === 0 && baseScore < 1.5) {
      continue;
    }

    const rank = baseScore + termRatio * 1.5 - (isTwNoise ? 3.0 : 0);
    scored.push({ item, rank, isTwNoise });
  }

  scored.sort((a, b) => b.rank - a.rank);

  // Prefer non-Taiwan results when Simplified Chinese user did not ask about Taiwan
  const cleanNonTw = scored.filter((s) => !s.isTwNoise);
  const chosen = cleanNonTw.length > 0 ? cleanNonTw : scored;
  return chosen.slice(0, limit).map((s) => s.item);
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatRssDate(raw: string): string {
  const ts = Date.parse(raw);
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseRssItems(xml: string, limit = 8): WebSearchResult[] {
  const items: WebSearchResult[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xml)) !== null && items.length < limit) {
    const block = match[1];
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
    const descMatch = block.match(/<description>([\s\S]*?)<\/description>/i);
    const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
    const sourceMatch = block.match(/<source(?:\s+url="([^"]*)")?[^>]*>([\s\S]*?)<\/source>/i);

    const title = titleMatch ? stripHtmlTags(titleMatch[1]) : '';
    const url = linkMatch ? stripHtmlTags(linkMatch[1]) : '';
    const rawDesc = descMatch ? stripHtmlTags(descMatch[1]) : '';
    const dateStr = dateMatch ? formatRssDate(stripHtmlTags(dateMatch[1])) : '';
    const sourceUrl = sourceMatch?.[1]?.trim() || undefined;
    const sourceName = sourceMatch?.[2] ? stripHtmlTags(sourceMatch[2]) : '';

    if (title && /^https?:\/\//i.test(url)) {
      const meta = [dateStr, sourceName].filter(Boolean).join(' · ');
      const body = rawDesc && rawDesc !== title ? rawDesc : title;
      const snippet = (meta ? `[${meta}] ${body}` : body).slice(0, 280);
      items.push({
        title,
        url,
        snippet,
        score: 1.6,
        sourceUrl,
      });
    }
  }
  return items;
}

export const parseBingRssItems = parseRssItems;

async function searchGoogleNewsRss(
  query: string,
  lang: 'zh' | 'en',
  fetchImpl: typeof fetch,
  limit: number,
  useDevProxy = false
): Promise<WebSearchResult[]> {
  const locale =
    lang === 'en' ? 'hl=en-US&gl=US&ceid=US:en' : 'hl=zh-CN&gl=CN&ceid=CN:zh-Hans';
  const url = useDevProxy
    ? `/api/google-news?q=${encodeURIComponent(query)}&${locale}`
    : `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&${locale}`;
  const res = await fetchImpl(url, { method: 'GET' });
  if (!res.ok) return [];
  const xml = await res.text();
  return parseRssItems(xml, Math.min(limit * 3, 12));
}

async function searchWithDeepSeek(
  query: string,
  oriQuestion: string,
  apiKey: string,
  fetchImpl: typeof fetch,
  limit: number
): Promise<WebSearchResult[]> {
  const res = await fetchImpl('https://api.deepseek.com/v1/tools/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      query: query.slice(0, 128),
      ori_question: oriQuestion.slice(0, 128),
      count: Math.min(Math.max(limit * 2, 8), 12),
    }),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    results?: Array<{
      title?: string;
      url?: string;
      summary?: string;
      snippet?: string;
      rerank_score?: number;
    }>;
  };
  return (data.results ?? [])
    .filter(
      (
        r
      ): r is {
        title: string;
        url: string;
        summary?: string;
        snippet?: string;
        rerank_score?: number;
      } => Boolean(r.title && r.url && (r.rerank_score === undefined || r.rerank_score >= 0.75))
    )
    .map((r) => ({
      title: r.title.trim(),
      url: r.url.trim(),
      snippet: (r.summary || r.snippet || '').replace(/\s+/g, ' ').trim().slice(0, 320),
      score: typeof r.rerank_score === 'number' ? r.rerank_score : 1.5,
    }));
}

async function searchWithTavily(
  query: string,
  apiKey: string,
  fetchImpl: typeof fetch,
  limit: number
): Promise<WebSearchResult[]> {
  const res = await fetchImpl('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      max_results: Math.min(limit * 2, 10),
      search_depth: 'basic',
    }),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    results?: Array<{ title?: string; url?: string; content?: string; score?: number }>;
  };
  return (data.results ?? [])
    .filter((r): r is { title: string; url: string; content?: string; score?: number } =>
      Boolean(r.title && r.url)
    )
    .map((r) => ({
      title: r.title.trim(),
      url: r.url.trim(),
      snippet: (r.content ?? '').replace(/\s+/g, ' ').trim().slice(0, 280),
      score: typeof r.score === 'number' ? r.score * 2 : 1.5,
    }));
}

async function searchWithBocha(
  query: string,
  apiKey: string,
  fetchImpl: typeof fetch,
  limit: number
): Promise<WebSearchResult[]> {
  const res = await fetchImpl('https://api.bochaai.com/v1/web-search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      query,
      summary: true,
      count: Math.min(limit * 2, 10),
    }),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    data?: {
      webPages?: {
        value?: Array<{ name?: string; url?: string; summary?: string; snippet?: string }>;
      };
    };
  };
  const pages = data.data?.webPages?.value ?? [];
  return pages
    .filter((p): p is { name: string; url: string; summary?: string; snippet?: string } =>
      Boolean(p.name && p.url)
    )
    .map((p) => ({
      title: p.name.trim(),
      url: p.url.trim(),
      snippet: (p.summary || p.snippet || '').replace(/\s+/g, ' ').trim().slice(0, 280),
      score: 1.8,
    }));
}

async function searchWikipediaCors(
  query: string,
  lang: 'zh' | 'en',
  fetchImpl: typeof fetch,
  limit: number
): Promise<WebSearchResult[]> {
  const host = lang === 'en' ? 'en.wikipedia.org' : 'zh.wikipedia.org';
  const variantParams = lang === 'en' ? '' : '&variant=zh-cn&uselang=zh-cn';
  const url = `https://${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&srlimit=${limit}${variantParams}&format=json&origin=*`;
  const res = await fetchImpl(url, { method: 'GET' });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    query?: { search?: Array<{ title?: string; snippet?: string }> };
  };
  const pathPrefix = lang === 'en' ? '/wiki/' : '/zh-cn/';
  return (data.query?.search ?? [])
    .filter((r): r is { title: string; snippet?: string } => Boolean(r.title))
    .slice(0, limit)
    .map((r) => ({
      title: r.title.trim(),
      url: `https://${host}${pathPrefix}${encodeURIComponent(r.title.replace(/ /g, '_'))}`,
      snippet: stripHtmlTags(r.snippet ?? '').slice(0, 260),
      score: 1.0,
    }));
}

async function searchOpenAlexCors(
  query: string,
  fetchImpl: typeof fetch,
  limit: number
): Promise<WebSearchResult[]> {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(
    query
  )}&per-page=${limit}&select=display_name,publication_year,doi,id`;
  const res = await fetchImpl(url, { method: 'GET' });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    results?: Array<{
      display_name?: string;
      publication_year?: number;
      doi?: string | null;
      id?: string;
    }>;
  };
  return (data.results ?? [])
    .filter((w) => Boolean(w.display_name && (w.doi || w.id)))
    .slice(0, limit)
    .map((w) => ({
      title: w.display_name!.trim(),
      url: (w.doi || w.id)!.trim(),
      snippet: w.publication_year ? `Academic paper (${w.publication_year})` : 'Academic paper',
      score: 0.9,
    }));
}

export interface PerformWebSearchOptions {
  query: string;
  language?: 'zh' | 'en';
  /** Optional dedicated Tavily (`tvly-...`) or Bocha (`sk-...`) API key */
  searchApiKey?: string;
  /** Current LLM baseUrl + apiKey so DeepSeek official `/v1/tools/search` works out of the box */
  llmBaseUrl?: string;
  llmApiKey?: string;
  /** True on Windows Tauri or Android Capacitor where native HTTP has no CORS restriction */
  preferNativeHttp?: boolean;
  /** True during Vite dev server where `/api/google-news` proxies to Google News RSS */
  useDevProxy?: boolean;
  /** Per-request timeout in ms (default 4800) so unreachable hosts never freeze mobile/web UI */
  requestTimeoutMs?: number;
  /** Hard overall ceiling in ms for the entire search phase (default 6500) */
  timeoutMs?: number;
  limit?: number;
  fetchImpl?: typeof fetch;
  /** Optional AbortSignal to cancel the search phase immediately */
  signal?: AbortSignal;
}

function createTimedFetch(
  baseFetch: typeof fetch,
  timeoutMs: number,
  externalSignal?: AbortSignal
): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (externalSignal?.aborted) {
      throw new Error('Web search aborted');
    }
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const onExternalAbort = () => {
      try {
        controller?.abort();
      } catch {
        // ignore abort errors
      }
    };
    if (externalSignal && controller) {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    const timeoutPromise = new Promise<never>((_, reject) => {
      timerId = setTimeout(() => {
        try {
          controller?.abort();
        } catch {
          // ignore abort errors
        }
        reject(new Error(`Web search request timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    const abortPromise = externalSignal
      ? new Promise<never>((_, reject) => {
          externalSignal.addEventListener('abort', () => reject(new Error('Web search aborted')), {
            once: true,
          });
        })
      : null;

    try {
      const mergedInit: RequestInit = controller
        ? { ...init, signal: init?.signal ?? controller.signal }
        : { ...init };
      const racers: Array<Promise<Response>> = [baseFetch(input, mergedInit), timeoutPromise];
      if (abortPromise) racers.push(abortPromise);
      return await Promise.race(racers);
    } finally {
      if (timerId !== null) clearTimeout(timerId);
      if (externalSignal && controller) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  };
}

/**
 * Executes a best-effort web search for LLM grounding with strict per-request and total timeouts.
 * Never throws and never hangs; returns [] if offline or unreachable so chat completes cleanly.
 */
export async function performWebSearch(
  options: PerformWebSearchOptions
): Promise<WebSearchResult[]> {
  if (options.signal?.aborted) return [];
  const rawQuery = options.query.trim();
  if (!rawQuery) return [];
  const cleanQuery = normalizeSearchQuery(rawQuery);
  const limit = options.limit ?? 5;
  const baseFetch = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const reqTimeout = options.requestTimeoutMs ?? 4800;
  const totalTimeout = options.timeoutMs ?? 6500;
  const fetchImpl = createTimedFetch(baseFetch, reqTimeout, options.signal);
  const key = options.searchApiKey?.trim() ?? '';
  const lang = options.language ?? 'zh';

  const runSearch = async (): Promise<WebSearchResult[]> => {
    if (options.signal?.aborted) return [];
    // 1. Optional dedicated search API key (Tavily `tvly-...` or Bocha `sk-...`)
    if (key) {
      try {
        const raw = key.startsWith('tvly-')
          ? await searchWithTavily(cleanQuery, key, fetchImpl, limit)
          : await searchWithBocha(cleanQuery, key, fetchImpl, limit);
        const filtered = filterAndRankWebResults(raw, cleanQuery, lang, limit);
        if (filtered.length > 0) return filtered;
      } catch {
        // fall through
      }
    }
    if (options.signal?.aborted) return [];

    // 2. DeepSeek official Search API (reuses user's existing DeepSeek API key — zero extra setup)
    if (
      options.llmBaseUrl &&
      detectNativeWebSearchProvider(options.llmBaseUrl) === 'deepseek' &&
      options.llmApiKey?.trim()
    ) {
      try {
        const dsRaw = await searchWithDeepSeek(
          cleanQuery,
          rawQuery,
          options.llmApiKey.trim(),
          fetchImpl,
          limit
        );
        const filtered = filterAndRankWebResults(dsRaw, cleanQuery, lang, limit);
        if (filtered.length > 0) return filtered;
      } catch {
        // fall through
      }
    }
    if (options.signal?.aborted) return [];

    // 3. Zero-key fallback: real-time Google News RSS (zh-CN / en-US) + Simplified Chinese Wikipedia + academic-only OpenAlex
    const fallbackTasks: Array<Promise<WebSearchResult[]>> = [
      searchWikipediaCors(cleanQuery, lang, fetchImpl, Math.min(4, limit)),
    ];
    if (options.preferNativeHttp || options.useDevProxy) {
      fallbackTasks.unshift(
        searchGoogleNewsRss(
          cleanQuery,
          lang,
          fetchImpl,
          limit,
          Boolean(options.useDevProxy && !options.preferNativeHttp)
        )
      );
    }
    if (isAcademicSearchQuery(cleanQuery)) {
      fallbackTasks.push(searchOpenAlexCors(cleanQuery, fetchImpl, Math.min(3, limit)));
    }

    const settled = await Promise.allSettled(fallbackTasks);
    const combined: WebSearchResult[] = [];
    for (const s of settled) {
      if (s.status === 'fulfilled') {
        combined.push(...s.value);
      }
    }
    return filterAndRankWebResults(combined, cleanQuery, lang, limit);
  };

  let ceilingTimer: ReturnType<typeof setTimeout> | null = null;
  let onSignalAbort: (() => void) | null = null;
  const ceilingPromise = new Promise<WebSearchResult[]>((resolve) => {
    ceilingTimer = setTimeout(() => resolve([]), totalTimeout);
    if (options.signal) {
      onSignalAbort = () => resolve([]);
      options.signal.addEventListener('abort', onSignalAbort, { once: true });
    }
  });

  try {
    return await Promise.race([runSearch(), ceilingPromise]);
  } catch {
    return [];
  } finally {
    if (ceilingTimer !== null) clearTimeout(ceilingTimer);
    if (options.signal && onSignalAbort) {
      options.signal.removeEventListener('abort', onSignalAbort);
    }
  }
}
