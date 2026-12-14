import { beforeEach, expect, it, vi } from "vitest";
import {
  fetchOperationChecklist,
  operationPhotoExtension,
  OPERATION_PHOTO_MAX_BYTES,
  operationIssuePhotoUrl,
  uploadOperationIssuePhoto,
} from "./operationWork";
import { operationSchema } from "./stayOperations";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  upload: vi.fn(),
  signed: vi.fn(),
  bucket: vi.fn(),
}));
vi.mock("./supabase", () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.read }) }) }),
    storage: { from: mocks.bucket },
  },
}));
const property = "00000000-0000-4000-8000-000000000010";
const task = { id: "00000000-0000-4000-8000-000000000100", property_id: property };
const issue = "00000000-0000-4000-8000-000000000800";
beforeEach(() => {
  vi.clearAllMocks();
  mocks.bucket.mockReturnValue({ upload: mocks.upload, createSignedUrl: mocks.signed });
  mocks.upload.mockResolvedValue({ error: null });
  mocks.signed.mockResolvedValue({
    data: { signedUrl: "https://example.test/private-photo" },
    error: null,
  });
});

it("keeps old operation rows readable before the new schema is present", () => {
  const row = operationSchema.parse({
    ...task,
    booking_id: issue,
    kind: "cleaning",
    title: "Städning",
    details: {},
    due_date: "2099-01-03",
    status: "pending",
    assigned_to: "",
    revision: 1,
    history: [],
  });
  expect(row.checklist).toEqual([]);
  expect(row.issues).toEqual([]);
});

it("treats a missing template table as an unavailable optional feature, without swallowing other errors", async () => {
  mocks.read.mockResolvedValueOnce({ data: null, error: { code: "PGRST205" } });
  expect((await fetchOperationChecklist(property)).available).toBe(false);
  mocks.read.mockResolvedValueOnce({ data: null, error: { code: "42501" } });
  await expect(fetchOperationChecklist(property)).rejects.toThrow("kunde inte hämtas");
});

it.each([
  { type: "image/svg+xml", size: 10 },
  { type: "text/html", size: 10 },
  { type: "image/jpeg", size: 0 },
  { type: "image/png", size: OPERATION_PHOTO_MAX_BYTES + 1 },
])("rejects an unsafe or oversized operation photo: %o", (file) => {
  expect(operationPhotoExtension(file)).toBeNull();
});

it("uploads only into the private operation/issue path, using the MIME type for the extension", async () => {
  const file = { type: "image/jpeg", size: 100, name: "untrusted.svg" } as File;
  expect(await uploadOperationIssuePhoto(task, issue, file)).toBe(
    `${property}/${task.id}/${issue}.jpg`,
  );
  expect(mocks.bucket).toHaveBeenCalledWith("operation-issue-photos");
  expect(mocks.upload).toHaveBeenCalledWith(`${property}/${task.id}/${issue}.jpg`, file, {
    contentType: "image/jpeg",
    upsert: false,
    cacheControl: "300",
  });
  expect(mocks.signed).not.toHaveBeenCalled();
});

it("reconciles an upload retry without overwriting an original and limits signed links to five minutes", async () => {
  mocks.upload.mockResolvedValueOnce({ error: { statusCode: "409" } });
  const path = `${property}/${task.id}/${issue}.jpg`;
  expect(
    await uploadOperationIssuePhoto(task, issue, { type: "image/jpeg", size: 100 } as File),
  ).toBe(path);
  expect(mocks.signed).toHaveBeenCalledWith(path, 60);
  await operationIssuePhotoUrl(path);
  expect(mocks.signed).toHaveBeenLastCalledWith(path, 300);
});
