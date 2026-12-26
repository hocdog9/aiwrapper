import { XMLValidator } from "fast-xml-parser";

type Answer = { provider: string; content: string };

// Preview only complete, static SVGs. Never insert provider markup into the page.
export function svgPreview(content: string): string | null {
  const svg = content.match(/<svg\b[\s\S]*?<\/svg\s*>/i)?.[0];
  if (!svg || svg.length > 64_000 || /<!|<\?|\bon[a-z]+\s*=|\b(?:href|src)\s*=|@import/i.test(svg)) return null;
  const allowed = /^(svg|g|defs|path|rect|circle|ellipse|line|polygon|polyline|text|tspan|title|desc|linearGradient|radialGradient|stop|clipPath|mask|style)$/;
  for (const tag of svg.matchAll(/<\/?([\w:.-]+)/g)) {
    if (!allowed.test(tag[1])) return null;
  }
  if (/url\s*\((?!\s*['"]?#)/i.test(svg) || XMLValidator.validate(svg) !== true) return null;
  const standalone = /^<svg\b[^>]*\sxmlns\s*=/.test(svg)
    ? svg : svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  try {
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(standalone);
  } catch {
    return null;
  }
}

export function generatedArtwork(answer: string, responses: Answer[]) {
  const previews = new Map<string, string>();
  for (const { provider, content } of responses) {
    const url = svgPreview(content);
    if (url && !previews.has(url)) previews.set(url, provider);
  }
  const consolidated = svgPreview(answer);
  if (consolidated && !previews.has(consolidated)) previews.set(consolidated, "Merune");
  return Array.from(previews, ([url, provider]) => ({ url, provider }));
}
