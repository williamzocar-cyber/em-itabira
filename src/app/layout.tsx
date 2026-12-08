import "./globals.css";

// The real root layout (with <html>) lives in [locale]/layout.tsx.
// This pass-through layout lets the locale-less root page and 404 page exist.
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
