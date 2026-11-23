"use client";

import katex from "katex";
import "katex/dist/katex.min.css";
import { isMarkupTagName, TAG_SOURCE } from "@/lib/question-markup";

// The only tags we intentionally store in question / passage content
// (lib/paste/content.ts writes them). Attributes are dropped, except the few
// list and table ones handled in rebuildTag.
const ALLOWED_TAGS = /^(?:u|strong|b|em|i|s|sup|sub|span|br|ul|ol|li|table|thead|tbody|tr|td|th)$/i;
const BLOCK_TAG = /\s*(<\/?(?:ul|ol|li|table|thead|tbody|tr|td|th)\b[^>]*>)\s*/g;

const OL_STYLE: Record<string, string> = {
  "1": "decimal", a: "lower-alpha", A: "upper-alpha", i: "lower-roman", I: "upper-roman",
};

function attr(attrs: string, name: string): string | undefined {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(attrs);
  return m ? (m[1] ?? m[2] ?? m[3]) : undefined;
}

/**
 * Keep only validated attributes: <ol type="a" start="3"> (types "a", "a)"
 * and "(a)" — the ")" forms are @counter-styles in globals.css), <ul
 * type="circle">, and colspan/rowspan on cells.
 */
function rebuildTag(slash: string, rawTag: string, attrs: string): string {
  const tag = rawTag.toLowerCase();
  if (slash || !attrs) return `<${slash}${tag}>`;
  let out = "";
  if (tag === "ol") {
    const type = /^(\()?([1aAiI])(\))?$/.exec(attr(attrs, "type") ?? "");
    if (type) {
      const base = OL_STYLE[type[2]];
      const style = type[1] && type[3] ? `vc-${base}-wrap` : type[3] ? `vc-${base}-paren` : base;
      if (style !== "decimal") out += ` style="list-style-type:${style}"`;
    }
    const start = attr(attrs, "start");
    if (start && /^\d{1,4}$/.test(start) && +start !== 1) out += ` start="${+start}"`;
  } else if (tag === "ul") {
    const type = attr(attrs, "type")?.toLowerCase();
    if (type === "circle" || type === "square" || type === "none") {
      out += ` style="list-style-type:${type}"`;
    }
  } else if (tag === "td" || tag === "th") {
    for (const name of ["colspan", "rowspan"]) {
      const v = attr(attrs, name);
      if (v && /^\d{1,2}$/.test(v) && +v > 1) out += ` ${name}="${+v}"`;
    }
  }
  return `<${tag}${out}>`;
}

/**
 * Remove MS Word HTML cruft:
 *   1. Strip HTML comment blocks (<!--...-->) which contain Word CSS
 *   2. Rebuild the safe set of tags we intentionally store and strip all
 *      other tags; any other "<" is escaped, so "3<x<7" and "If x<y and y>z"
 *      stay text instead of swallowing what follows
 *   3. Squeeze the whitespace around list and table tags so `white-space:
 *      pre-wrap` doesn't render it as blank lines
 */
const TAG_OR_LT = new RegExp(`${TAG_SOURCE}|<(?=[a-zA-Z/!?])`, "g");

function sanitizeContent(raw: string): string {
  let s = raw.replace(/<!--[\s\S]*?-->/g, "").replace(/<!\[[^\]]*\]>/g, "");
  s = s.replace(
    TAG_OR_LT,
    (match: string, slash: string | undefined, tag: string | undefined, attrs: string | undefined) => {
      if (tag === undefined || !isMarkupTagName(tag)) return `&lt;${match.slice(1)}`;
      return ALLOWED_TAGS.test(tag) ? rebuildTag(slash ?? "", tag, (attrs ?? "").trim()) : "";
    }
  );
  s = s.replace(BLOCK_TAG, "$1");
  // Wide tables scroll inside their own box on phones
  s = s.replace(/<table>/g, '<div class="math-table"><table>').replace(/<\/table>/g, "</table></div>");
  return s.trim();
}

// "\$" is a literal dollar sign; it's parked here while math is found
const ESCAPED_DOLLAR = "";

/** The math source as KaTeX should see it: HTML entities decoded */
function decodeMath(src: string): string {
  return src
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;| /g, " ")
    .replace(/&amp;/g, "&")
    .replace(//g, "\\$")
    .trim();
}

function tex(src: string, displayMode: boolean, original: string): string {
  try {
    return katex.renderToString(decodeMath(src), { displayMode, throwOnError: false });
  } catch {
    return original;
  }
}

function renderMath(content: string): string {
  const cleaned = sanitizeContent(content).replace(/\\\$/g, ESCAPED_DOLLAR);
  // Process block math first: $$...$$. It is a block with its own margins, so
  // the line breaks around it would only stack extra blank lines (pre-wrap).
  let result = cleaned.replace(/\n*\$\$([\s\S]+?)\$\$\n*/g, (m, math: string) => tex(math, true, m));

  // Then inline math: $...$. As in Pandoc, the opening $ must be followed and
  // the closing $ preceded by a non-space, and the closing $ not followed by a
  // digit, so prices ("$15 each and $8 each", "$5–$10") stay text. "$ x $",
  // padded on both sides, is still math.
  result = result.replace(
    /\$(?:(?=\S)([^$\n]*?\S)|\s([^$\n]*?)\s)\$(?!\d)/g,
    (m, tight: string | undefined, padded: string | undefined) => tex(tight ?? padded ?? "", false, m)
  );

  return result.replace(//g, "$");
}

interface MathRendererProps {
  content: string;
  className?: string;
}

export default function MathRenderer({ content, className }: MathRendererProps) {
  const html = renderMath(content);
  return (
    <div
      className={className ? `math-content ${className}` : "math-content"}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
