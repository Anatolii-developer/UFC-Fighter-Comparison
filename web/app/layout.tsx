import './globals.css';
import Providers from './providers';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ background:'#000', color:'#fff' }}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
