import type { Metadata, Viewport } from "next";
import { Archivo, Inter } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DISPLAY_PREFS_SCRIPT } from "@/components/a11y/display-settings";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], weight: ["500", "600", "700", "800", "900"] });

export const metadata: Metadata = {
  title: { default: "Industry Estimating — Construction estimating, simplified.", template: "%s · Industry Estimating" },
  description:
    "Turn any construction project into a professional estimate in minutes. Describe the job, upload plans, or start with a template — Industry organizes the scope, calculates the costs, and creates a customer-ready proposal.",
  applicationName: "Industry Estimating",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1b2540",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${archivo.variable} h-full antialiased`}>
      <body className="min-h-full bg-background text-foreground">
        {/* Applies saved display settings before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: DISPLAY_PREFS_SCRIPT }} />
        <a href="#main" className="skip-link">Skip to main content</a>
        <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
        <Toaster position="top-center" richColors closeButton />
      </body>
    </html>
  );
}
