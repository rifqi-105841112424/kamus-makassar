import './globals.css';

export const metadata = {
  title: "Kamus Makassar — Basa Mangkasara'",
  description: 'Kamus digital bahasa Makassar – Indonesia dengan 655+ kosakata',
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
