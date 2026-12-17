import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WarmHands (Blanket Run) — Civic-Tech Winter Logistics Command Center",
  description:
    "Live Hyderabad winter gear intake, Amazon Rekognition thermal grading, atomic DynamoDB batch locking, and SNS dispatch telemetry in ap-south-1.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=block"
          rel="stylesheet"
        />
      </head>
      <body className="bg-surface text-on-surface font-body antialiased">
        <div className="min-h-screen flex flex-col">{children}</div>
      </body>
    </html>
  );
}
