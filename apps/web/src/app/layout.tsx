import "./globals.css";

export const metadata = {
  title: "CRM Revenue Ops Agent Workflow",
  description: "CRM approval flow demo: fixed rules, human approval, in-memory data. No AI model.",
  openGraph: {
    title: "CRM Revenue Ops Agent Workflow",
    description: "CRM approval flow demo: fixed rules, human approval, in-memory data. No AI model.",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "CRM Revenue Ops Agent Workflow",
    description: "CRM approval flow demo: fixed rules, human approval, in-memory data. No AI model.",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
