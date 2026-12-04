import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';

// /api/ingest/* è headless (auth a segreto condiviso nell'endpoint stesso), non via sessione Clerk.
// I path CRON sono pubblici per lo stesso motivo (fix 20 lug 2026: le chiamate
// schedulate di Vercel non hanno sessione → prendevano 401 dal middleware e i
// cron non sono MAI scattati in produzione). Ogni route cron si difende da sola
// con CRON_SECRET via lib/cron-auth — mai aggiungere qui un path senza quello.
// Assessment candidati (pre-hire): il candidato NON è un utente Clerk. La
// pagina /assessment/[token] e le API /api/candidate/* sono pubbliche e si
// difendono DA SOLE col token monouso (lib/candidate-assessments: validità,
// scadenza, stato, sequenza) — mai aggiungere qui un path senza quella difesa
// nella route stessa. I dati candidato vivono nel namespace KV candidate:*,
// isolato da operatori/leghe/denaro.
// Centro HR (29/09/2026): il modulo "i miei dati" (/hr/modulo/[token] +
// /api/hr/modulo/*) si difende col token monouso a scadenza (lib/hr-people);
// il webhook ClickUp (/api/hr/clickup-webhook) con la firma HMAC X-Signature
// + webhook_id registrato. Solo QUESTI due path: il resto di /api/hr resta
// dietro Clerk.
const isPublicRoute = createRouteMatcher([
  '/sign-in(.*)', '/sign-up(.*)', '/privacy', '/api/health', '/api/ingest/(.*)',
  '/api/cron/(.*)',
  '/api/admin/ops-alerts/run', '/api/admin/ops-alerts/digest',
  '/api/leaderboard/snapshot', '/api/leagues/snapshot',
  '/assessment/(.*)', '/api/candidate/(.*)',
  '/hr/modulo/(.*)', '/api/hr/modulo/(.*)', '/api/hr/clickup-webhook',
  // elenco ufficiale ISTAT dei comuni (dato pubblico) usato dal modulo HR, che si apre senza account
  '/data/comuni-istat.json',
  // link corto del modulo HR (03/10/2026): solo redirect al link condiviso attivo, nessun dato
  '/tessera', '/hr/privacy',
  // tessera condivisa (05/10/2026): solo nome, competenze e lingue, id casuale (lib/hr-tessera-link)
  '/t/(.*)',
  // webhook OnlyFansAPI (09/10/2026): si difende da solo con la firma HMAC SHA256
  // del corpo (header Signature, segreto OFAPI_WEBHOOK_SECRET); senza segreto
  // configurato rifiuta tutto. Vedi lib/ofapi-webhook-core.
  '/api/webhooks/ofapi',
  // webhook del bot Telegram HOC (14/10/2026): si difende da solo con l'header
  // X-Telegram-Bot-Api-Secret-Token (segreto TELEGRAM_WEBHOOK_SECRET, fail closed). Vedi lib/telegram-channels.
  '/api/webhooks/telegram',
  // Radar creator (10/10/2026): segnalazione dal Comando rapido dell'iPhone. Si difende da
  // sola col token personale (hash in scouting:tokens) + tetto d'uso; accetta solo un link.
  '/api/scouting/segnala',
  // Landing dello Studio social (16/10/2026): pagina pubblica della creator → canale Telegram.
  // Mostra solo i testi e la foto scelti per la landing (lib/studio-telegram: landingBySlug,
  // solo se attiva); il redirect va SOLO alla destinazione salvata; conteggi con tetto per IP.
  '/l/(.*)', '/api/l/(.*)',
  // Scheda numeri della creator (19/11/2026): la creator non ha un account. Pagina e API si
  // difendono da sole col token del link (lib/creator-numeri: validità, scadenza, stato) +
  // tetti per link e per IP; gli screenshot si leggono solo se appartengono a quel link.
  '/numeri/(.*)', '/api/numeri/(.*)',
  // Richieste alla modella (26/11/2026): la modella non ha un account. Pagina e API si difendono
  // da sole col token del link (lib/richieste: validità, scadenza) + tetti per link e per IP; i suoi
  // file si caricano solo su slot concessi a quel link e si guardano con link firmati a scadenza.
  '/richiesta/(.*)', '/api/richiesta/(.*)',
  // La pagina fissa della modella con gli avvisi sul telefono (01/12/2026): stessa difesa, col token suo
  // (lib/richieste-spazio: vale solo il link in vigore) + tetti. Mostra titoli e scadenze, nessun file.
  '/riprese/(.*)', '/api/riprese/(.*)',
  // App «House of Creators» delle creator (02/12/2026): il file che Apple legge per aprire i link
  // delle riprese nell'app. Solo un JSON statico con l'id dell'app, nessun dato.
  '/.well-known/apple-app-site-association',
  // Guida foto per la versione AI (03/12/2026): i testi della pagina pubblica welcome.houseofcreators.app/guida-foto.
  // Solo GET in sola lettura di una chiave KV (lib/guida-foto), contenuto già pubblico, nessun nome. L'editor
  // (/api/admin/guida-foto) resta dietro Clerk + permesso guide.edit (il team, dal 04/12/2026).
  '/api/public/guida-foto',
  // 04/12/2026: le foto caricate per la guida (solo id u_<hex>, la route controlla il formato)
  '/api/public/guida-foto/foto/(.*)',
  // e la sua informativa privacy (testo statico)
  '/privacy/riprese',
]);
const isApiRoute = createRouteMatcher(['/api/(.*)']);

// "Vedi come…" (lib/view-as): finché l'anteprima è attiva l'app è in SOLA LETTURA.
// Il cookie viene verificato (firma + admin) nelle route; qui basta la presenza:
// bloccare le scritture a chi ha il cookie non può mai dare permessi in più.
const VIEW_AS_WRITE_OK = ['/api/admin/view-as', '/api/track', '/api/feedback'];

export default clerkMiddleware(async (auth, request) => {
  if (isPublicRoute(request)) return;
  const authObj = await auth();
  if (authObj.userId) {
    const m = request.method;
    if (m !== 'GET' && m !== 'HEAD' && m !== 'OPTIONS' && request.cookies.get('hoc_view_as')?.value
      && isApiRoute(request) && !VIEW_AS_WRITE_OK.includes(request.nextUrl.pathname)) {
      return NextResponse.json({ error: 'Modalità "Vedi come": sola lettura. Esci dall\'anteprima per modificare.' }, { status: 403 });
    }
    return;
  }

  // Sessione assente: per le API restituiamo JSON 401 (no redirect),
  // altrimenti il client si aspetta JSON e riceve HTML del sign-in.
  if (isApiRoute(request)) {
    return NextResponse.json({ error: 'Sessione scaduta o assente.' }, { status: 401 });
  }
  // Radice senza sessione: dopo il login si passa da /start, che manda chi
  // gestisce all'Hub e gli operatori all'Academy (i link profondi restano tali).
  if (request.nextUrl.pathname === '/') {
    return authObj.redirectToSignIn({ returnBackUrl: new URL('/start', request.url).toString() });
  }
  return authObj.redirectToSignIn();
});

export const config = {
  // 03/10/2026: .mp4/.webm esclusi come gli altri file statici. Sono i tutorial video di public/video/,
  // che devono aprirsi anche dal modulo pubblico /hr/modulo (chi lo compila non ha un account Clerk).
  // Solo file statici di public/: nessuna route né API diventa pubblica.
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest|mp4|webm|shortcut)).*)',
    '/(api|trpc)(.*)',
  ],
};
