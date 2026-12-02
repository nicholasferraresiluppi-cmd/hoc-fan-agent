/**
 * Ponte con l'app iPhone «House of Creators» delle creator (02/12/2026, solo browser).
 * L'app apre /riprese dentro una vista web e aggiunge «HOCCreatorApp/n» al nome del browser;
 * all'avvio mette in pagina window.hocApp = { version, push: "on"|"off"|"denied"|"unknown", device }
 * e ascolta i messaggi su webkit.messageHandlers.hocApp. Quando cambia qualcosa (permesso dato,
 * telefono registrato) manda l'evento «hocapp» con lo stato nuovo.
 */
export const inCreatorApp = (ua = typeof navigator === "undefined" ? "" : navigator.userAgent) => /HOCCreatorApp\/\d+/.test(ua);

export function appState() {
  if (typeof window === "undefined") return null;
  const s = window.hocApp;
  return s && typeof s === "object" ? { push: s.push || "unknown", device: s.device || null } : { push: "unknown", device: null };
}

/** type: "push" (chiedi il permesso e registra il telefono) | "settings" (apri le impostazioni dell'app) */
export function askApp(type) {
  try { window.webkit?.messageHandlers?.hocApp?.postMessage({ type }); return true; } catch { return false; }
}

export function onAppChange(fn) {
  const h = (e) => fn(e.detail || appState());
  window.addEventListener("hocapp", h);
  return () => window.removeEventListener("hocapp", h);
}
