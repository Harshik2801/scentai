import { expect, test } from "@playwright/test";

/**
 * The chat widget. The AI service is not needed: /api/chatbot is answered by the test itself,
 * so these tests check what the widget sends and how it shows replies, sources and errors.
 */
const REPLY = {
  answer: "Try Oud Noir, a woody scent at $89.",
  sources: [
    { id: "product:oud-noir", type: "product", title: "Oud Noir (Maison Nuit)", url: "/products/oud-noir" },
    { id: "faq:shipping-time", type: "faq", title: "How long does shipping take?", url: "/help#faq-shipping-time" },
  ],
};

test("a customer asks a question and sees the answer with sources", async ({ page }) => {
  const sent: { message: string; history: unknown[] }[] = [];
  await page.route("**/api/chatbot", async (route) => {
    sent.push(route.request().postDataJSON());
    await new Promise((r) => setTimeout(r, 300)); // long enough to see the typing indicator
    await route.fulfill({ json: REPLY });
  });

  await page.goto("/");
  await expect(page.getByTestId("chat-panel")).toBeHidden();
  await page.getByTestId("chat-open").click();
  await expect(page.getByTestId("chat-panel")).toBeVisible();

  await page.getByLabel("Your question").fill("Do you have any woody fragrances under $100?");
  await page.getByRole("button", { name: "Send" }).click();

  await expect(page.getByTestId("chat-user")).toHaveText("Do you have any woody fragrances under $100?");
  await expect(page.getByTestId("chat-typing")).toBeVisible();
  await expect(page.getByTestId("chat-typing")).toBeHidden();

  const answer = page.getByTestId("chat-assistant").last();
  await expect(answer).toContainText("Try Oud Noir");
  const sources = answer.getByTestId("chat-sources");
  await expect(sources.getByRole("link")).toHaveCount(2);
  await expect(sources.getByRole("link", { name: "Oud Noir (Maison Nuit)" })).toHaveAttribute(
    "href",
    "/products/oud-noir",
  );
  expect(sent[0].message).toBe("Do you have any woody fragrances under $100?");
  expect(sent[0].history).toEqual([]);

  // A follow-up carries the earlier turn as history (but not the greeting).
  await page.getByLabel("Your question").fill("And for women?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("chat-assistant")).toHaveCount(3);
  expect(sent[1].history).toEqual([
    { role: "user", content: "Do you have any woody fragrances under $100?" },
    { role: "assistant", content: REPLY.answer },
  ]);
});

test("an error shows a message and the chat keeps working", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/chatbot", (route) =>
    ++calls === 1
      ? route.fulfill({ status: 503, json: { error: "The assistant is unavailable right now." } })
      : route.fulfill({ json: { answer: "Back again.", sources: [] } }),
  );
  await page.goto("/");
  await page.getByTestId("chat-open").click();

  await page.getByLabel("Your question").fill("hello");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("The assistant is unavailable right now.")).toBeVisible();

  await page.getByLabel("Your question").fill("hello again");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Back again.")).toBeVisible();
  await expect(page.getByTestId("chat-sources")).toHaveCount(0);
});

test("the chat closes with Escape and the Send button is off for an empty question", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("chat-open").click();
  await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
  await page.getByLabel("Your question").press("Escape");
  await expect(page.getByTestId("chat-panel")).toBeHidden();
});

test("the help page lists the FAQs and policies the chatbot cites", async ({ page }) => {
  await page.goto("/help#faq-shipping-time");
  await expect(page.getByRole("heading", { name: "Return policy" })).toBeVisible();
  await expect(page.getByText("How long does shipping take?")).toBeVisible();
});
