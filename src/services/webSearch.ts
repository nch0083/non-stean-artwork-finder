import { fetchNoCors } from "@decky/api";
import type { ArtworkResult, ArtworkType, SearchMode } from "../types";
import { normalizeGameName } from "../utils/gameName";

export interface WebSearchResponse {
  engine: string;
  query: string;
  results: ArtworkResult[];
  diagnostics?: Array<{ source: string; ok: boolean; count: number; message?: string }>;
}

const IMAGE_HINT: Record<ArtworkType, string> = {
  grid_p: "cover art",
  grid_l: "banner",
  hero: "key art",
  logo: "logo",
};

const CODE_RE = /\b(?:RJ|VJ)\d{6,8}\b/gi;
const DL_HEADERS = {
  "Accept-Language": "ja,en-US;q=0.8,en;q=0.7",
  "Cookie": "adultchecked=1; locale=ja_JP",
};

const BRAVE_HEADERS = {
  "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
};

const GOOGLE_HEADERS = {
  "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "User-Agent": "Mozilla/5.0 (Linux; Android 15; SM-S936N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36",
};

function decodeHtml(s: string): string {
  const el = document.createElement("textarea");
  el.innerHTML = s;
  return el.value;
}

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return h;
}

function candidate(source: string, url: string, title = "", pageUrl = "", width = 0, height = 0, score = 0, thumb?: string): ArtworkResult {
  return {
    id: `${source}-${Math.abs(hashCode(url + pageUrl))}`,
    url,
    thumb: thumb || url,
    width,
    height,
    source,
    title,
    pageUrl,
    score,
  } as ArtworkResult;
}

async function getText(url: string, init?: any): Promise<string> {
  const res = await fetchNoCors(url, init);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.text();
}

function extractCodes(text: string): string[] {
  const out = new Set<string>();
  for (const code of text.match(CODE_RE) || []) out.add(code.toUpperCase());
  return [...out];
}

function absoluteUrl(url: string, base: string): string {
  try { return new URL(decodeHtml(url), base).toString(); } catch { return decodeHtml(url); }
}

function buildBaseQueries(base: string): string[] {
  const raw = base.trim();
  const normalized = normalizeGameName(raw) || raw;
  const quoted = normalized ? `"${normalized.replace(/^"|"$/g, "")}"` : "";
  return [...new Set([
    raw,
    normalized,
    quoted,
    `${normalized} game`,
    `${normalized} cover art`,
    `${normalized} key art`,
  ].filter(Boolean))];
}

function buildImageQueries(base: string, type: ArtworkType): string[] {
  const normalized = normalizeGameName(base) || base;
  const hint = IMAGE_HINT[type];
  return [...new Set([
    `${normalized} ${hint}`,
    `${normalized} official ${hint}`,
    `${normalized} steam ${hint}`,
    `${normalized} pc game ${hint}`,
    type === "logo" ? `${normalized} transparent logo` : `${normalized} artwork`,
  ])];
}

function extractMeta(html: string, name: string): string {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["'][^>]*>`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`, "i"),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return decodeHtml(m[1]);
  }
  return "";
}

function extractLinks(html: string, baseUrl: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const re = /<a\b[^>]*href=["']([^"']+)["'][^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const url = absoluteUrl(m[1], baseUrl);
    if (!/^https?:/i.test(url) || seen.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}

function extractSrcsetUrls(value: string, baseUrl: string): string[] {
  return value.split(",").map((part) => part.trim().split(/\s+/)[0]).filter(Boolean).map((u) => absoluteUrl(u, baseUrl));
}

function looksLikeUsefulImage(url: string): boolean {
  const lower = url.toLowerCase();
  if (!/^https?:/i.test(url)) return false;
  if (/avatar|favicon|emoji|sprite|loading|spacer|blank|pixel|ads?|tracking/i.test(lower)) return false;
  return /\.(?:jpe?g|png|webp|gif)(?:[?#]|$)/i.test(lower) || /image|img|upload|media|product|work|sample|cover|main|visual|modpub|banner|hero|capsule|header|logo/i.test(lower);
}

async function braveWebHtml(query: string, allowAdult = true): Promise<string> {
  const url = `https://search.brave.com/search?q=${encodeURIComponent(query)}&source=web&safesearch=${allowAdult ? "off" : "strict"}`;
  return await getText(url, { headers: BRAVE_HEADERS });
}

async function braveImagesHtml(query: string, allowAdult = true): Promise<string> {
  const url = `https://search.brave.com/images?q=${encodeURIComponent(query)}&source=web&safesearch=${allowAdult ? "off" : "strict"}`;
  return await getText(url, { headers: BRAVE_HEADERS });
}

function extractBraveExternalLinks(html: string, host: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const decoded = decodeHtml(html)
    .replace(/\\u003d/g, "=")
    .replace(/\\u0026/g, "&")
    .replace(/\\u003c/g, "<")
    .replace(/\\u003e/g, ">");

  const hrefRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = hrefRe.exec(decoded))) {
    let href = decodeHtml(m[1]);
    try {
      const u = new URL(href, "https://search.brave.com");
      const embedded = u.searchParams.get("url") || u.searchParams.get("target") || u.searchParams.get("u");
      if (embedded?.startsWith("http")) href = embedded;
    } catch { }
    if (!href.startsWith("http")) continue;
    try {
      const u = new URL(href);
      if (!u.hostname.includes(host) || seen.has(u.toString())) continue;
      seen.add(u.toString());
      out.push(u.toString());
    } catch { }
  }
  return out;
}

async function discoverRyuugamesMetadata(base: string, allowAdult = true): Promise<{ codes: string[]; pages: string[]; message: string }> {
  const normalized = normalizeGameName(base) || base;
  const quoted = `"${normalized.replace(/^"|"$/g, "")}"`;
  const queries = [...new Set([
    `${quoted} Ryuugames`,
    `site:ryuugames.com ${quoted}`,
    `${quoted} RJ`,
    `${quoted} VJ`,
    normalized,
  ])];
  const codes = new Set<string>(extractCodes(base));
  const pages = new Set<string>();
  let searched = 0;
  let lastShape = "";

  for (const q of queries) {
    try {
      const html = await braveWebHtml(q, allowAdult);
      searched += 1;
      const decodedHtml = decodeHtml(html)
        .replace(/\\u003d/g, "=")
        .replace(/\\u0026/g, "&")
        .replace(/\\u003c/g, "<")
        .replace(/\\u003e/g, ">");
      lastShape = /captcha|verify you are human|challenge/i.test(decodedHtml)
        ? `blocked page ${Math.round(html.length / 1024)} KB`
        : `HTML ${Math.round(html.length / 1024)} KB`;

      [...extractCodes(html), ...extractCodes(decodedHtml)].forEach((x) => codes.add(x));
      extractBraveExternalLinks(decodedHtml, "ryuugames.com").forEach((x) => pages.add(x));
      if (codes.size || pages.size) break;
    } catch { }
  }

  const codeList = [...codes].slice(0, 8);
  const pageList = [...pages].slice(0, 8);
  let message = `Brave checked ${searched} query(s)`;
  if (lastShape) message += ` · ${lastShape}`;
  if (pageList.length) message += ` · links ${pageList.length}`;
  if (codeList.length) message += ` · codes ${codeList.join(", ")}`;
  return { codes: codeList, pages: pageList, message };
}

function isGoogleUiAsset(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes("google.com/images/branding") ||
    lower.includes("gstatic.com/ui/") ||
    lower.includes("gstatic.com/images/branding") ||
    lower.includes("fonts.gstatic.com") ||
    lower.includes("googleusercontent.com/a/") ||
    /favicon|sprite|logo_2x|googleg_/i.test(lower)
  );
}

function extractGoogleImagesFromHtml(html: string, limit: number): ArtworkResult[] {
  const out: ArtworkResult[] = [];
  const seen = new Set<string>();
  const thumbFallback: ArtworkResult[] = [];

  const addCandidate = (rawUrl: string, w = 0, h = 0, score = 70) => {
    let image = rawUrl
      .replace(/\\u003d/gi, "=")
      .replace(/\\u0026/gi, "&")
      .replace(/\\u002f/gi, "/")
      .replace(/\\\//g, "/")
      .replace(/&amp;/g, "&");
    try {
      if (image.includes("%3A%2F%2F") || image.includes("%2F")) {
        image = decodeURIComponent(image);
      }
    } catch { }
    if (!/^https?:\/\//i.test(image) || isGoogleUiAsset(image)) return;
    const key = image.split("#")[0];
    if (seen.has(key)) return;
    seen.add(key);

    if (image.includes("encrypted-tbn0.gstatic.com/images")) {
      thumbFallback.push(candidate("Google Images", image, "", "https://www.google.com/imghp", w, h, 50));
      return;
    }
    if (out.length < limit) {
      out.push(candidate("Google Images", image, "", "https://www.google.com/imghp", w, h, score));
    }
  };

  // 1. High-resolution original URLs embedded in Google Images script payloads
  const fullResPatterns = [
    /\["(https?:(?:\\\/\\\/|\/\/)[^"\\]+\.(?:jpe?g|png|webp)(?:\?[^"\\]*)?)",\s*(\d+),\s*(\d+)\]/gi,
    /\["(https?:(?:\\\/\\\/|\/\/)[^"\\]{12,})",\s*(\d{3,4}),\s*(\d{3,4})\]/gi,
    /[?&]imgurl=([^&"<>\\\s]+)/gi,
    /"ou":"(https?:[^"\\]+)"/gi,
  ];

  for (const re of fullResPatterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) && out.length < limit) {
      const n1 = Number(m[2]) || 0;
      const n2 = Number(m[3]) || 0;
      // Google AF_initDataCallback often uses [url, height, width]
      addCandidate(m[1], n2, n1, 75);
    }
  }

  // 2. Reliable Google encrypted thumbnail fallback (especially for basic HTML / gbv=1 responses)
  const thumbRe = /https?:\/\/encrypted-tbn0\.gstatic\.com\/images\?q=tbn:[^"'\\\s<>]+/gi;
  let tm: RegExpExecArray | null;
  while ((tm = thumbRe.exec(html)) && thumbFallback.length < limit) {
    addCandidate(tm[0], 0, 0, 50);
  }

  if (out.length < limit) {
    for (const item of thumbFallback) {
      if (out.length >= limit) break;
      out.push(item);
    }
  }
  return out;
}

async function searchGoogleImages(query: string, limit = 30, allowAdult = true): Promise<ArtworkResult[]> {
  const safe = allowAdult ? "off" : "active";
  const q = encodeURIComponent(query);
  const endpoints = [
    {
      url: `https://www.google.com/search?udm=2&hl=ko&gl=kr&safe=${safe}&q=${q}`,
      headers: BRAVE_HEADERS,
    },
    {
      url: `https://www.google.com/search?tbm=isch&hl=ko&gl=kr&safe=${safe}&q=${q}`,
      headers: GOOGLE_HEADERS,
    },
    {
      url: `https://www.google.com/search?tbm=isch&gbv=1&hl=ko&gl=kr&safe=${safe}&q=${q}`,
      headers: GOOGLE_HEADERS,
    },
  ];

  const merged: ArtworkResult[] = [];
  const seen = new Set<string>();

  for (const ep of endpoints) {
    if (merged.length >= limit) break;
    try {
      const html = await getText(ep.url, { headers: ep.headers });
      const found = extractGoogleImagesFromHtml(html, limit);
      for (const item of found) {
        if (seen.has(item.url)) continue;
        seen.add(item.url);
        merged.push(item);
        if (merged.length >= limit) break;
      }
      // If the first endpoint already returned plenty of high-res results, stop early.
      const highResCount = merged.filter((x) => !x.url.includes("encrypted-tbn0.gstatic.com")).length;
      if (highResCount >= Math.min(12, limit)) break;
    } catch {
      // try next Google Images endpoint
    }
  }

  return merged;
}

async function searchBraveImages(query: string, limit = 30, allowAdult = true): Promise<ArtworkResult[]> {
  const html = await braveImagesHtml(query, allowAdult);
  const out: ArtworkResult[] = [];
  const seen = new Set<string>();
  const decoded = decodeHtml(html)
    .replace(/\\u003d/g, "=")
    .replace(/\\u0026/g, "&")
    .replace(/\\\//g, "/");

  const regexes = [
    /https?:\/\/[^\s"'<>]+\.(?:jpg|jpeg|png|webp)(?:\?[^\s"'<>]*)?/gi,
    /src=["'](https?:\/\/[^"']+)["']/gi,
    /data-src=["'](https?:\/\/[^"']+)["']/gi,
  ];

  for (const re of regexes) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(decoded)) && out.length < limit) {
      const image = m[1] || m[0];
      if (!looksLikeUsefulImage(image) || seen.has(image)) continue;
      seen.add(image);
      let score = 55;
      if (/brave\.com/.test(image)) score -= 3;
      if (/logo/.test(query) && /logo/i.test(image)) score += 8;
      out.push(candidate("Brave Images", image, "", "https://search.brave.com/images", 0, 0, score));
    }
  }
  return out;
}

function isDlsiteWork(url: string): boolean {
  return /https?:\/\/[^/]*dlsite\.com\/(?:maniax|pro|soft|home|girls|girls-pro|bl|comic|books)\/work\/=\/product_id\/(?:RJ|VJ)\d+\.html/i.test(url);
}

function dlsiteUrlsForCode(code: string): string[] {
  const c = code.toUpperCase();
  const sections = c.startsWith("VJ") ? ["pro", "soft", "maniax", "home"] : ["maniax", "home", "pro"];
  return sections.map((section) => `https://www.dlsite.com/${section}/work/=/product_id/${c}.html`);
}

function dlsiteSearchUrls(query: string): string[] {
  const q = encodeURIComponent(query.replace(/^"|"$/g, ""));
  return [
    `https://www.dlsite.com/maniax/fsr/=/keyword/${q}/order/trend`,
    `https://www.dlsite.com/home/fsr/=/keyword/${q}/order/trend`,
    `https://www.dlsite.com/pro/fsr/=/keyword/${q}/order/trend`,
  ];
}

async function allImagesFromDlsitePage(pageUrl: string): Promise<ArtworkResult[]> {
  const html = await getText(pageUrl, { headers: DL_HEADERS });
  const title = extractMeta(html, "og:title") || extractMeta(html, "twitter:title") || "";
  const urls: string[] = [];
  const push = (u: string) => {
    const abs = absoluteUrl(u, pageUrl);
    if (looksLikeUsefulImage(abs) && !urls.includes(abs)) urls.push(abs);
  };

  for (const meta of ["og:image", "og:image:secure_url", "twitter:image", "twitter:image:src"]) {
    const value = extractMeta(html, meta);
    if (value) push(value);
  }

  const imgTagRe = /<img\b[^>]*>/gi;
  let tag: RegExpExecArray | null;
  while ((tag = imgTagRe.exec(html)) && urls.length < 140) {
    const raw = tag[0];
    for (const attr of ["src", "data-src", "data-original", "data-lazy-src", "data-cfsrc"]) {
      const m = raw.match(new RegExp(`${attr}=["']([^"']+)["']`, "i"));
      if (m?.[1]) push(m[1]);
    }
    for (const attr of ["srcset", "data-srcset"]) {
      const m = raw.match(new RegExp(`${attr}=["']([^"']+)["']`, "i"));
      if (m?.[1]) for (const u of extractSrcsetUrls(m[1], pageUrl)) push(u);
    }
  }

  return urls.slice(0, 90).map((image, i) => candidate("DLsite", image, title, pageUrl, 0, 0, 170 - Math.min(i, 60), image));
}

async function fetchFirstWorkingDlsite(urls: string[]): Promise<ArtworkResult[]> {
  for (const url of urls) {
    try {
      const found = await allImagesFromDlsitePage(url);
      if (found.length) return found;
    } catch { }
  }
  return [];
}

async function braveDlsiteDiscovery(base: string, allowAdult = true): Promise<{ codes: string[]; links: string[] }> {
  const normalized = normalizeGameName(base) || base;
  const html = await braveWebHtml(`site:dlsite.com "${normalized}"`, allowAdult);
  const decoded = decodeHtml(html)
    .replace(/\\u003d/g, "=")
    .replace(/\\u0026/g, "&")
    .replace(/\\u003c/g, "<")
    .replace(/\\u003e/g, ">");
  const codes = [...new Set([...extractCodes(html), ...extractCodes(decoded)])];
  const links = extractBraveExternalLinks(decoded, "dlsite.com").filter(isDlsiteWork);
  return { codes, links };
}

async function searchDlsite(base: string, discoveredCodes: string[], allowAdult = true): Promise<ArtworkResult[]> {
  const codes = new Set<string>([...extractCodes(base), ...discoveredCodes]);

  for (const code of codes) {
    const found = await fetchFirstWorkingDlsite(dlsiteUrlsForCode(code));
    if (found.length) return found;
  }

  const directQueries = buildBaseQueries(base);
  for (const keyword of directQueries) {
    for (const searchUrl of dlsiteSearchUrls(keyword)) {
      try {
        const html = await getText(searchUrl, { headers: DL_HEADERS });
        for (const code of extractCodes(html)) codes.add(code);
        const workLinks = extractLinks(html, searchUrl).filter(isDlsiteWork);
        for (const link of workLinks.slice(0, 8)) {
          try {
            const found = await allImagesFromDlsitePage(link);
            if (found.length) return found;
          } catch { }
        }
      } catch { }
    }
  }

  try {
    const discovered = await braveDlsiteDiscovery(base, allowAdult);
    for (const code of discovered.codes) codes.add(code);
    for (const link of discovered.links.slice(0, 8)) {
      try {
        const found = await allImagesFromDlsitePage(link);
        if (found.length) return found;
      } catch { }
    }
  } catch { }

  for (const code of codes) {
    const found = await fetchFirstWorkingDlsite(dlsiteUrlsForCode(code));
    if (found.length) return found;
  }
  return [];
}

async function searchSteamAssets(base: string, type: ArtworkType): Promise<ArtworkResult[]> {
  const query = encodeURIComponent((normalizeGameName(base) || base).replace(/^"|"$/g, ""));
  const url = `https://store.steampowered.com/search/?term=${query}`;
  const html = await getText(url, { headers: BRAVE_HEADERS });
  const ids = new Set<string>();
  const idRe = /\/app\/(\d+)\//g;
  let m: RegExpExecArray | null;
  while ((m = idRe.exec(html)) && ids.size < 6) ids.add(m[1]);

  const results: ArtworkResult[] = [];
  for (const appId of ids) {
    const pageUrl = `https://store.steampowered.com/app/${appId}/`;
    const baseAsset = `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${appId}`;
    const olderAsset = `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}`;
    if (type === "grid_p") {
      results.push(candidate("Steam Store", `${baseAsset}/library_600x900_2x.jpg`, `Steam app ${appId}`, pageUrl, 600, 900, 110));
      results.push(candidate("Steam Store", `${baseAsset}/library_600x900.jpg`, `Steam app ${appId}`, pageUrl, 600, 900, 108));
      results.push(candidate("Steam Store", `${olderAsset}/library_600x900.jpg`, `Steam app ${appId}`, pageUrl, 600, 900, 106));
    } else if (type === "grid_l") {
      results.push(candidate("Steam Store", `${baseAsset}/header.jpg`, `Steam app ${appId}`, pageUrl, 460, 215, 110));
      results.push(candidate("Steam Store", `${olderAsset}/header.jpg`, `Steam app ${appId}`, pageUrl, 460, 215, 108));
      results.push(candidate("Steam Store", `${olderAsset}/capsule_616x353.jpg`, `Steam app ${appId}`, pageUrl, 616, 353, 105));
    } else if (type === "hero") {
      results.push(candidate("Steam Store", `${baseAsset}/library_hero.jpg`, `Steam app ${appId}`, pageUrl, 1920, 620, 115));
      results.push(candidate("Steam Store", `${olderAsset}/library_hero.jpg`, `Steam app ${appId}`, pageUrl, 1920, 620, 112));
      results.push(candidate("Steam Store", `${olderAsset}/page_bg_generated_v6b.jpg`, `Steam app ${appId}`, pageUrl, 1438, 810, 102));
    } else if (type === "logo") {
      results.push(candidate("Steam Store", `${baseAsset}/logo.png`, `Steam app ${appId}`, pageUrl, 1000, 500, 115));
      results.push(candidate("Steam Store", `${olderAsset}/logo.png`, `Steam app ${appId}`, pageUrl, 1000, 500, 112));
      results.push(candidate("Steam Store", `${baseAsset}/library_logo.png`, `Steam app ${appId}`, pageUrl, 1000, 500, 110));
    }
  }
  return results;
}

function isAdultLike(base: string): boolean {
  const text = (normalizeGameName(base) || base).toLowerCase();
  return /\b(?:rj|vj)\d{6,8}\b/i.test(text)
    || /dlsite|ryuugames/.test(text)
    || /visual novel|eroge|18\+|hentai|同人|催眠|陵辱|触手/.test(text);
}

function dedupe(items: ArtworkResult[], type: ArtworkType, max: number): ArtworkResult[] {
  const seen = new Set<string>();
  const targetRatio = type === "grid_p" ? 2 / 3 : type === "grid_l" ? 460 / 215 : type === "hero" ? 1920 / 620 : 2;
  const minVisibleWidth = 151;
  const minVisibleHeight = 151;
  const preferredWidth = type === "grid_p" ? 300 : type === "grid_l" ? 460 : type === "hero" ? 960 : 500;
  const preferredHeight = type === "grid_p" ? 450 : type === "grid_l" ? 215 : type === "hero" ? 310 : 250;
  return items
    .filter((x) => {
      const key = (x.url || "").split("?")[0].toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      if (x.width > 0 && x.height > 0 && (x.width < minVisibleWidth || x.height < minVisibleHeight)) return false;
      let score = x.score || 0;
      if (x.width && x.height) {
        const ratio = x.width / x.height;
        const diff = Math.abs(Math.log(ratio / targetRatio));
        score += Math.max(0, Math.round(25 - diff * 25));
        if (x.width >= preferredWidth || x.height >= preferredHeight) score += 5;
        if (x.width >= preferredWidth * 2 || x.height >= preferredHeight * 2) score += 8;
      }
      const text = `${x.title || ""} ${x.url || ""}`.toLowerCase();
      if (/cover|poster|package|key.?visual|box.?art|jacket|main|modpub|hero|capsule|header|logo/.test(text)) score += 12;
      if (/avatar|favicon|screenshot|thumb|icon/.test(text)) score -= 15;
      if (x.source === "DLsite") score += 25;
      if (x.source === "Steam Store") score += 20;
      x.score = score;
      return true;
    })
    .sort((a, b) => (b.score || 0) - (a.score || 0))
    .slice(0, max);
}

async function runSource(source: string, fn: () => Promise<ArtworkResult[]>) {
  try {
    const results = await Promise.race([
      fn(),
      new Promise<ArtworkResult[]>((_, reject) => window.setTimeout(() => reject(new Error("timeout after 10s")), 10000)),
    ]);
    return { source, ok: true, results, message: "" };
  } catch (e) {
    return { source, ok: false, results: [] as ArtworkResult[], message: e instanceof Error ? e.message : String(e) };
  }
}

export async function searchWebImages(
  query: string,
  type: ArtworkType,
  maxResults = 48,
  allowAdult = true,
  sourceMode: SearchMode = "smart",
): Promise<WebSearchResponse> {
  const base = query.trim();
  const normalized = normalizeGameName(base) || base;
  const imageQueries = buildImageQueries(base, type);
  const imageQuery = imageQueries[0] || `${normalized} ${IMAGE_HINT[type]}`.trim();

  const generalSearch = async (): Promise<WebSearchResponse> => {
    const [steam, brave, google] = await Promise.all([
      runSource("Steam Store", () => searchSteamAssets(base, type)),
      runSource("Brave Images", () => searchBraveImages(imageQuery, 28, allowAdult)),
      runSource("Google Images", () => searchGoogleImages(imageQuery, 28, allowAdult)),
    ]);
    const all = [...steam.results, ...brave.results, ...google.results];
    return {
      engine: [steam.results.length ? "Steam" : "", brave.results.length ? "Brave Images" : "", google.results.length ? "Google Images" : ""].filter(Boolean).join(" + ") || "general",
      query: imageQuery,
      results: dedupe(all, type, maxResults),
      diagnostics: [
        { source: steam.source, ok: steam.ok, count: steam.results.length, message: steam.message || "Steam store search + asset URL candidates" },
        { source: brave.source, ok: brave.ok, count: brave.results.length, message: brave.message || "Brave image search" },
        { source: google.source, ok: google.ok, count: google.results.length, message: google.message || "Google Images fallback" },
      ],
    };
  };

  const adultSearch = async (): Promise<WebSearchResponse> => {
    let metadata = { codes: extractCodes(base), pages: [] as string[], message: "Brave game-name search not used" };
    try {
      metadata = await Promise.race([
        discoverRyuugamesMetadata(base, allowAdult),
        new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("metadata timeout")), 7000)),
      ]);
    } catch {
      metadata.message = "Brave game-name search failed";
    }
    const [dlsite, brave, google] = await Promise.all([
      runSource("DLsite", () => searchDlsite(base, metadata.codes, allowAdult)),
      runSource("Brave Images", () => searchBraveImages(imageQuery, 24, allowAdult)),
      runSource("Google Images", () => searchGoogleImages(imageQuery, 24, allowAdult)),
    ]);
    const all = [...dlsite.results, ...brave.results, ...google.results];
    return {
      engine: [dlsite.results.length ? "DLsite" : "", brave.results.length ? "Brave Images" : "", google.results.length ? "Google Images" : ""].filter(Boolean).join(" + ") || "adult",
      query: base,
      results: dedupe(all, type, maxResults),
      diagnostics: [
        { source: "Ryuugames via Brave search", ok: true, count: metadata.pages.length || metadata.codes.length, message: metadata.message },
        { source: dlsite.source, ok: dlsite.ok, count: dlsite.results.length, message: dlsite.message || "Direct DLsite search + code lookup" },
        { source: brave.source, ok: brave.ok, count: brave.results.length, message: brave.message },
        { source: google.source, ok: google.ok, count: google.results.length, message: google.message },
      ],
    };
  };

  if (sourceMode === "smart") {
    if (isAdultLike(base)) return adultSearch();
    const [general, adult] = await Promise.all([generalSearch(), adultSearch()]);
    return {
      engine: [general.engine, adult.engine].filter(Boolean).join(" + ") || "smart",
      query: base,
      results: dedupe([...general.results, ...adult.results], type, maxResults),
      diagnostics: [
        ...(general.diagnostics ?? []),
        ...(adult.diagnostics ?? []),
      ],
    };
  }
  if (sourceMode === "general") {
    return generalSearch();
  }
  if (sourceMode === "adult") {
    return adultSearch();
  }
  if (sourceMode === "ryuugames") {
    let metadata = { codes: [] as string[], pages: [] as string[], message: "Brave game-name search not used" };
    try { metadata = await discoverRyuugamesMetadata(base, allowAdult); } catch { }
    const dlsite = await runSource("DLsite from Ryuugames metadata", () => searchDlsite(base, metadata.codes, allowAdult));
    return {
      engine: dlsite.results.length ? "Ryuugames metadata → DLsite" : "ryuugames metadata",
      query: base,
      results: dedupe(dlsite.results, type, maxResults),
      diagnostics: [
        { source: "Ryuugames via Brave search", ok: true, count: metadata.pages.length || metadata.codes.length, message: metadata.message },
        { source: dlsite.source, ok: dlsite.ok, count: dlsite.results.length, message: dlsite.message || "DLsite searched using game name and any discovered code" },
      ],
    };
  }
  if (sourceMode === "steam") {
    const steam = await runSource("Steam Store", () => searchSteamAssets(base, type));
    return {
      engine: steam.results.length ? "Steam Store" : "steam",
      query: base,
      results: dedupe(steam.results, type, maxResults),
      diagnostics: [{ source: steam.source, ok: steam.ok, count: steam.results.length, message: steam.message || "Steam store search + asset URL candidates" }],
    };
  }

  if (sourceMode === "dlsite") {
    const dlsite = await runSource("DLsite", () => searchDlsite(base, [], allowAdult));
    return {
      engine: dlsite.results.length ? "DLsite" : "dlsite",
      query: base,
      results: dedupe(dlsite.results, type, maxResults),
      diagnostics: [{ source: dlsite.source, ok: dlsite.ok, count: dlsite.results.length, message: dlsite.message }],
    };
  }
  if (sourceMode === "brave") {
    const brave = await runSource("Brave Images", () => searchBraveImages(imageQuery, 40, allowAdult));
    return {
      engine: brave.results.length ? "Brave Images" : "brave",
      query: imageQuery,
      results: dedupe(brave.results, type, maxResults),
      diagnostics: [{ source: brave.source, ok: brave.ok, count: brave.results.length, message: brave.message }],
    };
  }
  if (sourceMode === "google") {
    const google = await runSource("Google Images", () => searchGoogleImages(base, 40, allowAdult));
    return {
      engine: google.results.length ? "Google Images" : "google",
      query: base,
      results: dedupe(google.results, type, maxResults),
      diagnostics: [{ source: google.source, ok: google.ok, count: google.results.length, message: google.message }],
    };
  }

  return generalSearch();
}

export function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => window.setTimeout(() => reject(new Error(`${label} timeout after ${Math.round(ms / 1000)}s`)), ms)),
  ]);
}
