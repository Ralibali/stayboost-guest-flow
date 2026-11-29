// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BookingContact } from "../components/BookingContact";

const contact = {
  contactEmail: "host@example.test",
  contactPhone: "013-12 34 56",
  acceptsInquiries: true,
};
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const send = vi.fn();
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", send.mockReset());
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
it("keeps the guest's message after an error and confirms receipt only after the inbox accepts it", async () => {
  await act(async () =>
    root.render(<BookingContact contact={contact} slug="room-test" lang="sv" />),
  );
  expect(container.querySelector("a[href^='tel:']")?.getAttribute("href")).toBe("tel:013123456");
  const form = container.querySelector("form")!;
  const email = form.elements.namedItem("email") as HTMLInputElement,
    message = form.elements.namedItem("message") as HTMLTextAreaElement;
  email.value = "guest@example.test";
  message.value = "Finns det ett ledigt tält?";
  const submit = () =>
    act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
  send.mockResolvedValueOnce(Response.json({ error: "not_found" }, { status: 404 }));
  await submit();
  expect(container.querySelector("[role=alert]")).toBeTruthy();
  expect(message.value).toContain("ledigt tält");
  send.mockResolvedValueOnce(Response.json({ ok: true }));
  await submit();
  expect(new URL(send.mock.calls[1][0]).pathname).toBe("/functions/v1/chat-message");
  expect(JSON.parse(send.mock.calls[1][1].body)).toMatchObject({
    slug: "room-test",
    email: email.value,
    message: message.value,
  });
  expect(container.querySelector("[role=status]")?.textContent).toContain(
    "Boendet har fått din fråga",
  );
  expect(container.querySelector("form")).toBeNull();
});
it("only offers direct contact for a property that turned off its inbox", async () => {
  await act(async () =>
    root.render(
      <BookingContact contact={{ ...contact, acceptsInquiries: false }} slug="closed" lang="en" />,
    ),
  );
  expect(container.querySelector("form")).toBeNull();
  expect(container.querySelector("a[href^='mailto:']")?.textContent).toBe(contact.contactEmail);
  expect(send).not.toHaveBeenCalled();
});
