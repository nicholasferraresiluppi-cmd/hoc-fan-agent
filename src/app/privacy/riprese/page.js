// Informativa privacy dell'app «House of Creators» e della pagina /riprese delle creator (02/12/2026).
// È l'indirizzo «Privacy policy» e «Supporto» della scheda App Store. Pagina pubblica, senza account.
// BOZZA da far rivedere al legale prima della pubblicazione sull'App Store (cfr gate legale HOC Pro):
// descrive solo ciò che il codice fa oggi (richieste-spazio.js, richieste.js, apns.js, web-push.js).
import { CP, FONTS } from "@/lib/brand";
import { PageHead } from "@/components/ds";

export const metadata = { title: "Privacy · Le tue riprese", robots: { index: false, follow: false } };

const h2 = { fontSize: 16, fontWeight: 500, margin: "24px 0 8px", color: CP.textPrimary };
const card = { background: CP.surface, border: `1px solid ${CP.border}`, borderRadius: 10 };
const p = { fontSize: 14, lineHeight: 1.7, color: CP.textSecondary, margin: "0 0 10px" };

export default function PrivacyRiprese() {
  return (
    <main style={{ background: CP.bg, minHeight: "100vh", padding: "28px 16px 64px", fontFamily: FONTS.body }}>
      <div style={{ maxWidth: 760, margin: "0 auto" }}>
        <PageHead crumbs={[{ label: "House of Creators" }]} title="Le tue riprese: informativa privacy" subtitle="Ultimo aggiornamento: 2 dicembre 2026" />
        <article style={{ ...card, padding: "4px 24px 16px" }}>
          <h2 style={h2}>A cosa serve</h2>
          <p style={p}>L&apos;app «House of Creators» e la pagina «Le tue riprese» servono alle creator che collaborano con House of Creators per sapere quali video girare e per caricarli. Si entra solo con il link personale che ti mandiamo: non ci sono account né password.</p>

          <h2 style={h2}>Quali dati usiamo</h2>
          <p style={p}>Il link personale, che ci dice che sei tu. I video e le eventuali note che carichi per le riprese che ti chiediamo. Quando hai aperto la tua pagina l&apos;ultima volta, per sapere se hai visto le richieste nuove.</p>
          <p style={p}>Se accendi gli avvisi, l&apos;indirizzo per gli avvisi che il telefono ci dà (un codice tecnico di Apple o del browser, non il tuo numero né la tua posizione). Lo usiamo solo per avvisarti di riprese nuove, di qualcosa da rifare o di riprese approvate. Puoi spegnerli quando vuoi dalle impostazioni del telefono.</p>
          <p style={p}>L&apos;app non usa pubblicità, non ti traccia tra app e siti diversi e non raccoglie contatti, posizione o altri dati del telefono. Fotocamera e libreria foto si aprono solo quando scegli tu un video da caricare.</p>

          <h2 style={h2}>Con chi li condividiamo</h2>
          <p style={p}>Non vendiamo né cediamo dati a terzi. I video e i dati della pagina sono conservati su Vercel (hosting e archivio file); gli avvisi passano dal servizio di notifiche di Apple o del browser. I video li guarda solo il team di House of Creators che lavora con te, per montare i contenuti concordati.</p>

          <h2 style={h2}>Per quanto tempo</h2>
          <p style={p}>I video restano finché esiste la richiesta a cui appartengono: quando la cancelliamo, si cancellano anche i file. L&apos;indirizzo per gli avvisi si cancella se spegni gli avvisi, se togli l&apos;app o se il tuo link viene cambiato.</p>

          <h2 style={h2}>I tuoi diritti e i contatti</h2>
          <p style={p}>Puoi chiedere di vedere, correggere o cancellare i tuoi dati, o di non usarli più, scrivendo a chi ti segue in House of Creators o ai contatti indicati nel tuo accordo di collaborazione. Puoi anche rivolgerti al Garante per la protezione dei dati personali.</p>
        </article>
      </div>
    </main>
  );
}
