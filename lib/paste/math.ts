/**
 * Equations in pasted HTML, turned into the LaTeX that <MathRenderer> draws
 * with KaTeX:
 *   - Word (OMML): Word puts the equation XML in a conditional comment,
 *     <!--[if gte msEquation 12]><m:oMath>…<![endif]-->, next to a picture of it
 *   - the web (MathML): Wikipedia, KaTeX and MathJax pages carry either the
 *     TeX source (an annotation or alttext) or MathML we can translate
 */

const GREEK: Record<string, string> = {
  α: "\\alpha", β: "\\beta", γ: "\\gamma", δ: "\\delta", ε: "\\varepsilon", ϵ: "\\epsilon",
  ζ: "\\zeta", η: "\\eta", θ: "\\theta", ϑ: "\\vartheta", ι: "\\iota", κ: "\\kappa",
  λ: "\\lambda", μ: "\\mu", µ: "\\mu", ν: "\\nu", ξ: "\\xi", ο: "o", π: "\\pi", ϖ: "\\varpi",
  ρ: "\\rho", σ: "\\sigma", ς: "\\varsigma", τ: "\\tau", υ: "\\upsilon", φ: "\\varphi",
  ϕ: "\\phi", χ: "\\chi", ψ: "\\psi", ω: "\\omega",
  Γ: "\\Gamma", Δ: "\\Delta", "∆": "\\Delta", Θ: "\\Theta", Λ: "\\Lambda", Ξ: "\\Xi",
  Π: "\\Pi", Σ: "\\Sigma", Υ: "\\Upsilon", Φ: "\\Phi", Ψ: "\\Psi", Ω: "\\Omega", "\u2126": "\\Omega",
  Α: "A", Β: "B", Ε: "E", Ζ: "Z", Η: "H", Ι: "I", Κ: "K", Μ: "M", Ν: "N", Ο: "O", Ρ: "P",
  Τ: "T", Χ: "X",
};

const SYMBOLS: Record<string, string> = {
  "×": "\\times", "÷": "\\div", "±": "\\pm", "∓": "\\mp", "⋅": "\\cdot", "·": "\\cdot",
  "∙": "\\cdot", "∗": "\\ast", "−": "-", "–": "-",
  "≤": "\\le", "⩽": "\\le", "≥": "\\ge", "⩾": "\\ge", "≠": "\\ne", "≈": "\\approx",
  "≡": "\\equiv", "≅": "\\cong", "∼": "\\sim", "≃": "\\simeq", "∝": "\\propto",
  "≪": "\\ll", "≫": "\\gg", "<": "\\lt", ">": "\\gt",
  "∞": "\\infty", "∂": "\\partial", "∇": "\\nabla", "∅": "\\emptyset", "∀": "\\forall",
  "∃": "\\exists", "¬": "\\neg", "∧": "\\land", "∨": "\\lor",
  "∈": "\\in", "∉": "\\notin", "∋": "\\ni", "⊂": "\\subset", "⊃": "\\supset",
  "⊆": "\\subseteq", "⊇": "\\supseteq", "∪": "\\cup", "∩": "\\cap",
  "→": "\\to", "←": "\\leftarrow", "↔": "\\leftrightarrow", "⇒": "\\Rightarrow",
  "⇐": "\\Leftarrow", "⇔": "\\Leftrightarrow", "↦": "\\mapsto",
  "∠": "\\angle", "∡": "\\measuredangle", "⊥": "\\perp", "∥": "\\parallel",
  "△": "\\triangle", "°": "^{\\circ}", "∘": "\\circ", "′": "'", "″": "''", "‴": "'''",
  "…": "\\ldots", "⋯": "\\cdots", "⋮": "\\vdots", "⋱": "\\ddots", "∴": "\\therefore",
  "∵": "\\because", "∣": "\\mid", "‖": "\\|", "√": "\\surd",
  "∑": "\\sum", "∏": "\\prod", "∫": "\\int", "∬": "\\iint", "∭": "\\iiint", "∮": "\\oint",
  "ℝ": "\\mathbb{R}", "ℤ": "\\mathbb{Z}", "ℕ": "\\mathbb{N}", "ℚ": "\\mathbb{Q}",
  "ℂ": "\\mathbb{C}", "ℏ": "\\hbar", "ℓ": "\\ell",
  "⟨": "\\langle", "〈": "\\langle", "⟩": "\\rangle", "〉": "\\rangle",
  "⌊": "\\lfloor", "⌋": "\\rfloor", "⌈": "\\lceil", "⌉": "\\rceil",
  "%": "\\%", "#": "\\#", "&": "\\&", _: "\\_", "{": "\\{", "}": "\\}", $: "\\$",
  "\\": "\\backslash", "~": "\\sim", "^": "\\hat{}",
  // Invisible operators Word and MathML put between terms
  "⁡": "", "⁢": "", "⁣": ",", "⁤": "+", "​": "",
};

const FUNCS = new Set([
  "sin", "cos", "tan", "cot", "sec", "csc", "arcsin", "arccos", "arctan", "sinh", "cosh",
  "tanh", "coth", "log", "ln", "lg", "exp", "lim", "liminf", "limsup", "max", "min", "sup",
  "inf", "det", "gcd", "deg", "dim", "ker", "arg", "Pr",
]);

const NARY: Record<string, string> = {
  "∑": "\\sum", "∏": "\\prod", "∐": "\\coprod", "∫": "\\int", "∬": "\\iint", "∭": "\\iiint",
  "∮": "\\oint", "⋃": "\\bigcup", "⋂": "\\bigcap", "⋁": "\\bigvee", "⋀": "\\bigwedge",
  "⨁": "\\bigoplus", "⨂": "\\bigotimes",
};

const ACCENTS: Record<string, string> = {
  "̂": "\\hat", "^": "\\hat", "̃": "\\tilde", "~": "\\tilde", "̇": "\\dot",
  "˙": "\\dot", "̈": "\\ddot", "¨": "\\ddot", "⃛": "\\dddot", "̄": "\\bar",
  "̅": "\\bar", "¯": "\\bar", "‾": "\\overline", "⃗": "\\vec", "→": "\\vec",
  "́": "\\acute", "̀": "\\grave", "̆": "\\breve", "˘": "\\breve",
  "̌": "\\check", "ˇ": "\\check", "⃖": "\\overleftarrow",
  "⃡": "\\overleftrightarrow",
};

const DELIMS: Record<string, string> = {
  "(": "(", ")": ")", "[": "[", "]": "]", "{": "\\{", "}": "\\}", "|": "|", "‖": "\\|",
  "⌊": "\\lfloor", "⌋": "\\rfloor", "⌈": "\\lceil", "⌉": "\\rceil", "⟨": "\\langle",
  "〈": "\\langle", "⟩": "\\rangle", "〉": "\\rangle", "⟦": "[", "⟧": "]",
};

/** Characters of maths text as LaTeX ("π" → "\pi ", "≤" → "\le ") */
export function textToLatex(text: string): string {
  let out = "";
  for (const ch of text) {
    const mapped = SYMBOLS[ch] ?? GREEK[ch];
    if (mapped !== undefined) {
      out += /^\\[a-zA-Z]+$/.test(mapped) ? `${mapped} ` : mapped;
      continue;
    }
    const cp = ch.codePointAt(0) ?? 0;
    // Word's maths italic letters (𝑥, 𝜋) are styled copies of plain ones
    if (cp === 0x210e) out += "h";
    else if (cp >= 0x1d400 && cp <= 0x1d7ff) out += textToLatex(ch.normalize("NFKC"));
    else if (/[  -   ]/.test(ch)) out += " ";
    else out += ch;
  }
  return out;
}

function escapeTextMode(text: string): string {
  return text
    .replace(/\\/g, "\\textbackslash ")
    .replace(/([{}$&#%_])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde ")
    .replace(/\^/g, "\\textasciicircum ");
}

/** A single symbol stays bare as a sub/superscript base; anything longer is braced */
function base(s: string): string {
  const t = s.trim();
  return /^(?:[a-zA-Z0-9]|\\[a-zA-Z]+)$/.test(t) ? t : `{${t}}`;
}

function delim(ch: string): string {
  return DELIMS[ch] ?? ".";
}

const isBigOp = (s: string) =>
  /^\\(?:sum|prod|coprod|int|iint|iiint|oint|bigcup|bigcap|lim|max|min|sup|inf)\b/.test(s.trim());

function tidy(latex: string): string {
  return latex.replace(/\s+/g, " ").trim();
}

// ── Word (OMML) ──────────────────────────────────────────────────────────────

/** "m:ssup" → "ssup"; null for the HTML formatting Word wraps runs in */
function mname(el: Element): string | null {
  return el.localName.startsWith("m:") ? el.localName.slice(2) : null;
}

/** OMML children, looking through Word's <i>/<span> wrappers */
function mkids(el: Element): Element[] {
  const out: Element[] = [];
  for (const c of Array.from(el.children)) {
    if (mname(c) !== null) out.push(c);
    else out.push(...mkids(c));
  }
  return out;
}

function part(el: Element, name: string): Element | undefined {
  return mkids(el).find((k) => mname(k) === name);
}

/** A property such as <m:dPr><m:begChr m:val="["/></m:dPr> */
function prop(el: Element, pr: string, name: string): string | undefined {
  const props = part(el, pr);
  if (!props) return undefined;
  const found = Array.from(props.querySelectorAll("*")).find((k) => mname(k) === name);
  if (!found) return undefined;
  return found.getAttribute("m:val") ?? "on";
}

const on = (v: string | undefined) =>
  v !== undefined && !["0", "off", "false"].includes(v.toLowerCase());

function inside(el: Element, name: string): boolean {
  for (let p = el.parentElement; p; p = p.parentElement) if (mname(p) === name) return true;
  return false;
}

function run(el: Element): string {
  const text = Array.from(el.childNodes)
    .filter((n) => !(n.nodeType === Node.ELEMENT_NODE && mname(n as Element) === "rpr"))
    .map((n) => n.textContent ?? "")
    .join("");
  if (!text) return "";
  if (prop(el, "rpr", "nor") !== undefined) return `\\text{${escapeTextMode(text)}}`;
  const sty = prop(el, "rpr", "sty");
  const plain = text.trim();
  if (plain.length > 1 && FUNCS.has(plain) && (sty === "p" || inside(el, "fname"))) {
    return `\\${plain} `;
  }
  const tex = textToLatex(text);
  if (sty === "p" && /[a-zA-Z]/.test(text)) return `\\mathrm{${tex}}`;
  if (sty === "b") return `\\mathbf{${tex}}`;
  if (sty === "bi") return `\\boldsymbol{${tex}}`;
  return tex;
}

function omml(el: Element): string {
  const n = mname(el);
  const all = () => mkids(el).map(omml).join("");
  if (n === null) return all();
  const arg = (name: string) => {
    const p = part(el, name);
    return p ? omml(p) : "";
  };

  switch (n) {
    case "r":
      return run(el);
    case "t":
      return textToLatex(el.textContent ?? "");
    case "f": {
      const type = prop(el, "fpr", "type");
      if (type === "lin" || type === "skw") return `${base(arg("num"))}/${base(arg("den"))}`;
      if (type === "noBar") return `\\genfrac{}{}{0pt}{}{${arg("num")}}{${arg("den")}}`;
      return `\\frac{${arg("num")}}{${arg("den")}}`;
    }
    case "ssup":
      return `${base(arg("e"))}^{${arg("sup")}}`;
    case "ssub":
      return `${base(arg("e"))}_{${arg("sub")}}`;
    case "ssubsup":
      return `${base(arg("e"))}_{${arg("sub")}}^{${arg("sup")}}`;
    case "spre":
      return `{}_{${arg("sub")}}^{${arg("sup")}}${arg("e")}`;
    case "rad": {
      const deg = arg("deg").trim();
      return deg && !on(prop(el, "radpr", "deghide"))
        ? `\\sqrt[${deg}]{${arg("e")}}`
        : `\\sqrt{${arg("e")}}`;
    }
    case "d": {
      const beg = prop(el, "dpr", "begchr") ?? "(";
      const end = prop(el, "dpr", "endchr") ?? ")";
      const sep = prop(el, "dpr", "sepchr") ?? "|";
      const parts = mkids(el).filter((k) => mname(k) === "e").map(omml);
      const sepTex = sep === "|" ? " \\middle| " : ` ${textToLatex(sep)} `;
      return `\\left${delim(beg)} ${parts.join(sepTex)} \\right${delim(end)}`;
    }
    case "nary": {
      const chr = prop(el, "narypr", "chr") ?? "∫";
      const sub = on(prop(el, "narypr", "subhide")) ? "" : arg("sub");
      const sup = on(prop(el, "narypr", "suphide")) ? "" : arg("sup");
      const op = NARY[chr] ?? textToLatex(chr);
      return `${op}${sub ? `_{${sub}}` : ""}${sup ? `^{${sup}}` : ""} ${arg("e")}`;
    }
    case "func": {
      const name = (part(el, "fname")?.textContent ?? "").trim();
      const fn = FUNCS.has(name) ? `\\${name}` : arg("fname");
      return `${fn} ${base(arg("e"))}`;
    }
    case "acc":
      return `${ACCENTS[prop(el, "accpr", "chr") ?? "̂"] ?? "\\hat"}{${arg("e")}}`;
    case "bar":
      return (prop(el, "barpr", "pos") ?? "bot") === "top"
        ? `\\overline{${arg("e")}}`
        : `\\underline{${arg("e")}}`;
    case "groupchr": {
      const chr = prop(el, "groupchrpr", "chr") ?? "⏟";
      const top = chr === "⏞" || prop(el, "groupchrpr", "pos") === "top";
      return `${top ? "\\overbrace" : "\\underbrace"}{${arg("e")}}`;
    }
    case "limlow": {
      const e = arg("e").trim();
      return isBigOp(e) ? `${e}_{${arg("lim")}}` : `\\underset{${arg("lim")}}{${e}}`;
    }
    case "limupp":
      return `\\overset{${arg("lim")}}{${arg("e")}}`;
    case "m": {
      const rows = mkids(el)
        .filter((k) => mname(k) === "mr")
        .map((r) => mkids(r).filter((k) => mname(k) === "e").map(omml).join(" & "));
      return `\\begin{matrix} ${rows.join(" \\\\ ")} \\end{matrix}`;
    }
    case "eqarr": {
      // "&" in an equation array is Word's alignment mark, not a character
      const rows = mkids(el)
        .filter((k) => mname(k) === "e")
        .map((k) => omml(k).replace(/\\&/g, "&"));
      return rows.some((r) => r.includes("&"))
        ? `\\begin{aligned} ${rows.join(" \\\\ ")} \\end{aligned}`
        : `\\begin{array}{l} ${rows.join(" \\\\ ")} \\end{array}`;
    }
    case "borderbox":
      return `\\boxed{${arg("e")}}`;
    default:
      // Property blocks (fPr, rPr, ctrlPr…) hold settings read above, not content
      return n.endsWith("pr") ? "" : all();
  }
}

const OMML_COMMENT = /^\s*\[if gte msEquation \d+\]>([\s\S]*)<!\[endif\]\s*$/i;

/** LaTeX for a Word equation comment, or null if the comment is not one */
export function ommlCommentToLatex(data: string): { latex: string; display: boolean } | null {
  const m = OMML_COMMENT.exec(data);
  if (!m || !/<m:oMath/i.test(m[1])) return null;
  // The HTML parser doesn't know OMML's self-closing property tags
  const xml = m[1].replace(/<(m:[a-zA-Z]+)((?:\s[^<>]*?)?)\s*\/>/g, "<$1$2></$1>");
  const body = new DOMParser().parseFromString(`<!doctype html><body>${xml}`, "text/html").body;

  const find = (name: string) =>
    Array.from(body.querySelectorAll("*")).filter(
      (el) => mname(el) === name && !(el.parentElement && inside(el, name))
    );
  const paras = find("omathpara");
  if (paras.length) {
    const latex = paras
      .flatMap((p) => mkids(p).filter((k) => mname(k) === "omath").map(omml))
      .join(" \\\\ ");
    return tidy(latex) ? { latex: tidy(latex), display: true } : null;
  }
  const latex = tidy(find("omath").map(omml).join(" "));
  return latex ? { latex, display: false } : null;
}

// ── Web (MathML) ─────────────────────────────────────────────────────────────

function mml(el: Element): string {
  const k = Array.from(el.children);
  const c = (i: number) => (k[i] ? mml(k[i]) : "");
  const all = () => k.map(mml).join("");
  const text = el.textContent ?? "";

  switch (el.localName) {
    case "mi": {
      const t = text.trim();
      if (FUNCS.has(t)) return `\\${t} `;
      if (t.length > 1 || el.getAttribute("mathvariant") === "normal") {
        return /^[a-zA-Z]+$/.test(t) ? `\\mathrm{${t}}` : textToLatex(t);
      }
      return textToLatex(t);
    }
    case "mn":
      return textToLatex(text.trim());
    case "mo":
      return textToLatex(text.trim());
    case "mtext":
      return text.trim() ? `\\text{${escapeTextMode(text)}}` : "\\ ";
    case "mspace":
      return "\\ ";
    case "msup":
      return `${base(c(0))}^{${c(1)}}`;
    case "msub":
      return `${base(c(0))}_{${c(1)}}`;
    case "msubsup":
      return `${base(c(0))}_{${c(1)}}^{${c(2)}}`;
    case "mfrac":
      return el.getAttribute("linethickness") === "0"
        ? `\\genfrac{}{}{0pt}{}{${c(0)}}{${c(1)}}`
        : `\\frac{${c(0)}}{${c(1)}}`;
    case "msqrt":
      return `\\sqrt{${all()}}`;
    case "mroot":
      return `\\sqrt[${c(1)}]{${c(0)}}`;
    case "mover": {
      const acc = k[1]?.localName === "mo" ? ACCENTS[(k[1].textContent ?? "").trim()] : undefined;
      if (acc) return `${acc}{${c(0)}}`;
      return isBigOp(c(0)) ? `${c(0)}^{${c(1)}}` : `\\overset{${c(1)}}{${c(0)}}`;
    }
    case "munder":
      return isBigOp(c(0)) ? `${c(0)}_{${c(1)}}` : `\\underset{${c(1)}}{${c(0)}}`;
    case "munderover":
      return isBigOp(c(0))
        ? `${c(0)}_{${c(1)}}^{${c(2)}}`
        : `\\underset{${c(1)}}{\\overset{${c(2)}}{${c(0)}}}`;
    case "mfenced": {
      const sep = (el.getAttribute("separators") ?? ",").trim().charAt(0) || ",";
      return `\\left${delim(el.getAttribute("open") ?? "(")} ${k.map(mml).join(sep)} \\right${delim(el.getAttribute("close") ?? ")")}`;
    }
    case "mtable":
      return `\\begin{matrix} ${k.map(mml).join(" \\\\ ")} \\end{matrix}`;
    case "mtr":
    case "mlabeledtr":
      return k.map(mml).join(" & ");
    case "menclose":
      return /box/.test(el.getAttribute("notation") ?? "") ? `\\boxed{${all()}}` : all();
    case "semantics":
      return c(0);
    case "annotation":
    case "annotation-xml":
    case "mprescripts":
    case "none":
      return "";
    default:
      return all();
  }
}

/** LaTeX for a <math> element: its TeX source when the page kept it */
export function mathmlToLatex(math: Element): string {
  const tex = Array.from(math.getElementsByTagName("annotation")).find((a) =>
    /tex/i.test(a.getAttribute("encoding") ?? "")
  );
  if (tex?.textContent?.trim()) return tex.textContent.trim();
  const alt = math.getAttribute("alttext")?.trim();
  if (alt) return alt;
  return tidy(mml(math));
}
