import type { Metadata } from "next";
import { DisplaySettings } from "@/components/a11y/display-settings";
import { LegalPage } from "@/components/marketing/legal-page";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = { title: "Accessibility" };

export default function AccessibilityPage() {
  return (
    <LegalPage title="Accessibility statement">
      <section>
        <p>
          {LEGAL.serviceName} is built so contractors, their teams and their customers can use it with a keyboard, a screen reader, screen magnification, voice control or
          their device&apos;s accessibility settings. Our goal is conformance with the <strong>Web Content Accessibility Guidelines (WCAG) 2.1, Level AA</strong>.
        </p>
      </section>
      <section>
        <h2>What we do</h2>
        <ul>
          <li>Every release is checked with automated accessibility testing (axe-core) against WCAG 2.1 A and AA rules on our key pages, including the customer proposal page.</li>
          <li>All features work with a keyboard, with a visible focus outline and a “Skip to main content” link.</li>
          <li>Form fields, buttons and menus have names that screen readers announce. Status such as DEMO DATA or PRICE REQUIRED is written as text, never shown by color alone.</li>
          <li>Text and controls meet minimum color contrast. Price history charts include a table view, and analytics charts show their key totals as text.</li>
          <li>The site respects your device&apos;s reduced-motion setting and works when zoomed to 200%.</li>
        </ul>
      </section>
      <section>
        <h2>Display settings</h2>
        <p>You can make text larger, increase contrast, turn off motion and underline links. Settings are saved in your browser.</p>
        <div><DisplaySettings variant="link" className="font-semibold text-navy underline hover:text-navy" /></div>
      </section>
      <section>
        <h2>Known limitations</h2>
        <ul>
          <li>Downloadable PDF proposals are not yet fully tagged for screen readers. The online proposal page has the same content and is fully accessible; we can also send it in another format on request.</li>
          <li>Uploaded files, such as plans or photos, are shown as provided and may not have text alternatives.</li>
        </ul>
      </section>
      <section>
        <h2>Feedback and help</h2>
        <p>
          If something is hard to use, or you need content in another format, email <span className="font-medium">{LEGAL.accessibilityEmail}</span>. We reply within two business
          days and will help you complete what you were trying to do in the meantime.
        </p>
      </section>
    </LegalPage>
  );
}
