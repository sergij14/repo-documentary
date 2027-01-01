import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Repo Documentary",
  description:
    "Watch the history of a public GitHub repository as a short film.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
