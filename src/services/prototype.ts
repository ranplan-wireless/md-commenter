// Ranplan change (2026, 0.2.2): runs an HTML mock-up from the pull request so reviewers can click
// through it. The page and the files it uses (stylesheets, scripts, images) are read from the PR and
// put into one self-contained document. The viewer shows it in a sandboxed frame with no same-origin
// access, so the page can run its own scripts but cannot read Azure DevOps or the reviewer's sign-in.
// The policy injected here blocks fetches, outside scripts, styles and pictures; the tab page's own
// frame-src 'none' (webpack.config.js) stops the frame navigating to an outside address. Neither stops
// a DNS lookup (e.g. <link rel="dns-prefetch">), so this is not a promise of no network at all.
import { resolveRepoPath } from "../markdown/sourceMap";

export interface PrototypeLoader {
  text(path: string): Promise<string>;
  bytes(path: string): Promise<ArrayBuffer>;
}

/** Blocks requests the page makes (fetch, scripts, styles, pictures, forms); allows its own inline styles, scripts, and data: images and fonts. */
export const PROTOTYPE_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; " +
  "font-src data:; media-src data: blob:; form-action 'none'";

/** Upper bounds, so a large or looping page can't stall the tab. */
export const MAX_ASSETS = 60;
export const MAX_BYTES = 8 * 1024 * 1024;

const MIME: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", svg: "image/svg+xml",
  webp: "image/webp", bmp: "image/bmp", ico: "image/x-icon", woff: "font/woff", woff2: "font/woff2",
  ttf: "font/ttf", otf: "font/otf", mp4: "video/mp4", webm: "video/webm"
};

/** True for a link the viewer should run: a repo-relative .html or .htm file. */
export function isPrototypeLink(href: string): boolean {
  const path = href.split(/[?#]/)[0];
  return !/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(href) && /\.html?$/i.test(path);
}

const isRelative = (ref: string | null): ref is string =>
  !!ref && !/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref.trim());

const stripQuery = (ref: string) => ref.split(/[?#]/)[0];

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Script injected into the page: a click on a link to another .html page asks the viewer to open it. */
const PAGE_LINK_SCRIPT =
  "document.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[data-mdr-page]');" +
  "if(a){e.preventDefault();parent.postMessage({mdrPage:a.getAttribute('data-mdr-page')},'*');}},true);";

export interface PrototypeDoc {
  html: string;
  /** Files that could not be read, or were skipped for the limits. */
  missing: string[];
}

/**
 * Reads the page at `path` and returns one self-contained HTML document: relative stylesheets become
 * <style>, relative scripts become inline <script>, relative images and CSS url()s become data: URIs,
 * and links to other .html pages are routed back to the viewer. `parser` is the browser's DOMParser.
 */
export async function buildPrototypeDoc(path: string, loader: PrototypeLoader, parser: DOMParser): Promise<PrototypeDoc> {
  const missing: string[] = [];
  let assets = 0;
  let bytesUsed = 0;
  const budget = (n: number) => {
    assets += 1;
    bytesUsed += n;
    return assets <= MAX_ASSETS && bytesUsed <= MAX_BYTES;
  };

  const dataUri = async (fromPath: string, ref: string): Promise<string | null> => {
    const target = resolveRepoPath(fromPath, stripQuery(ref));
    try {
      const buf = await loader.bytes(target);
      if (!budget(buf.byteLength)) {
        missing.push(target);
        return null;
      }
      const ext = target.split(".").pop()?.toLowerCase() ?? "";
      return `data:${MIME[ext] ?? "application/octet-stream"};base64,${toBase64(buf)}`;
    } catch {
      missing.push(target);
      return null;
    }
  };

  const inlineCssUrls = async (cssPath: string, css: string): Promise<string> => {
    const URL_RE = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
    const refs = [...css.matchAll(URL_RE)].map((m) => m[2]).filter(isRelative);
    const uris = new Map<string, string>();
    for (const ref of new Set(refs)) {
      const uri = await dataUri(cssPath, ref);
      if (uri) uris.set(ref, uri);
    }
    return css.replace(URL_RE, (whole, _q, ref: string) => (uris.has(ref) ? `url("${uris.get(ref)}")` : whole));
  };

  const doc = parser.parseFromString(await loader.text(path), "text/html");
  doc.querySelectorAll("base, meta[http-equiv]").forEach((el) => el.remove());

  for (const link of Array.from(doc.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]'))) {
    const href = link.getAttribute("href");
    if (!isRelative(href)) continue;
    const cssPath = resolveRepoPath(path, stripQuery(href));
    try {
      const css = await loader.text(cssPath);
      if (!budget(css.length)) throw new Error("limit");
      const style = doc.createElement("style");
      style.textContent = await inlineCssUrls(cssPath, css);
      link.replaceWith(style);
    } catch {
      missing.push(cssPath);
      link.remove();
    }
  }

  for (const style of Array.from(doc.querySelectorAll("style"))) {
    if (style.textContent && /url\(/.test(style.textContent)) style.textContent = await inlineCssUrls(path, style.textContent);
  }

  for (const script of Array.from(doc.querySelectorAll<HTMLScriptElement>("script[src]"))) {
    const src = script.getAttribute("src");
    if (!isRelative(src)) continue;
    const jsPath = resolveRepoPath(path, stripQuery(src));
    try {
      const js = await loader.text(jsPath);
      if (!budget(js.length)) throw new Error("limit");
      script.removeAttribute("src");
      script.textContent = js;
    } catch {
      missing.push(jsPath);
      script.remove();
    }
  }

  for (const img of Array.from(doc.querySelectorAll<HTMLImageElement>("img[src], source[src], video[src]"))) {
    const src = img.getAttribute("src");
    if (!isRelative(src)) continue;
    const uri = await dataUri(path, src);
    if (uri) img.setAttribute("src", uri);
    else img.removeAttribute("src");
  }

  for (const a of Array.from(doc.querySelectorAll<HTMLAnchorElement>("a[href]"))) {
    const href = a.getAttribute("href")!;
    if (isRelative(href) && isPrototypeLink(href)) {
      a.setAttribute("data-mdr-page", resolveRepoPath(path, stripQuery(href)));
      a.setAttribute("href", "#");
    }
  }

  const head = doc.head ?? doc.documentElement.insertBefore(doc.createElement("head"), doc.body);
  const csp = doc.createElement("meta");
  csp.setAttribute("http-equiv", "Content-Security-Policy");
  csp.setAttribute("content", PROTOTYPE_CSP);
  head.insertBefore(csp, head.firstChild);
  const nav = doc.createElement("script");
  nav.textContent = PAGE_LINK_SCRIPT;
  head.appendChild(nav);

  return { html: "<!DOCTYPE html>\n" + doc.documentElement.outerHTML, missing: [...new Set(missing)] };
}
