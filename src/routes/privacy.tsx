import { createFileRoute, Link } from "@tanstack/react-router";

const TITLE = "Privacy policy · McCoy's Brand Studio";
const DESCRIPTION = "How McCoy's Brand Studio handles information, including the approval emails it sends.";

export const Route = createFileRoute("/privacy")({
  head: () => ({ meta: [
    { title: TITLE },
    { name: "description", content: DESCRIPTION },
    { property: "og:title", content: TITLE },
    { property: "og:description", content: DESCRIPTION },
    { property: "og:type", content: "website" },
  ] }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-12 text-[15px] leading-relaxed text-foreground">
      <h1 className="text-3xl font-bold">Privacy policy</h1>
      <p className="mt-1 text-sm text-muted-foreground">McCoy's Brand Studio · Last updated December 3, 2026</p>

      <Section title="What this app is">
        McCoy's Brand Studio is an internal tool for McCoy's Building Supply team members. Store managers use it
        to create on-brand marketing materials and send them to the Marketing team for approval. It is not
        offered to the public.
      </Section>

      <Section title="Information we use">
        To sign you in and route your designs, the app stores your name, work email address, the designs and
        photos you create or upload, and the review history of each submission (who approved it, notes and dates).
      </Section>

      <Section title="Approval emails and Gmail">
        When the Marketing team approves a design, the app sends one email to the store manager who submitted
        it, with a link to download the approved file. These emails are sent from a dedicated Gmail account
        that the app is authorized to use with Google's "send email" permission only. The app does not read,
        search, store or delete any email, and it never accesses any other Google account or Google data.
        Information received from Google APIs is used only to send these approval emails, in line with the{" "}
        <a className="underline" href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
          Google API Services User Data Policy
        </a>
        , including its Limited Use requirements.
      </Section>

      <Section title="Sharing">
        We do not sell or share your information with anyone outside McCoy's, and we do not use it for
        advertising. Service providers that run the app (hosting, database, AI image generation and email
        delivery) process it only to provide those services.
      </Section>

      <Section title="How long we keep it">
        Approved designs are kept for 30 days and then deleted automatically. Account information is kept while
        you have access to the app.
      </Section>

      <Section title="Questions">
        Contact the McCoy's Marketing team, or email{" "}
        <a className="underline" href="mailto:mccoys.brandstudio@gmail.com">mccoys.brandstudio@gmail.com</a>.
      </Section>

      <p className="mt-10 text-sm">
        <Link to="/" className="underline">Back to McCoy's Brand Studio</Link>
      </p>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-2">{children}</p>
    </section>
  );
}
