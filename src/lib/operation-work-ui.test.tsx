// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OperationCard } from "@/components/operations/OperationCard";
import type { StayOperation } from "./stayOperations";

const mocks = vi.hoisted(() => ({
  change: vi.fn(),
  upload: vi.fn(),
  discard: vi.fn(),
  signed: vi.fn(),
}));
vi.mock("./stayOperations", () => ({
  changeOperation: mocks.change,
  operationLabel: () => "Städning pågår",
}));
vi.mock("./operationWork", async (original) => ({
  ...(await original<typeof import("./operationWork")>()),
  uploadOperationIssuePhoto: mocks.upload,
  discardUnattachedOperationPhoto: mocks.discard,
  operationIssuePhotoUrl: mocks.signed,
}));
vi.mock("./supabase", () => ({ supabase: null }));
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let current: StayOperation;
let root: Root, container: HTMLDivElement;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  current = {
    id: uid(100),
    booking_id: uid(200),
    property_id: uid(10),
    kind: "cleaning",
    title: "Städning",
    details: {},
    due_date: "2099-01-03",
    status: "in_progress",
    assigned_to: "",
    revision: 1,
    history: [],
    issues: [],
    checklist: [{ id: uid(500), label: "Kontrollera låset", checked: false }],
    booking: {
      guest_name: "Gäst",
      checkin_date: "2099-01-01",
      checkout_date: "2099-01-03",
      status: "confirmed",
      stay_status: "checked_out",
      payment_status: "paid",
      unit_name: "Stuga A",
    },
  };
  mocks.upload.mockResolvedValue("private/photo.jpg");
  mocks.discard.mockResolvedValue(undefined);
  mocks.change.mockImplementation(
    async (_id: string, _revision: number, action: string, data: Record<string, unknown>) => {
      current = { ...current, revision: current.revision + 1 };
      if (action === "checklist")
        current.checklist = current.checklist.map((item) => ({
          ...item,
          checked: Boolean(data.checked),
        }));
      if (action === "issue")
        current.issues = [
          {
            id: String(data.issue_id),
            description: String(data.description),
            photo_path: data.photo_path ? String(data.photo_path) : null,
            created_at: "2099-01-03T10:00:00Z",
            created_by: uid(1),
            unit_id: uid(30),
            unit_name: "Stuga A",
            checkin_date: "2099-01-01",
            checkout_date: "2099-01-03",
          },
        ];
      return current;
    },
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
function Host({ available = true }: { available?: boolean }) {
  const [task, setTask] = useState(current);
  return (
    <OperationCard
      task={task}
      onChange={setTask}
      workToolsAvailable={available}
      templateAvailable
    />
  );
}
const button = (text: string) =>
  Array.from(container.querySelectorAll("button")).find((node) => node.textContent === text)!;
async function click(element: HTMLElement) {
  await act(async () => element.click());
}
async function edit(element: HTMLTextAreaElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(
      element,
      value,
    );
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function mount(available = true) {
  await act(async () => root.render(<Host available={available} />));
}

it("waits for the saved checkbox state before allowing the existing completion action", async () => {
  await mount();
  await edit(container.querySelector("textarea")!, "Arbetet kontrollerat");
  expect(button("Markera städning klar").disabled).toBe(true);
  await click(container.querySelector('input[type="checkbox"]')!);
  expect(mocks.change).toHaveBeenCalledWith(uid(100), 1, "checklist", {
    item_id: uid(500),
    checked: true,
  });
  expect(button("Markera städning klar").disabled).toBe(false);
  expect(container.querySelector("textarea")!.value).toBe("Arbetet kontrollerat");
});

it("does not claim a checklist point is complete after a failed save", async () => {
  mocks.change.mockRejectedValueOnce(new Error("Uppgiften har ändrats"));
  await mount();
  await click(container.querySelector('input[type="checkbox"]')!);
  expect((container.querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(
    false,
  );
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("Uppgiften har ändrats");
});

it("retains a failed photo report for retry, cleans up only unattached uploads and reuses the issue id", async () => {
  await mount();
  const description = container.querySelectorAll("textarea")[1];
  await edit(description, "  Trasig lampa  ");
  const file = new File(["photo"], "lamp.jpg", { type: "image/jpeg" });
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  await act(async () => {
    Object.defineProperty(input, "files", { configurable: true, value: [file] });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  mocks.change.mockRejectedValueOnce(new Error("Offline"));
  await click(button("Spara avvikelse"));
  expect(description.value).toBe("  Trasig lampa  ");
  expect(mocks.discard).toHaveBeenCalledWith("private/photo.jpg");
  const first = mocks.change.mock.calls[0][3];
  expect(first).toMatchObject({ description: "Trasig lampa", photo_path: "private/photo.jpg" });
  await click(button("Spara avvikelse"));
  expect(mocks.change.mock.calls[1][3]).toEqual(first);
  expect(description.value).toBe("");
  expect(container.textContent).toContain("Trasig lampa");
  expect(mocks.upload).toHaveBeenCalledWith(
    expect.objectContaining({ id: uid(100), property_id: uid(10) }),
    first.issue_id,
    file,
  );
});

it.each(["done", "cancelled", "moved"])(
  "keeps checklist and report controls read-only for %s work",
  async (state) => {
    if (state === "done") current.status = "done";
    if (state === "cancelled") current.booking!.status = "cancelled";
    if (state === "moved") current.context_changed = true;
    await mount();
    expect((container.querySelector('input[type="checkbox"]') as HTMLInputElement).disabled).toBe(
      true,
    );
    expect(container.querySelector('input[type="file"]')).toBeNull();
  },
);

it("keeps the previous work controls usable when the optional schema is unavailable", async () => {
  await mount(false);
  expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  await edit(container.querySelector("textarea")!, "Arbetet kontrollerat");
  expect(button("Markera städning klar").disabled).toBe(false);
});
