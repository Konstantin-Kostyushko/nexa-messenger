import './style.css';

export const metadata = { title: 'Nexa · Сообщения' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="ru" suppressHydrationWarning>
    <body>
      <script dangerouslySetInnerHTML={{ __html: `
        try {
          const theme = localStorage.getItem('nexa-theme');
          if (theme === 'dark' || theme === 'light') document.documentElement.dataset.theme = theme;
        } catch {}
      ` }} />
      {children}
    </body>
  </html>;
}
