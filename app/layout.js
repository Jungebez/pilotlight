export const metadata = {
  title: "PilotLight",
  description: "Stay with me while I do the thing — real-time AI situational coaching.",
  manifest: "/manifest.json",
  themeColor: "#1a1410",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

import { Analytics } from "@vercel/analytics/next";

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400..800&family=Newsreader:ital,opsz,wght@0,6..72,400..600;1,6..72,400&display=swap"
          rel="stylesheet"
        />
      </head>
      <body style={{ margin: 0, background: "#1a1410" }}>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
