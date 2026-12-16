// The "Pull from Deacon" bookmark: loads Spectre's pull script into the
// Deacon page with this course's endpoint and token.
export function deaconBookmarklet(base: string, token: string): string {
  const cfg = JSON.stringify({ endpoint: `${base}/api/integrations/deacon`, token });
  const js =
    `(function(){window.__SPECTRE_DEACON=${cfg};` +
    `var s=document.createElement("script");` +
    `s.src=${JSON.stringify(`${base}/deacon-pull.js`)}+"?v="+Date.now();` +
    `document.body.appendChild(s);})()`;
  return `javascript:${encodeURIComponent(js)}`;
}
