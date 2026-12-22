/* Running a code file (C-EDU-085). The code runs only in the reader's own browser, inside an iframe with
   sandbox="allow-scripts" (no same-origin, so no cookies, storage or EDUCOM session) and a Content Security Policy
   that blocks all network requests, so a shared file can't reach EDUCOM or send anything anywhere.
   Console output comes back to the page with postMessage, tagged with a one-off token. */

export const RUN_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'";

/** Text placed inside an inline <script> or <style> must not be able to close the tag early. */
export const guardClose = (s: string, tag: "script" | "style") => s.replace(new RegExp(`</(${tag})`, "gi"), "<\\/$1");

const bridge = (token: string) => `(function(){var T=${JSON.stringify(token)};function f(v){try{if(typeof v==="string")return v;if(v instanceof Error)return v.name+": "+v.message;return JSON.stringify(v,null,1)}catch(e){return String(v)}}
function send(level,args){parent.postMessage({educomRun:T,level:level,text:Array.prototype.map.call(args,f).join(" ").slice(0,2000)},"*")}
["log","info","warn","error"].forEach(function(l){var o=console[l];console[l]=function(){send(l,arguments);o&&o.apply(console,arguments)}});
window.addEventListener("error",function(e){send("error",[e.message+(e.lineno?" (line "+e.lineno+")":"")])});
window.addEventListener("unhandledrejection",function(e){send("error",["Unhandled promise: "+f(e.reason)])});
window.addEventListener("load",function(){send("done",[])})})();`;

/** The whole page that goes into the sandbox. */
export function sandboxDoc(code: { lang: "web" | "js"; html: string; css: string; js: string }, token: string): string {
  const csp = `<meta http-equiv="Content-Security-Policy" content="${RUN_CSP}">`;
  const head = `<!doctype html><html><head><meta charset="utf-8">${csp}<script>${bridge(token)}</script>`;
  const js = `<script>${guardClose(code.js, "script")}\n</script>`;
  if (code.lang === "js") return `${head}</head><body>${js}</body></html>`;
  return `${head}<style>${guardClose(code.css, "style")}</style></head><body>${code.html}${js}</body></html>`;
}

/** A fresh token for one run. */
export const runToken = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
