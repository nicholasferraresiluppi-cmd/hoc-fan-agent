// Anteprima del link su WhatsApp e titolo della scheda (29/11/2026): senza, ereditava quelli della
// console interna («performance, training, compensation») e sembrava il link sbagliato.
export const metadata = {
  title: "Le tue riprese",
  description: "Cosa girare questa volta e dove caricarlo.",
  robots: { index: false, follow: false },
  openGraph: { title: "Le tue riprese", description: "Cosa girare questa volta e dove caricarlo.", siteName: "House of Creators" },
};

export default function RichiestaLayout({ children }) {
  return children;
}
