import { faqs, policies } from "@/lib/data/support-content";

export const metadata = {
  title: "Help",
  description: "Answers about shipping, payment, returns and ordering at ScentAI.",
};

/** Static help page. The chatbot cites sections of it, so every item has an anchor id. */
export default function HelpPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-8">
      <div>
        <h1 className="font-heading text-3xl font-semibold">Help</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          This is a college project shop, so these are demo policies. You can also ask the chat
          assistant in the bottom corner.
        </p>
      </div>
      <section className="space-y-4" aria-labelledby="help-faq">
        <h2 id="help-faq" className="font-heading text-xl font-semibold">
          Frequently asked questions
        </h2>
        <dl className="space-y-4">
          {faqs.map((f) => (
            <div key={f.id} id={`faq-${f.id}`} className="scroll-mt-20">
              <dt className="text-sm font-medium">{f.question}</dt>
              <dd className="mt-1 text-sm text-muted-foreground">{f.answer}</dd>
            </div>
          ))}
        </dl>
      </section>
      {policies.map((p) => (
        <section key={p.id} id={`policy-${p.id}`} className="scroll-mt-20 space-y-3">
          <h2 className="font-heading text-xl font-semibold">{p.title}</h2>
          {p.sections.map((s) => (
            <div key={s.id}>
              <h3 className="text-sm font-medium">{s.heading}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{s.body}</p>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
