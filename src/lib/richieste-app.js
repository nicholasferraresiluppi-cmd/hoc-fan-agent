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

/**
 * type: "push" (chiedi il permesso e registra il telefono) | "settings" (apri le impostazioni dell'app)
 *     | "gobbo" (03/12/2026: fotocamera dell'app con la frase sullo schermo; extra = { shotId, title, line, what })
 */
export function askApp(type, extra = {}) {
  try { window.webkit?.messageHandlers?.hocApp?.postMessage({ ...extra, type }); return true; } catch { return false; }
}

/** L'app sa fare il gobbo? (versione 2 in poi: lo dichiara in window.hocApp) */
export const appHasGobbo = () => typeof window !== "undefined" && window.hocApp?.gobbo === true && Boolean(window.webkit?.messageHandlers?.hocApp);

/**
 * Il video girato col gobbo arriva dall'app come hocvideo://take/<id>: lo si legge e diventa un File
 * come quelli scelti dal rullino. fn(shotId, file).
 */
export function onAppTake(fn) {
  const h = async (e) => {
    const d = e.detail || {};
    try {
      const r = await fetch(d.url);
      const blob = await r.blob();
      fn(d.shotId, new File([blob], d.name || "ripresa.mov", { type: d.type || blob.type || "video/quicktime" }), null);
    } catch (err) { fn(d.shotId, null, err); }
  };
  window.addEventListener("hocapp-take", h);
  return () => window.removeEventListener("hocapp-take", h);
}

export function onAppChange(fn) {
  const h = (e) => fn(e.detail || appState());
  window.addEventListener("hocapp", h);
  return () => window.removeEventListener("hocapp", h);
}
