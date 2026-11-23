/**
 * Clipboard → exam question content.
 *
 * Question text is stored as plain text with "\n" line breaks (rendered with
 * white-space: pre-wrap by <MathRenderer>), a few inline tags (<strong> <em>
 * <u> <s> <sup> <sub>), <ul>/<ol>/<table> markup and $LaTeX$. This turns
 * whatever was copied — Word, Google Docs, a web page, a PDF — into that
 * format so the question reads the way the source did.
 *
 * Formatting is read the way the browser sees it: the pasted HTML is laid out
 * in a hidden shadow root with its own stylesheet, and every text run takes its
 * bold/italic/underline/sub/superscript from computed style. Google Docs marks
 * bold as <span style="font-weight:700"> inside a <b style="font-weight:normal">
 * wrapper, and Word uses classes from its own <style>, so tag names alone lie.
 *
 * Browser-only (DOMParser, getComputedStyle).
 */

import { isMarkupTagName, TAG_SOURCE } from "../question-markup";
import { mathmlToLatex, ommlCommentToLatex } from "./math";

export interface PasteResult {
  content: string;
  /** Pictures in the copied content, which can't be pasted as text */
  droppedImages: number;
  /** Equations that could only be read as a picture */
  droppedEquations: number;
}

export interface PasteOptions {
  /** One-line fields (answer options): line breaks become spaces */
  singleLine?: boolean;
}

// ── Inline formatting ────────────────────────────────────────────────────────

const B = 1, I = 2, U = 4, S = 8, SUP = 16, SUB = 32;
// Outermost first; a stable order lets neighbouring runs share open tags
const TAGS: ReadonlyArray<readonly [number, string]> = [
  [B, "strong"], [I, "em"], [U, "u"], [S, "s"], [SUP, "sup"], [SUB, "sub"],
];

// "&" that the HTML parser would read as a character reference: "&#…", "&name;",
// or one of the legacy names it also accepts without the semicolon
const ENTITY_START =
  /&(?=#|[a-zA-Z][a-zA-Z0-9]*;|amp|lt|gt|quot|nbsp|copy|reg|not|deg|micro|para|sect|shy|times|divide|plusmn|middot|cent|pound|yen|laquo|raquo|frac|sup[123]|ord[fm]|acute|cedil|uml|macr|iexcl|iquest|curren|brvbar|szlig|aelig|eth|thorn|[a-zA-Z](?:acute|grave|circ|uml|tilde|ring|cedil|slash))/gi;

const TAG = new RegExp(TAG_SOURCE, "g");

/**
 * Text from HTML is literal. Escape only what would turn into markup — a
 * real-looking tag, "<!", or a character reference — so the stored text
 * stays readable ("3<x<7", "AT&T" are left as they are).
 */
function escapeText(s: string): string {
  return s
    .replace(ENTITY_START, "&amp;")
    .replace(TAG, (tag, _slash: string, name: string) => (isMarkupTagName(name) ? `&lt;${tag.slice(1)}` : tag))
    .replace(/<(?=[!?])/g, "&lt;");
}

type Mode = "block" | "inline" | "single";
type WhiteSpace = "normal" | "pre" | "pre-line";

/**
 * Output for one container. "block" is the field itself (breaks are "\n"),
 * "inline" a list item or table cell (breaks are <br>), "single" a one-line
 * field (breaks are spaces). Spaces collapse the way CSS collapses them.
 */
class Out {
  private parts: string[] = [];
  private open: string[] = [];
  private fmt = 0;
  private started = false;
  /** Line breaks owed before the next content */
  private pending = 0;
  /** Line breaks written since the last content */
  private trailing = 0;
  /** A collapsible space owed before the next content, with its format */
  private space: number | null = null;

  /** `base`: formatting the container already shows (a header cell is bold) */
  constructor(readonly mode: Mode, private base = 0) {}

  private setFmt(fmt: number) {
    const f = fmt & ~this.base;
    if (f === this.fmt) return;
    const want = TAGS.filter(([bit]) => f & bit).map(([, tag]) => tag);
    let keep = 0;
    while (keep < this.open.length && this.open[keep] === want[keep]) keep++;
    for (let j = this.open.length - 1; j >= keep; j--) this.parts.push(`</${this.open[j]}>`);
    for (let j = keep; j < want.length; j++) this.parts.push(`<${want[j]}>`);
    this.open = want;
    this.fmt = f;
  }

  private newline(count: number) {
    this.setFmt(0);
    this.parts.push((this.mode === "inline" ? "<br>" : "\n").repeat(count));
    this.trailing += count;
  }

  private flushBreaks() {
    if (this.pending > 0) this.newline(this.pending);
    this.pending = 0;
  }

  private atLineStart() {
    return !this.started || this.pending > 0 || this.trailing > 0;
  }

  /** Block boundary: the next content starts `n` line breaks after the last (2 = a blank line) */
  block(n: 1 | 2) {
    if (!this.started) return;
    if (this.mode === "single") {
      this.space ??= 0;
      return;
    }
    const want = this.mode === "inline" ? 1 : n;
    this.pending = Math.max(this.pending, want - this.trailing);
    this.space = null;
  }

  /** <br>, or a newline in preformatted text */
  br() {
    if (!this.started) return;
    if (this.mode === "single") {
      this.space ??= 0;
      return;
    }
    this.flushBreaks();
    this.space = null;
    this.newline(1);
  }

  private emit(s: string, f: number) {
    this.flushBreaks();
    if (this.space !== null) {
      this.setFmt(this.space);
      this.parts.push(" ");
      this.space = null;
    }
    this.setFmt(f);
    this.parts.push(s);
    this.started = true;
    this.trailing = 0;
  }

  text(raw: string, f: number, ws: WhiteSpace) {
    if (ws === "normal") {
      this.collapsed(raw.replace(/[ \t\n\r\f]+/g, " "), f);
      return;
    }
    raw.replace(/\r\n?/g, "\n").split("\n").forEach((line, i) => {
      if (i > 0) this.br();
      if (ws === "pre-line") this.collapsed(line.replace(/[ \t\f]+/g, " "), f);
      else if (line) {
        // Preserved runs of spaces: list items and cells don't render pre-wrap
        const kept =
          this.mode === "block"
            ? line
            : line.replace(/\t/g, " ").replace(/ {2,}/g, (m) => " " + " ".repeat(m.length - 1));
        this.emit(escapeText(kept), f);
      }
    });
  }

  private collapsed(s: string, f: number) {
    if (!s) return;
    if (s.startsWith(" ") && !this.atLineStart()) this.space ??= f;
    const core = s.replace(/^ +| +$/g, "");
    if (!core) return;
    this.emit(escapeText(core), f);
    if (s.endsWith(" ")) this.space = f;
  }

  math(latex: string, display: boolean, f: number) {
    const src = escapeText(latex.replace(/\s*\n\s*/g, " "));
    this.emit(display ? `$$${src}$$` : `$${src}$`, f);
  }

  /** A list or table: block-level markup on its own line */
  raw(html: string) {
    this.space = null;
    if (this.mode === "block") {
      if (this.started) {
        this.pending = Math.max(this.pending, 1 - this.trailing);
        this.flushBreaks();
      }
      this.setFmt(0);
      this.parts.push(html, "\n");
    } else {
      this.pending = 0;
      this.setFmt(0);
      this.parts.push(html);
    }
    this.started = true;
    this.trailing = 1;
  }

  finish(): string {
    this.setFmt(0);
    const s = this.parts.join("");
    return this.mode === "inline" ? s.replace(/(?:<br>)+$/, "") : s;
  }
}

// ── Symbol fonts ─────────────────────────────────────────────────────────────

// Word's Symbol font draws Greek and maths at ASCII code points ("p" is π)
const SYMBOL_FONT: Record<string, string> = {
  A: "Α", B: "Β", C: "Χ", D: "Δ", E: "Ε", F: "Φ", G: "Γ", H: "Η", I: "Ι", J: "ϑ", K: "Κ",
  L: "Λ", M: "Μ", N: "Ν", O: "Ο", P: "Π", Q: "Θ", R: "Ρ", S: "Σ", T: "Τ", U: "Υ", V: "ς",
  W: "Ω", X: "Ξ", Y: "Ψ", Z: "Ζ",
  a: "α", b: "β", c: "χ", d: "δ", e: "ε", f: "φ", g: "γ", h: "η", i: "ι", j: "ϕ", k: "κ",
  l: "λ", m: "μ", n: "ν", o: "ο", p: "π", q: "θ", r: "ρ", s: "σ", t: "τ", u: "υ", v: "ϖ",
  w: "ω", x: "ξ", y: "ψ", z: "ζ",
  '"': "∀", $: "∃", "'": "∋", "*": "∗", "-": "−", "@": "≅", "\\": "∴", "^": "⊥", "~": "∼",
  "¡": "ϒ", "¢": "′", "£": "≤", "¤": "⁄", "¥": "∞", "¦": "ƒ",
  "§": "♣", "¨": "♦", "©": "♥", "ª": "♠", "«": "↔", "¬": "←",
  "­": "↑", "®": "→", "¯": "↓", "°": "°", "±": "±", "²": "″",
  "³": "≥", "´": "×", "µ": "∝", "¶": "∂", "·": "•", "¸": "÷",
  "¹": "≠", "º": "≡", "»": "≈", "¼": "…", "À": "ℵ", "Á": "ℑ",
  "Â": "ℜ", "Ã": "℘", "Ä": "⊗", "Å": "⊕", "Æ": "∅", "Ç": "∩",
  "È": "∪", "É": "⊃", "Ê": "⊇", "Ë": "⊄", "Ì": "⊂", "Í": "⊆",
  "Î": "∈", "Ï": "∉", "Ð": "∠", "Ñ": "∇", "Õ": "∏", "Ö": "√",
  "×": "⋅", "Ø": "¬", "Ù": "∧", "Ú": "∨", "Û": "⇔", "Ü": "⇐",
  "Ý": "⇑", "Þ": "⇒", "ß": "⇓", "à": "◊", "á": "〈", "å": "∑",
  "ñ": "〉", "ò": "∫",
};

const WINGDINGS_FONT: Record<string, string> = {
  l: "●", n: "■", o: "□", q: "❑", u: "◆", v: "❖", "§": "▪", "¨": "◻",
  "Ø": "➢", "û": "✘", "ü": "✔", "\u009f": "•",
};

function mapSymbolFont(text: string, fontFamily: string): string {
  const font = fontFamily.split(",")[0].replace(/["']/g, "").trim().toLowerCase();
  const table = font === "symbol" ? SYMBOL_FONT : font.startsWith("wingdings") ? WINGDINGS_FONT : null;
  // Word also writes symbol-font characters as private-use U+F0xx
  if (!table && !/[-]/.test(text)) return text;
  return Array.from(text, (ch) => {
    const code = ch.charCodeAt(0);
    const isPua = code >= 0xf020 && code <= 0xf0ff;
    if (!table && !isPua) return ch;
    const c = isPua ? String.fromCharCode(code - 0xf000) : ch;
    return (table ?? SYMBOL_FONT)[c] ?? c;
  }).join("");
}

// ── Preparing the pasted document ────────────────────────────────────────────

/** Replace an equation with a placeholder the walker writes out as $LaTeX$ */
function mathToken(doc: Document, latex: string, display: boolean): HTMLElement {
  const el = doc.createElement("span");
  el.setAttribute("data-vc-math", latex);
  if (display) el.setAttribute("data-vc-display", "");
  return el;
}

function convertWordEquations(doc: Document, result: PasteResult) {
  const comments: Comment[] = [];
  const it = doc.createTreeWalker(doc.body, NodeFilter.SHOW_COMMENT);
  for (let n = it.nextNode(); n; n = it.nextNode()) comments.push(n as Comment);

  // Each equation is OMML in a comment, then its picture between
  // <![if !msEquation]> and <![endif]> for apps that can't read OMML
  let picturePending = false;
  for (const c of comments) {
    if (!c.parentNode) continue;
    if (/^\s*\[if gte msEquation/i.test(c.data)) {
      const eq = ommlCommentToLatex(c.data);
      if (eq) c.parentNode.insertBefore(mathToken(doc, eq.latex, eq.display), c);
      else result.droppedEquations++;
      picturePending = true;
      c.remove();
    } else if (/^\s*\[if !msEquation\]/i.test(c.data)) {
      for (let n = c.nextSibling; n; ) {
        const next = n.nextSibling;
        const end = n.nodeType === Node.COMMENT_NODE && /^\s*\[endif\]/i.test((n as Comment).data);
        n.parentNode?.removeChild(n);
        if (end) break;
        n = next;
      }
      if (!picturePending) result.droppedEquations++;
      picturePending = false;
      c.remove();
    }
  }
}

/**
 * Google Docs wraps everything it copies in <b id="docs-internal-guid-…"
 * style="font-weight:normal">. It is never real bold, so unwrap it rather
 * than rely on that inline style being there.
 */
function unwrapGoogleDocs(doc: Document) {
  for (const b of Array.from(doc.body.querySelectorAll('b[id^="docs-internal-guid"]'))) {
    b.replaceWith(...Array.from(b.childNodes));
  }
}

function convertWebMath(doc: Document) {
  for (const el of Array.from(doc.body.querySelectorAll(".katex, mjx-container, math"))) {
    if (!el.isConnected) continue;
    const math = el.localName === "math" ? el : el.querySelector("math");
    const latex = math ? mathmlToLatex(math) : "";
    if (!latex) continue;
    const display =
      !!el.closest(".katex-display") ||
      math?.getAttribute("display") === "block" ||
      el.getAttribute("display") === "true";
    const target = el.closest(".katex-display") ?? el;
    target.replaceWith(mathToken(doc, latex, display));
  }
}

const MSO_LIST = /mso-list:\s*(l\d+)\s+level(\d+)/i;

/** The typed bullet or number Word puts in front of a list paragraph, removed from it */
function takeMarker(p: Element): string {
  const it = p.ownerDocument.createTreeWalker(p, NodeFilter.SHOW_COMMENT);
  for (let c = it.nextNode(); c; c = it.nextNode()) {
    if (!/^\s*\[if !supportLists\]/i.test((c as Comment).data)) continue;
    let text = "";
    const remove: Node[] = [c];
    let n = c.nextSibling;
    while (n && !(n.nodeType === Node.COMMENT_NODE && /^\s*\[endif\]/i.test((n as Comment).data))) {
      text += n.textContent ?? "";
      remove.push(n);
      n = n.nextSibling;
    }
    if (n) remove.push(n);
    remove.forEach((x) => x.parentNode?.removeChild(x));
    return text;
  }
  const ignore = Array.from(p.querySelectorAll("span")).find((s) =>
    /mso-list:\s*ignore/i.test(s.getAttribute("style") ?? "")
  );
  if (ignore) {
    const text = ignore.textContent ?? "";
    ignore.remove();
    return text;
  }
  return "";
}

function romanValue(s: string): number {
  const v: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
  let total = 0;
  const chars = s.toLowerCase();
  for (let k = 0; k < chars.length; k++) {
    const cur = v[chars[k]], next = v[chars[k + 1]] ?? 0;
    total += cur < next ? -cur : cur;
  }
  return total;
}

/** "·" → bullet list, "3." → <ol start=3>, "b)" → <ol type="a)" start=2> */
function markerFormat(raw: string): { tag: "ul" | "ol"; type: string; start: number } {
  const m = raw.replace(/[\s ]+/g, "");
  const r = /^(\()?(\d+|[a-zA-Z]{1,6})([.)])?$/.exec(m);
  if (!r || (!/^\d+$/.test(r[2]) && !r[3])) {
    const type = m === "o" || m === "◦" ? "circle" : /^[§▪■n]$/.test(m) ? "square" : "disc";
    return { tag: "ul", type, start: 1 };
  }
  const [, open, body, close] = r;
  let kind: string, start: number;
  if (/^\d+$/.test(body)) [kind, start] = ["1", parseInt(body, 10)];
  else if (/^[ivxlcdm]+$/i.test(body) && (body.length > 1 || /^i$/i.test(body))) {
    [kind, start] = [body === body.toLowerCase() ? "i" : "I", romanValue(body)];
  } else {
    [kind, start] = [body === body.toLowerCase() ? "a" : "A", body.toLowerCase().charCodeAt(0) - 96];
  }
  const type = open && close === ")" ? `(${kind})` : close === ")" ? `${kind})` : kind;
  return { tag: "ol", type, start };
}

/**
 * Word's lists are paragraphs (<p style="mso-list:l0 level1">) with the
 * bullet or number typed in front. Rebuild them as nested <ul>/<ol>.
 */
function convertWordLists(doc: Document) {
  const items = new Set(
    Array.from(doc.body.querySelectorAll("*")).filter(
      (el) => el.localName !== "li" && MSO_LIST.test(el.getAttribute("style") ?? "")
    )
  );
  const done = new Set<Element>();

  for (const first of items) {
    if (done.has(first)) continue;
    const group: Element[] = [];
    for (let n: Node | null = first; n; n = n.nextSibling) {
      if (n.nodeType === Node.ELEMENT_NODE && items.has(n as Element)) {
        group.push(n as Element);
        done.add(n as Element);
      } else if (
        !(n.nodeType === Node.COMMENT_NODE || (n.nodeType === Node.TEXT_NODE && !n.textContent?.trim()))
      ) {
        break;
      }
    }

    const roots: Element[] = [];
    const stack: { level: number; id: string; list: Element }[] = [];
    for (const p of group) {
      const [, id, lvl] = MSO_LIST.exec(p.getAttribute("style") ?? "") ?? [];
      const level = parseInt(lvl, 10);
      const fmt = markerFormat(takeMarker(p));

      while (stack.length && stack[stack.length - 1].level > level) stack.pop();
      let top = stack[stack.length - 1];
      if (top && top.level === level && (top.id !== id || top.list.localName !== fmt.tag)) {
        stack.pop();
        top = stack[stack.length - 1];
      }
      if (!top || top.level < level) {
        const list = doc.createElement(fmt.tag);
        list.setAttribute("data-vc-type", fmt.type);
        if (fmt.tag === "ol" && fmt.start !== 1) list.setAttribute("start", String(fmt.start));
        if (top) {
          const parentItem = top.list.lastElementChild ?? top.list.appendChild(doc.createElement("li"));
          parentItem.appendChild(list);
        } else {
          roots.push(list);
        }
        stack.push({ level, id, list });
        top = stack[stack.length - 1];
      }
      const li = doc.createElement("li");
      // Paragraph-level formatting (a bold list paragraph, Word's classes) stays
      for (const a of ["class", "style"]) {
        const v = p.getAttribute(a);
        if (v) li.setAttribute(a, v);
      }
      while (p.firstChild) li.appendChild(p.firstChild);
      top.list.appendChild(li);
    }
    group[0].before(...roots);
    group.forEach((p) => p.remove());
  }
}

const DROP = [
  "script", "style", "noscript", "template", "iframe", "frame", "object", "embed", "applet",
  "link", "meta", "title", "base", "input", "select", "textarea", "button", "audio", "video",
  "source", "track", "map", "area", "svg", "canvas", "picture", "img",
].join(",");

const KEEP_ATTRS = new Set([
  "class", "style", "hidden", "colspan", "rowspan", "start", "type",
  "data-vc-type", "data-vc-math", "data-vc-display",
]);

/** Remove what isn't text and anything that could load or run something */
function scrub(doc: Document, result: PasteResult) {
  for (const el of Array.from(doc.body.querySelectorAll(DROP))) {
    if (!el.isConnected) continue;
    if (el.localName === "img") result.droppedImages++;
    el.remove();
  }
  for (const el of Array.from(doc.body.querySelectorAll("*"))) {
    for (const a of Array.from(el.attributes)) {
      if (!KEEP_ATTRS.has(a.name)) el.removeAttribute(a.name);
    }
    const style = el.getAttribute("style");
    if (style && /url\s*\(/i.test(style)) el.setAttribute("style", style.replace(/url\s*\([^)]*\)/gi, "none"));
  }
}

function pastedCss(doc: Document): string {
  return Array.from(doc.querySelectorAll("style"))
    .map((s) => s.textContent ?? "")
    .join("\n")
    .replace(/@import[^;]*;?/gi, "")
    .replace(/url\s*\([^)]*\)/gi, "none");
}

// ── Reading the laid-out document ────────────────────────────────────────────

const LIST_STYLE_TYPE: Record<string, string> = {
  decimal: "1", "decimal-leading-zero": "1", "lower-alpha": "a", "lower-latin": "a",
  "upper-alpha": "A", "upper-latin": "A", "lower-roman": "i", "upper-roman": "I",
  disc: "disc", circle: "circle", square: "square", none: "none",
};

class Walker {
  private styles = new Map<Element, CSSStyleDeclaration>();
  private decos = new Map<Element, number>();

  constructor(private root: Element) {}

  private cs(el: Element): CSSStyleDeclaration {
    let s = this.styles.get(el);
    if (!s) {
      s = getComputedStyle(el);
      this.styles.set(el, s);
    }
    return s;
  }

  /** Underline and strike-through also come from ancestors */
  private deco(el: Element | null): number {
    if (!el || el === this.root) return 0;
    let bits = this.decos.get(el);
    if (bits === undefined) {
      const line = this.cs(el).textDecorationLine;
      bits = (line.includes("underline") ? U : 0) | (line.includes("line-through") ? S : 0);
      bits |= this.deco(el.parentElement);
      this.decos.set(el, bits);
    }
    return bits;
  }

  /** Super/subscript, from the element or an inline ancestor */
  private vertical(el: Element | null): number {
    for (let e = el; e && e !== this.root; e = e.parentElement) {
      const cs = this.cs(e);
      if (cs.verticalAlign === "super") return SUP;
      if (cs.verticalAlign === "sub") return SUB;
      if (!cs.display.startsWith("inline")) return 0;
    }
    return 0;
  }

  private fmt(el: Element): number {
    const cs = this.cs(el);
    return (
      (parseInt(cs.fontWeight, 10) >= 600 ? B : 0) |
      (cs.fontStyle !== "normal" ? I : 0) |
      this.deco(el) |
      this.vertical(el)
    );
  }

  private whiteSpace(el: Element): WhiteSpace {
    const ws = this.cs(el).whiteSpace;
    if (ws === "pre" || ws === "pre-wrap" || ws === "break-spaces") return "pre";
    return ws === "pre-line" ? "pre-line" : "normal";
  }

  walk(node: Node, out: Out) {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const parent = child.parentElement ?? this.root;
        const cs = this.cs(parent);
        let text = mapSymbolFont((child as Text).data, cs.fontFamily);
        if (cs.textTransform === "uppercase") text = text.toUpperCase();
        else if (cs.textTransform === "lowercase") text = text.toLowerCase();
        out.text(text, this.fmt(parent), this.whiteSpace(parent));
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        this.element(child as Element, out);
      }
    }
  }

  private element(el: Element, out: Out) {
    const latex = el.getAttribute("data-vc-math");
    if (latex !== null) {
      out.math(latex, el.hasAttribute("data-vc-display"), this.fmt(el));
      return;
    }
    const cs = this.cs(el);
    const display = cs.display;
    if (display === "none") return;
    const tag = el.localName;
    if (tag === "br") return out.br();
    if (tag === "ul" || tag === "ol") return this.list(el, out);
    if (tag === "table") return this.table(el as HTMLTableElement, out);
    if (display === "contents" || display.startsWith("inline") || display.startsWith("ruby")) {
      return this.walk(el, out);
    }
    // A paragraph with spacing above/below is followed by a blank line
    out.block(parseFloat(cs.marginTop) >= 3 ? 2 : 1);
    this.walk(el, out);
    out.block(parseFloat(cs.marginBottom) >= 3 ? 2 : 1);
  }

  private inlineHtml(el: Element, base = 0): string {
    const out = new Out("inline", base);
    this.walk(el, out);
    return out.finish();
  }

  private listAttrs(el: Element): string {
    const first = Array.from(el.children).find((c) => c.localName === "li");
    // Word lists carry the marker style they were rebuilt with; others use CSS
    const type =
      el.getAttribute("data-vc-type") ?? LIST_STYLE_TYPE[this.cs(first ?? el).listStyleType] ?? "";
    if (el.localName === "ul") return /^(?:circle|square|none)$/.test(type) ? ` type="${type}"` : "";
    let attrs = type !== "1" && /^\(?[1aAiI]\)?$/.test(type) ? ` type="${type}"` : "";
    const start = parseInt(el.getAttribute("start") ?? "", 10);
    if (Number.isFinite(start) && start !== 1) attrs += ` start="${start}"`;
    return attrs;
  }

  private listHtml(el: Element): string {
    const tag = el.localName;
    let s = `<${tag}${this.listAttrs(el)}>`;
    for (const child of Array.from(el.children)) {
      if (this.cs(child).display === "none") continue;
      if (child.localName === "ul" || child.localName === "ol") {
        // Google Docs nests a sub-list beside the item instead of inside it
        const nested = this.listHtml(child);
        s = s.endsWith("</li>") ? `${s.slice(0, -5)}${nested}</li>` : `${s}\n<li>${nested}</li>`;
      } else {
        s += `\n<li>${this.inlineHtml(child)}</li>`;
      }
    }
    return `${s}\n</${tag}>`;
  }

  private list(el: Element, out: Out) {
    if (out.mode !== "single") return out.raw(this.listHtml(el));
    for (const item of Array.from(el.children)) {
      out.block(1);
      this.walk(item, out);
    }
    out.block(1);
  }

  private table(el: HTMLTableElement, out: Out) {
    const rows = Array.from(el.rows).filter((r) => this.cs(r).display !== "none");
    if (el.caption) {
      out.block(1);
      this.walk(el.caption, out);
      out.block(1);
    }
    if (out.mode === "single") {
      for (const r of rows) for (const c of Array.from(r.cells)) {
        out.block(1);
        this.walk(c, out);
      }
      out.block(1);
      return;
    }
    let s = "<table>";
    for (const r of rows) {
      s += "\n<tr>";
      for (const c of Array.from(r.cells)) {
        if (this.cs(c).display === "none") continue;
        const tag = c.localName === "th" ? "th" : "td";
        const span =
          (c.colSpan > 1 ? ` colspan="${c.colSpan}"` : "") +
          (c.rowSpan > 1 ? ` rowspan="${c.rowSpan}"` : "");
        s += `<${tag}${span}>${this.inlineHtml(c, tag === "th" ? this.fmt(c) & B : 0)}</${tag}>`;
      }
      s += "</tr>";
    }
    out.raw(`${s}\n</table>`);
  }
}

/** Lay the nodes out in a hidden shadow root so computed styles are available */
function withLayout<T>(css: string, nodes: Node[], fn: (root: Element) => T): T {
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  // all:initial — the page's own styles must not leak into what we read
  host.style.cssText =
    "all:initial;display:block;position:fixed;left:-10000px;top:0;width:800px;opacity:0;pointer-events:none";
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = css;
  const root = document.createElement("div");
  for (const n of nodes) root.appendChild(document.importNode(n, true));
  shadow.append(style, root);
  document.body.appendChild(host);
  try {
    return fn(root);
  } finally {
    host.remove();
  }
}

// ── Lines ────────────────────────────────────────────────────────────────────

// A "fake" list line: bullets from PDFs and plain text arrive as "• item"
const BULLET_LINE = /^[ \t ]*(?:[•·◦▪‣∙*-]|o(?=\t))[ \t ]+(.+)$/;
const NUMBERED_LINE = /^[ \t ]*(\d+)([.)])[ \t ]+(.+)$/;

/** Turn runs of "• item" / "1. item" / "1) item" lines into real <ul>/<ol> */
export function groupBulletLines(text: string): string {
  const out: string[] = [];
  let open: string | null = null;
  const close = () => {
    if (open) out.push(open.startsWith("ol") ? "</ol>" : "</ul>");
    open = null;
  };

  for (const line of text.split("\n")) {
    const bullet = BULLET_LINE.exec(line);
    const numbered = bullet ? null : NUMBERED_LINE.exec(line);
    if (!bullet && !numbered) {
      close();
      out.push(line);
      continue;
    }
    const key = bullet ? "ul" : `ol${numbered![2]}`;
    if (open !== key) {
      close();
      if (bullet) out.push("<ul>");
      else {
        const start = parseInt(numbered![1], 10);
        out.push(
          `<ol${numbered![2] === ")" ? ' type="1)"' : ""}${start !== 1 ? ` start="${start}"` : ""}>`
        );
      }
      open = key;
    }
    out.push(`<li>${(bullet ? bullet[1] : numbered![3]).trim()}</li>`);
  }
  close();
  return out.join("\n");
}

const INLINE_TAGS = /<\/?(?:strong|em|u|s|sup|sub)>/g;

function tidyLines(s: string): string {
  return s
    .split("\n")
    .map((line) =>
      line.replace(INLINE_TAGS, "").replace(/[\s ]/g, "") === "" ? "" : line.replace(/[ \t]+$/, "")
    )
    .join("\n")
    .replace(/^\n+|\n+$/g, "")
    .replace(/\n{3,}/g, "\n\n");
}

// ── Entry points ─────────────────────────────────────────────────────────────

export function htmlToContent(html: string, options: PasteOptions = {}): PasteResult {
  const result: PasteResult = { content: "", droppedImages: 0, droppedEquations: 0 };
  // DOMParser documents are inert: no scripts run, no images load
  const doc = new DOMParser().parseFromString(html, "text/html");
  const css = pastedCss(doc);

  convertWordEquations(doc, result);
  unwrapGoogleDocs(doc);
  convertWebMath(doc);
  convertWordLists(doc);
  scrub(doc, result);

  const mode: Mode = options.singleLine ? "single" : "block";
  const raw = withLayout(css, Array.from(doc.body.childNodes), (root) => {
    const out = new Out(mode);
    new Walker(root).walk(root, out);
    return out.finish();
  });

  result.content = options.singleLine
    ? raw.replace(/[\s ]+/g, " ").trim()
    : groupBulletLines(tidyLines(raw));
  return result;
}

export function textToContent(text: string, options: PasteOptions = {}): string {
  const s = text.replace(/\r\n?/g, "\n");
  if (options.singleLine) return s.replace(/\s*\n\s*/g, " ").trim();
  return groupBulletLines(s).trimEnd();
}
