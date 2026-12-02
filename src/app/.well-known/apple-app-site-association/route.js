/**
 * Collegamento link → app (02/12/2026): i link delle riprese aperti su un iPhone con l'app
 * «House of Creators» si aprono nell'app invece che in Safari. Senza app restano pagine normali.
 * Apple legge questo file da https://houseofcreators.app/.well-known/apple-app-site-association
 * (JSON, nessun redirect, pubblico). Elenca SOLO le pagine della creator: il resto del sito resta in Safari.
 */
const APP_ID = `${process.env.APNS_TEAM_ID || "T7Y8BMFJ67"}.${process.env.APNS_TOPIC || "com.houseofcreators.creator"}`;

export const dynamic = "force-static";

export function GET() {
  return Response.json({
    applinks: {
      details: [{ appIDs: [APP_ID], components: [{ "/": "/riprese/*" }, { "/": "/richiesta/*" }] }],
    },
  });
}
