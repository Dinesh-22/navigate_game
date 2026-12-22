import type { Metadata } from "next";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/800.css";
import "@fontsource/noto-sans-tamil/tamil-600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Chennai Drive",
  description: "Drive the Chennai coast by car or motorcycle in an original browser-based 3D game.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
