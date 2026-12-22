/** Protect price notation before the math plugin sees it. Leave code and equations intact. */
export function normalizeMarkdown(text: string): string {
  // Do not rewrite literal code (including examples of dollar/math syntax).
  return text.split(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`+[^`\n]*`+)/g).map((part, index) => {
    if (index % 2) return part;
    return part
      // Restaurant price tiers: ($), ($$), etc. are labels, not math delimiters.
      .replace(/\(\s*(\${1,4})\s*\)/g, (_match, dollars: string) => `(${dollars.replace(/\$/g, "\\$")})`)
      // The same tiers are often written in prose: "a $ lunch" or "For $$, try…".
      // A math delimiter normally touches its expression, so only protect a run
      // that is itself separated from surrounding prose.
      .replace(/(?<![\S\\$])(\${1,4})(?=\s|[,.;:!?]|$)/g, (_match, dollars: string) => dollars.replace(/\$/g, "\\$"))
      // Currency amounts and ranges, but preserve deliberately delimited math such as $5$ or $2x$.
      // Without range support, two values such as C$60–100 and C$35–55 can be parsed as one
      // long math expression, which collapses spaces and applies math typography to prose.
      .replace(
        /(?<![\\$])\$(\d[\d,]*(?:\.\d+)?(?:\s*[–—-]\s*\d[\d,]*(?:\.\d+)?)?)(?=$|[\s,;:!?)]|\.(?:\s|$))/g,
        "\\$$$1",
      )
      .replace(/\\\[([\s\S]*?)\\\]/g, (_match, math: string) => `$$${math}$$`)
      .replace(/\\\(([\s\S]*?)\\\)/g, (_match, math: string) => `$${math}$`);
  }).join("");
}
