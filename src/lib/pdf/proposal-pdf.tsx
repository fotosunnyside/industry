import "server-only";
import { Document, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { ProposalDocument } from "@/lib/data/proposal-document";

const NAVY = "#1b2540";
const MUTED = "#5b6478";
const LINE = "#e3e7ee";

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const fmtDate = (d: string | Date | null) =>
  d ? new Date(typeof d === "string" && d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "—";

const s = StyleSheet.create({
  page: { paddingTop: 40, paddingBottom: 56, paddingHorizontal: 44, fontSize: 9.5, color: "#1f2937", fontFamily: "Helvetica", lineHeight: 1.4 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", paddingBottom: 14, borderBottomWidth: 3 },
  logo: { width: 120, height: 48, objectFit: "contain", marginBottom: 6 },
  companyName: { fontSize: 16, fontFamily: "Helvetica-Bold", color: NAVY, marginBottom: 4, lineHeight: 1.2 },
  small: { fontSize: 8.5, color: MUTED },
  h1: { fontSize: 20, fontFamily: "Helvetica-Bold", color: NAVY, marginTop: 18 },
  h2: { fontSize: 10, fontFamily: "Helvetica-Bold", color: NAVY, letterSpacing: 1.2, textTransform: "uppercase", marginTop: 16, marginBottom: 6 },
  meta: { flexDirection: "row", marginTop: 10, gap: 18 },
  metaBox: { flex: 1, padding: 8, backgroundColor: "#f4f6f9", borderRadius: 4 },
  label: { fontSize: 7.5, color: MUTED, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 2 },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5, borderBottomWidth: 0.6, borderBottomColor: LINE },
  sectionTitle: { fontFamily: "Helvetica-Bold", fontSize: 10, marginTop: 8, marginBottom: 2 },
  itemName: { fontFamily: "Helvetica-Bold", fontSize: 9.5 },
  desc: { fontSize: 8.5, color: MUTED, marginTop: 1 },
  totalBox: { marginTop: 14, padding: 12, borderRadius: 4, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  option: { padding: 8, borderWidth: 1, borderColor: LINE, borderRadius: 4, marginBottom: 6, flexDirection: "row", justifyContent: "space-between" },
  sig: { flexDirection: "row", gap: 24, marginTop: 30 },
  sigLine: { flex: 1, borderTopWidth: 1, borderTopColor: "#9aa3b2", paddingTop: 4, fontSize: 8, color: MUTED },
  footer: { position: "absolute", bottom: 24, left: 44, right: 44, fontSize: 7.5, color: MUTED, flexDirection: "row", justifyContent: "space-between" },
});

function ProposalPdf({ doc }: { doc: ProposalDocument }) {
  const accent = /^#[0-9a-f]{6}$/i.test(doc.company.accentColor) ? doc.company.accentColor : "#F5B700";
  const chosen = doc.options.find((o) => o.id === doc.selectedOptionId);
  return (
    <Document title={`${doc.number} — ${doc.title}`} author={doc.company.name} subject="Construction proposal">
      <Page size="LETTER" style={s.page}>
        <View style={[s.header, { borderBottomColor: accent }]}>
          <View style={{ maxWidth: 300 }}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt prop */}
            {doc.company.logoDataUri ? <Image src={doc.company.logoDataUri} style={s.logo} /> : null}
            <Text style={s.companyName}>{doc.company.name}</Text>
            {doc.company.address ? <Text style={s.small}>{doc.company.address}</Text> : null}
            <Text style={s.small}>{[doc.company.phone, doc.company.email, doc.company.website].filter(Boolean).join("  ·  ")}</Text>
            {doc.company.licenseNumber ? <Text style={s.small}>License #{doc.company.licenseNumber}</Text> : null}
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={{ fontSize: 9, fontFamily: "Helvetica-Bold", color: NAVY, letterSpacing: 2 }}>PROPOSAL</Text>
            <Text style={s.small}>No. {doc.number}</Text>
            <Text style={s.small}>Date: {fmtDate(doc.sentAt ?? doc.createdAt)}</Text>
            {doc.validUntil ? <Text style={s.small}>Valid until: {fmtDate(doc.validUntil)}</Text> : null}
          </View>
        </View>

        <Text style={s.h1}>{doc.title}</Text>
        <View style={s.meta}>
          <View style={s.metaBox}>
            <Text style={s.label}>Prepared for</Text>
            <Text style={{ fontFamily: "Helvetica-Bold" }}>{doc.client?.name ?? "Customer"}</Text>
            {doc.client?.email ? <Text style={s.small}>{doc.client.email}</Text> : null}
            {doc.client?.phone ? <Text style={s.small}>{doc.client.phone}</Text> : null}
          </View>
          <View style={s.metaBox}>
            <Text style={s.label}>Project address</Text>
            <Text>{doc.projectAddress ?? doc.projectName}</Text>
          </View>
        </View>

        {doc.introMessage ? <Text style={{ marginTop: 12 }}>{doc.introMessage}</Text> : null}

        <Text style={s.h2}>Scope of work</Text>
        {doc.sections.map((sec, i) => (
          <View key={i} wrap={false}>
            <Text style={s.sectionTitle}>{sec.name}</Text>
            {sec.items.map((it, k) => (
              <View key={k} style={s.row}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={s.itemName}>{it.name}</Text>
                  {it.description ? <Text style={s.desc}>{it.description}</Text> : null}
                </View>
                {doc.showLinePrices && it.price !== null ? <Text>{money(it.price)}</Text> : null}
              </View>
            ))}
          </View>
        ))}

        {doc.options.length > 0 ? (
          <View wrap={false}>
            <Text style={s.h2}>Options</Text>
            {doc.options.map((o) => (
              <View key={o.id} style={[s.option, o.id === doc.selectedOptionId ? { borderColor: accent, borderWidth: 2 } : {}]}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={s.itemName}>
                    {o.tier !== "OPTION" ? `${o.tier} — ` : ""}
                    {o.name}
                    {o.isRecommended ? "  (Recommended)" : ""}
                    {o.id === doc.selectedOptionId ? "  ✓ Selected" : ""}
                  </Text>
                  {o.description ? <Text style={s.desc}>{o.description}</Text> : null}
                </View>
                <Text style={{ fontFamily: "Helvetica-Bold" }}>{money(o.price)}</Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={[s.totalBox, { backgroundColor: NAVY }]} wrap={false}>
          <View>
            <Text style={{ color: "#c9d0dc", fontSize: 8, letterSpacing: 1.5 }}>{chosen ? `TOTAL — ${chosen.name.toUpperCase()}` : doc.options.length ? "BASE PROPOSAL TOTAL" : "TOTAL"}</Text>
            {!chosen && doc.tax > 0 ? <Text style={{ color: "#c9d0dc", fontSize: 8 }}>Includes tax {money(doc.tax)}</Text> : null}
          </View>
          <Text style={{ color: "#ffffff", fontSize: 18, fontFamily: "Helvetica-Bold" }}>{money(chosen?.price ?? doc.total)}</Text>
        </View>

        {doc.allowances ? (
          <View wrap={false}>
            <Text style={s.h2}>Allowances</Text>
            <Text>{doc.allowances}</Text>
          </View>
        ) : null}
        {doc.exclusions ? (
          <View wrap={false}>
            <Text style={s.h2}>Exclusions</Text>
            <Text>{doc.exclusions}</Text>
          </View>
        ) : null}
        {doc.paymentSchedule.length > 0 ? (
          <View wrap={false}>
            <Text style={s.h2}>Payment schedule</Text>
            {doc.paymentSchedule.map((p, i) => (
              <View key={i} style={s.row}>
                <Text>{p.label}</Text>
                <Text>
                  {p.percent}% · {money(((chosen?.price ?? doc.total) * p.percent) / 100)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {doc.terms ? (
          <View>
            <Text style={s.h2}>Terms & conditions</Text>
            <Text style={{ fontSize: 8.5 }}>{doc.terms}</Text>
          </View>
        ) : null}

        <View wrap={false}>
          <Text style={s.h2}>Acceptance</Text>
          {doc.acceptance?.decision === "ACCEPTED" ? (
            <View style={{ padding: 10, backgroundColor: "#ecfdf3", borderRadius: 4 }}>
              <Text style={{ fontFamily: "Helvetica-Bold" }}>Accepted electronically by {doc.acceptance.signerName}</Text>
              <Text style={s.small}>
                Signature: “{doc.acceptance.signatureText}” · {fmtDate(doc.acceptance.createdAt)} {new Date(doc.acceptance.createdAt).toLocaleTimeString("en-US")}
                {doc.acceptance.optionName ? ` · Option: ${doc.acceptance.optionName}` : ""}
              </Text>
            </View>
          ) : (
            <>
              <Text style={s.small}>By signing below, the customer accepts this proposal, its terms, and the payment schedule.</Text>
              <View style={s.sig}>
                <Text style={s.sigLine}>Customer signature</Text>
                <Text style={s.sigLine}>Printed name</Text>
                <Text style={s.sigLine}>Date</Text>
              </View>
            </>
          )}
        </View>

        <View style={s.footer} fixed>
          <Text>{doc.company.footer ?? doc.company.name}</Text>
          <Text render={({ pageNumber, totalPages }) => `${doc.number} · Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function renderProposalPdf(doc: ProposalDocument): Promise<Buffer> {
  return renderToBuffer(<ProposalPdf doc={doc} />);
}
