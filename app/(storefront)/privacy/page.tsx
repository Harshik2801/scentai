export const metadata = {
  title: "Privacy notice",
  description: "What ScentAI stores about you, why, and how to change your choices.",
};

/** Plain-language privacy notice. A college project: it describes what the code really does. */
export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <div>
        <h1 className="font-heading text-3xl font-semibold">Privacy notice</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          This is a college project shop. This page describes exactly what the site stores.
        </p>
      </div>

      <section className="space-y-2" aria-labelledby="p-essential">
        <h2 id="p-essential" className="font-heading text-lg font-semibold">
          Always stored (needed for the shop to work)
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Your account: name, email and a hashed password, when you register.</li>
          <li>A sign-in session cookie, so you stay signed in.</li>
          <li>Your cart, in your browser&apos;s local storage (it never leaves your device until checkout).</li>
          <li>Your orders and reviews, which you create yourself.</li>
          <li>Your cookie choice (a cookie named scentai-consent, kept for one year).</li>
        </ul>
      </section>

      <section className="space-y-2" aria-labelledby="p-analytics">
        <h2 id="p-analytics" className="font-heading text-lg font-semibold">
          Only if you accept: product view counting
        </h2>
        <p className="text-sm text-muted-foreground">
          If you press Accept, each time you open a perfume page we store: which perfume, the time, your
          device type (mobile, tablet or desktop), a random visitor id kept in a cookie for 180 days, and
          your account if you are signed in. We do <strong>not</strong> store your IP address or your
          browser&apos;s full identification text.
        </p>
        <p className="text-sm text-muted-foreground">We use it for two things:</p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>
            <strong>Demand.</strong> Counting how many people look at a perfume helps the pricing tool
            suggest prices. Everyone sees the same price, on every device.
          </li>
          <li>
            <strong>A thank-you discount.</strong> If you are signed in and look at the same perfume
            several times in one day, you get a small, clearly labelled discount on it. The price only
            goes down for you, never up.
          </li>
        </ul>
        <p className="text-sm text-muted-foreground">
          If you press Decline, none of this is stored and the discount is not available.
        </p>
      </section>

      <section className="space-y-2" aria-labelledby="p-change">
        <h2 id="p-change" className="font-heading text-lg font-semibold">
          Changing your mind
        </h2>
        <p className="text-sm text-muted-foreground">
          Use <strong>Cookie settings</strong> in the page footer at any time. Choosing Decline deletes the
          views stored for this browser and for your account, and removes the visitor cookie.
        </p>
      </section>

      <section className="space-y-2" aria-labelledby="p-ai">
        <h2 id="p-ai" className="font-heading text-lg font-semibold">
          AI features
        </h2>
        <p className="text-sm text-muted-foreground">
          Review text is sent to OpenAI to write the summary shown on perfume pages, and admins send product
          photos to OpenAI to draft descriptions. Do not put personal details in a review.
        </p>
        <p className="text-sm text-muted-foreground">
          Questions you type in the chat assistant are sent to OpenAI. When you are signed in and ask about
          orders, a short summary of your own orders (number, date, status, items and total, never your
          address) is sent with the question. The assistant can only propose an order, a cart addition or a
          cancellation; nothing happens until you press the confirm button. Do not type personal details into
          the chat.
        </p>
      </section>
    </div>
  );
}
