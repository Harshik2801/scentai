/**
 * Customer help content: the single source for the /help page and for the chatbot's
 * knowledge (served by /api/support-content and indexed by the AI service).
 *
 * ScentAI is a college project, so these are demo policies. They only state what the shop
 * really does (free shipping, mock checkout, review rules); keep them in sync with the code.
 * Ids are stable: they become anchors on /help and ids in the search index.
 */
export type Faq = { id: string; question: string; answer: string };
export type PolicySection = { id: string; heading: string; body: string };
export type Policy = { id: string; title: string; sections: PolicySection[] };

export const faqs: Faq[] = [
  {
    id: "shipping-time",
    question: "How long does shipping take?",
    answer:
      "Orders are packed within 1 business day and usually arrive in 3 to 5 business days. Shipping is free on every order.",
  },
  {
    id: "payment-methods",
    question: "Which payment methods do you accept?",
    answer:
      "ScentAI is a demo shop with a mock checkout. No real payment is taken and no card details are stored.",
  },
  {
    id: "account-needed",
    question: "Do I need an account to order?",
    answer:
      "Yes. Create a free account (name, email and password) to check out, see your orders and write reviews. You can browse and fill your cart without one.",
  },
  {
    id: "track-order",
    question: "How can I see my order?",
    answer:
      "Sign in and open My orders. Each order shows its items, total and status.",
  },
  {
    id: "authentic",
    question: "Are the perfumes authentic?",
    answer:
      "Every product page lists the brand, size and scent notes. As a demo shop, ScentAI does not ship real bottles.",
  },
  {
    id: "choose-scent",
    question: "How do I choose a perfume?",
    answer:
      "Browse by category (for example woody, floral or fresh) and filter by price. Each perfume lists its scent notes, rating and customer reviews, including an AI summary of what reviewers say.",
  },
  {
    id: "reviews",
    question: "Who can write a review?",
    answer:
      "Signed-in customers can review perfumes they have ordered. You can also rate the store itself on the Customer reviews page.",
  },
  {
    id: "discounts",
    question: "Do you offer discounts?",
    answer:
      "Prices follow demand and can change. If you view the same perfume several times and accepted cookies, a small viewer discount may be offered in your cart. Prices are confirmed at checkout.",
  },
  {
    id: "cancel-order",
    question: "Can I cancel my order?",
    answer:
      "Yes, as long as it has not shipped. Sign in and ask the chat assistant to cancel it (or ask for your orders), then confirm with the button. Cancelled orders put the items back in stock. Orders that have shipped or been delivered cannot be cancelled; use the return policy instead.",
  },
  {
    id: "assistant-orders",
    question: "Can the chat assistant check or place orders for me?",
    answer:
      "When you are signed in, the assistant can show the status of your own orders and propose adding a perfume to your cart, ordering it, or cancelling an order. It never does anything by itself: you confirm with a button. It cannot see other customers' orders.",
  },
  {
    id: "contact",
    question: "How do I contact support?",
    answer:
      "Ask the chat assistant on this site. It answers questions about perfumes, shipping, returns and orders.",
  },
];

export const policies: Policy[] = [
  {
    id: "returns",
    title: "Return policy",
    sections: [
      {
        id: "window",
        heading: "Return window",
        body: "You can return an unopened perfume within 30 days of delivery for a full refund of the product price.",
      },
      {
        id: "opened",
        heading: "Opened bottles",
        body: "For hygiene reasons opened or used bottles cannot be returned, unless the perfume is faulty or damaged.",
      },
      {
        id: "how",
        heading: "How to return",
        body: "Contact support through the chat assistant with your order number. We confirm the return and refund to the original payment method within 5 business days of receiving the parcel.",
      },
    ],
  },
  {
    id: "shipping",
    title: "Shipping policy",
    sections: [
      {
        id: "cost",
        heading: "Shipping cost",
        body: "Shipping is free for every order, whatever the order value.",
      },
      {
        id: "delivery",
        heading: "Delivery times",
        body: "Orders are dispatched within 1 business day. Delivery takes 3 to 5 business days. Delays can happen around public holidays.",
      },
    ],
  },
  {
    id: "privacy",
    title: "Privacy policy",
    sections: [
      {
        id: "summary",
        heading: "What we store",
        body: "We store your account, orders and reviews. Product page views are counted only if you accept cookies, and never with your IP address. The full details are on the Privacy notice page.",
      },
    ],
  },
];
