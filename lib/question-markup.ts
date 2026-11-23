/**
 * What counts as an HTML tag in stored question content. Shared by the paste
 * cleaner (lib/paste/content.ts), which escapes literal text that would look
 * like one, and <MathRenderer>, which renders it.
 *
 * Maths is full of "<" and ">": "If x<y and y>z", "a<b and c>d". Only a known
 * tag name with name="value" attributes is markup; anything else is text.
 */

const ATTRS = `(?:\\s+[a-zA-Z_:][-a-zA-Z0-9_:.]*\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'=<>\`]+))*`;
const NAME = "[a-zA-Z][a-zA-Z0-9]*(?::[a-zA-Z][-a-zA-Z0-9]*)?";

/** Groups: 1 "/" for a closing tag, 2 the name, 3 the attributes */
export const TAG_SOURCE = `<(\\/?)(${NAME})(${ATTRS})\\s*\\/?>`;

const HTML_TAGS = new Set(
  (
    "a abbr address article aside audio b bdi bdo big blockquote body br button caption center " +
    "cite code col colgroup data dd del details dfn div dl dt em fieldset figcaption figure font " +
    "footer form h1 h2 h3 h4 h5 h6 head header hr html i iframe img input ins kbd label legend li " +
    "link main mark meta nav noscript object ol optgroup option p param picture pre q s samp " +
    "script section select small source span strike strong style sub summary sup table tbody td " +
    "template textarea tfoot th thead time title tr tt u ul var video wbr xml"
  ).split(" ")
);

/** Word's namespaced tags (o:p, w:sdt) are markup too */
export function isMarkupTagName(name: string): boolean {
  return name.includes(":") || HTML_TAGS.has(name.toLowerCase());
}
