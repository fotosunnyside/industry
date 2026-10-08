import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/marketing/legal-page";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = { title: "Terms of Service" };

export default function TermsPage() {
  const { serviceName: S, entityName: E } = LEGAL;
  return (
    <LegalPage title="Terms of Service">
      <section>
        <p>These Terms govern your use of {S} (the “Service”), provided by {E} (“we”, “us”). By creating an account or using the Service you agree to these Terms on behalf of yourself and the company you represent.</p>
      </section>
      <section>
        <h2>1. The Service</h2>
        <p>{S} helps contractors build construction estimates and proposals. It calculates costs from data you enter, data in your company catalog, and reference data we provide. AI features, when enabled, help interpret job descriptions; they never set prices.</p>
      </section>
      <section>
        <h2>2. Estimates are your responsibility</h2>
        <p>The Service is a calculation and organization tool, not professional estimating, engineering, legal or tax advice. You are responsible for reviewing every quantity, price, labor rate, tax and term before sending a proposal or bidding work.</p>
        <ul>
          <li>Reference prices and production rates are general information and may not match your market, suppliers or crews.</li>
          <li>Values labeled <strong>DEMO DATA</strong> are fictional samples for trying the Service. Do not use them to bid real work.</li>
          <li>Missing data is marked <strong>PRICE REQUIRED</strong>, <strong>PRODUCTIVITY REQUIRED</strong> or <strong>MEASUREMENT REQUIRED</strong>. Totals that contain these markers are incomplete.</li>
        </ul>
      </section>
      <section>
        <h2>3. Accounts and teams</h2>
        <p>Keep your sign-in details secure and tell us promptly about any unauthorized use. Company owners and admins control who can access their company&apos;s data and what role each person has. You must be at least 18 and able to enter into a binding contract.</p>
      </section>
      <section>
        <h2>4. Your data</h2>
        <p>You own the data you put into the Service: clients, projects, estimates, proposals, files, company costs and actuals. We use it only to provide and secure the Service, as described in our <Link href="/privacy" className="underline">Privacy Policy</Link>. We do not share your company data with other customers. Anonymized, aggregated contribution to reference data happens only if a company admin opts in, and can be turned off at any time.</p>
      </section>
      <section>
        <h2>5. Proposals and electronic acceptance</h2>
        <p>The Service lets your customers review and accept proposals online with a typed signature. You are responsible for the content of your proposals, for confirming that electronic acceptance is appropriate for your jobs and jurisdiction, and for any contract formed with your customer. We are not a party to that contract.</p>
      </section>
      <section>
        <h2>6. Plans, billing and cancellation</h2>
        <p>Paid plans are billed in advance, monthly or yearly, through our payment processor. Plan limits and features are listed on the <Link href="/pricing" className="underline">pricing page</Link>. You can cancel at any time; access continues until the end of the paid period. Except where the law requires, payments are non-refundable. We will give at least 30 days&apos; notice of a price increase for an existing subscription.</p>
      </section>
      <section>
        <h2>7. Acceptable use</h2>
        <ul>
          <li>Don&apos;t upload data you don&apos;t have the right to use, including proprietary cost databases you are not licensed to copy.</li>
          <li>Don&apos;t attempt to access another company&apos;s data, probe or disrupt the Service, or scrape it at scale.</li>
          <li>Don&apos;t use the Service to send unlawful, deceptive or infringing content.</li>
        </ul>
      </section>
      <section>
        <h2>8. Our content</h2>
        <p>The Service, its software, and the Industry reference catalog are owned by us or our licensors. You may use reference data inside the Service for your own estimating, but not resell or redistribute it as a dataset.</p>
      </section>
      <section>
        <h2>9. Availability and changes</h2>
        <p>We work to keep the Service available and your data backed up, but we do not guarantee uninterrupted service. We may change features; if a change materially reduces a paid plan, we will tell you in advance. You can export your company costs and estimates at any time.</p>
      </section>
      <section>
        <h2>10. Disclaimers and limitation of liability</h2>
        <p>The Service is provided “as is”. To the extent the law allows, we disclaim implied warranties, including fitness for a particular purpose, and we are not liable for lost profits, lost bids, underpriced or overpriced work, or indirect or consequential damages. Our total liability for any claim is limited to the amount you paid us in the 12 months before the claim.</p>
      </section>
      <section>
        <h2>11. Termination</h2>
        <p>You can stop using the Service and close your account at any time. We may suspend or end access for serious or repeated breach of these Terms, or non-payment. After closure we delete company data within 90 days, except where we must keep it by law.</p>
      </section>
      <section>
        <h2>12. Governing law</h2>
        <p>These Terms are governed by the laws of the State of {LEGAL.governingState}, without regard to conflict-of-law rules.</p>
      </section>
      <section>
        <h2>13. Contact</h2>
        <p>Questions about these Terms: <span className="font-medium">{LEGAL.contactEmail}</span></p>
      </section>
    </LegalPage>
  );
}
