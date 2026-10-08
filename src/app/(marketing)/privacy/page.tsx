import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal-page";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  const { serviceName: S } = LEGAL;
  return (
    <LegalPage title="Privacy Policy">
      <section>
        <p>This policy explains what {S} collects, why, and the choices you have. We collect only what we need to run the Service, and we never sell personal information.</p>
      </section>
      <section>
        <h2>What we collect</h2>
        <ul>
          <li><strong>Account details:</strong> name, email, password (stored only as a one-way hash) or sign-in through Google.</li>
          <li><strong>Company data you enter:</strong> company profile, clients and their contact details, projects, estimates, proposals, costs, labor rates, actual job costs and uploaded files.</li>
          <li><strong>Your customers&apos; responses:</strong> when a customer views, asks a question about, accepts or declines a proposal, we record their name, email if given, typed signature, IP address, browser type and the time.</li>
          <li><strong>Usage and security data:</strong> pages and features used, catalog searches, error reports, and IP addresses for rate limiting and fraud prevention.</li>
          <li><strong>Billing:</strong> handled by our payment processor (Stripe). We receive plan and payment status, not full card numbers.</li>
        </ul>
      </section>
      <section>
        <h2>How we use it</h2>
        <ul>
          <li>To provide the Service: calculate estimates, generate proposals and PDFs, send emails you ask us to send.</li>
          <li>To keep it secure: authentication, access control between companies, abuse prevention.</li>
          <li>To improve the Industry catalog: we look at which catalog searches return no results so we can add missing items. Search terms are counted, not tied to your customers.</li>
          <li>To support you and tell you about important changes to the Service.</li>
        </ul>
      </section>
      <section>
        <h2>AI processing</h2>
        <p>If AI scope assistance is enabled, the job description, and any photos or plans you choose to analyze, are sent to our AI provider (Anthropic) to suggest scopes and measurements. The provider processes the content to return a result. AI never sets prices; every suggestion must be confirmed by you.</p>
      </section>
      <section>
        <h2>Sharing</h2>
        <p>We share data only with service providers that help run the Service, under contracts that limit their use of it: hosting and database (Vercel, Supabase), payments (Stripe), email delivery (Resend), AI processing (Anthropic) and error monitoring. We disclose information if the law requires it. Your company data is never shown to other companies.</p>
      </section>
      <section>
        <h2>Anonymized data contribution</h2>
        <p>A company admin may opt in to contribute anonymized, aggregated unit costs to improve reference ranges. Client names, addresses, documents and individual estimates are never included. It is off by default and can be turned off at any time in Settings → Data &amp; Privacy.</p>
      </section>
      <section>
        <h2>Retention</h2>
        <p>We keep company data while the account is active. After an account is closed we delete it within 90 days, except records we must keep for legal, tax or security reasons. Proposal acceptance records are kept as long as the company account exists so both parties can rely on them.</p>
      </section>
      <section>
        <h2>Your choices and rights</h2>
        <p>You can view, correct and export your data in the app. You can ask us to access, correct, export or delete personal information by emailing <span className="font-medium">{LEGAL.privacyEmail}</span>. If you are a customer of a contractor using {S}, contact that contractor first; we will help them respond. Depending on where you live, you may have additional rights under laws such as the CCPA; we will honor them.</p>
      </section>
      <section>
        <h2>Security</h2>
        <p>Data is encrypted in transit, company data is isolated in the database by row-level security, passwords are hashed, and customer proposal links are unguessable and stored only as hashes. No system is perfectly secure; we will notify affected users of a breach as the law requires.</p>
      </section>
      <section>
        <h2>Children</h2>
        <p>The Service is for businesses and is not directed to children under 16.</p>
      </section>
      <section>
        <h2>Changes and contact</h2>
        <p>We will post changes here and update the effective date, and tell account owners about material changes. Questions: <span className="font-medium">{LEGAL.privacyEmail}</span></p>
      </section>
    </LegalPage>
  );
}
