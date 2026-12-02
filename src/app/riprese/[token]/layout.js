// La pagina fissa della modella: sulla schermata Home si apre da lei (manifest suo, non quello della console).
export async function generateMetadata({ params }) {
  const { token } = await params;
  const ok = /^[a-f0-9]{32}$/.test(String(token || ""));
  return {
    title: "Le mie riprese",
    description: "Cosa girare e dove caricarlo.",
    robots: { index: false, follow: false },
    openGraph: { title: "Le mie riprese", description: "Cosa girare e dove caricarlo.", siteName: "House of Creators" },
    appleWebApp: { capable: true, title: "Le mie riprese", statusBarStyle: "default" },
    ...(ok ? { manifest: `/api/riprese/${token}/manifest` } : {}),
  };
}
export const viewport = { themeColor: "#F5F4F0", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RipreseLayout({ children }) {
  return children;
}
