import { randomUUID } from "node:crypto";
import { BrowserWindow, session } from "electron";
import type { PublicResponse } from "./http.js";

export type RenderPosting = (page: PublicResponse,
  resource: (url: URL, types: readonly string[]) => Promise<PublicResponse>) => Promise<string>;

const scripts = ["application/javascript", "text/javascript", "application/ecmascript"];
const policy = "default-src 'none'; script-src 'self' 'unsafe-inline'; connect-src 'self'; worker-src 'none'; base-uri 'none'; form-action 'none'; sandbox allow-scripts allow-same-origin";

export const renderPosting: RenderPosting = async (page, resource) => {
  const isolated = session.fromPartition(`job-${randomUUID()}`, { cache: false });
  isolated.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
  isolated.setPermissionCheckHandler(() => false);
  isolated.on("will-download", event => event.preventDefault());
  isolated.webRequest.onBeforeRequest((details, respond) => {
    respond({ cancel: !details.url.startsWith(`${page.url.origin}/`) || details.method !== "GET"
      || !["mainFrame", "script", "xhr"].includes(details.resourceType) });
  });
  let first = true;
  let requests = 0;
  let active = true;
  let failure: string | undefined;
  // Never let Chromium resolve remote hosts itself. Serve the checked HTML once
  // and route same-origin scripts/data back through BestMe's pinned transport.
  isolated.protocol.handle("https", async request => {
    const url = new URL(request.url);
    if (!active || request.method !== "GET" || url.origin !== page.url.origin) return Response.error();
    if (first && url.href === page.url.href) {
      first = false;
      const headers = new Headers({ "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": policy });
      const original = page.headers.get("content-security-policy");
      if (original) headers.append("Content-Security-Policy", original);
      return new Response(page.text, { headers });
    }
    if (++requests > 12) return Response.error();
    try {
      const result = await resource(url, [...scripts, "application/json"]);
      const type = result.headers.get("content-type");
      if (!type) throw new Error("Missing resource type");
      return new Response(result.text, { headers: { "Content-Type": type, "X-Content-Type-Options": "nosniff" } });
    } catch (error) {
      failure = error instanceof Error ? error.message : "Page resource unavailable";
      return Response.error();
    }
  });
  const view = new BrowserWindow({ show: false, webPreferences: {
    session: isolated, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false,
    disableDialogs: true, backgroundThrottling: false, images: false,
  } });
  const contents = view.webContents;
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.on("will-navigate", event => event.preventDefault());
  let timer: NodeJS.Timeout | undefined;
  try {
    const load = async () => {
      await view.loadURL(page.url.href);
      const html: unknown = await contents.executeJavaScriptInIsolatedWorld(1, [{ code: `
        new Promise(resolve => {
          const start = performance.now()
          const check = () => {
            const structured = [...document.querySelectorAll("script[type='application/ld+json' i]")]
              .some(node => node.textContent.includes('JobPosting') && node.textContent.includes('"description"'))
            const body = document.querySelector("[data-job-description], .job-description, [itemprop='description'], [data-automation-id='jobPostingDescription']")
            const ready = structured || (body && body.textContent.trim().length >= 60)
            if (performance.now() - start > 5000 || ready) {
              const html = document.documentElement.outerHTML
              resolve(html.length <= 2500000 ? { html, ready: !!ready } : null)
            } else setTimeout(check, 200)
          }
          check()
        })` }]);
      if (!html || typeof html !== "object" || !("html" in html) || typeof html.html !== "string") {
        throw new Error("Rendered job page exceeds size limit.");
      }
      if (failure && "ready" in html && !html.ready) {
        throw new Error(`Could not load dynamic job data: ${failure}`);
      }
      return html.html;
    };
    return await Promise.race([load(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Dynamic job page timed out.")), 12_000);
    })]);
  } finally {
    active = false;
    clearTimeout(timer);
    if (!view.isDestroyed()) view.destroy();
    isolated.protocol.unhandle("https");
    await isolated.clearStorageData();
  }
};
