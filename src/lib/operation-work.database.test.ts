import { PGlite } from "@electric-sql/pglite";
import { operationWorkFixture } from "./test-support/operation-work-db";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const owner = id(1),
  other = id(2),
  property = id(10),
  foreignProperty = id(20),
  unit = id(30),
  secondUnit = id(31),
  booking = id(100);
const step = { id: id(500), label: "Kontrollera låset" };
const read = (file: string) =>
  readFileSync(new URL(`../../supabase/${file}`, import.meta.url), "utf8");
let db: PGlite;
let migrationEvidence: {
  before: unknown;
  after: unknown;
  bookingBefore: unknown;
  bookingAfter: unknown;
};
async function asUser(user: string, role = "authenticated") {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
  await db.exec(`set role ${role}`);
}
async function scalar<T = Record<string, unknown>>(sql: string, args: unknown[] = []): Promise<T> {
  return Object.values((await db.query<Record<string, T>>(sql, args)).rows[0])[0];
}
type Operation = {
  id: string;
  revision: number;
  status: string;
  checklist: { id: string; label: string; checked: boolean }[];
  checklist_template_revision: number;
  issues: Record<string, unknown>[];
  history: Record<string, unknown>[];
  details: Record<string, unknown>;
};
const board = () =>
  scalar<Operation[]>("select stay_operations_board($1,'2099-01-01','2099-01-30')", [property]);
const save = (items = [step], revision = 0, prop = property) =>
  scalar<{ revision: number }>("select save_stay_operation_checklist_template($1,$2,$3)", [
    prop,
    revision,
    JSON.stringify(items),
  ]);
const change = (task: Operation, action: string, data: Record<string, unknown>) =>
  scalar<Operation>("select change_stay_operation($1,$2,$3,$4)", [
    task.id,
    task.revision,
    action,
    JSON.stringify(data),
  ]);
const photoPath = (operation: Operation, issue = id(800), prop = property) =>
  `${prop}/${operation.id}/${issue}.jpg`;
const upload = (path: string) =>
  db.query(
    "insert into storage.objects(bucket_id,name) values('operation-issue-photos',$1) returning name",
    [path],
  );

beforeAll(async () => {
  db = new PGlite();
  await db.exec(operationWorkFixture);
  await db.exec(read("migrations/20260907162510_stay_operations_and_guest_fulfillment.sql"));
  await db.exec(read("migrations/20260929191426_addon_delivery_schedule.sql"));
  await db.query("insert into properties values($1,$2)", [property, owner]);
  await db.query("insert into units values($1,$2,'Tidigare boende')", [unit, property]);
  await db.query(
    "insert into bookings values($1,$2,$3,'Tidigare gäst','2099-01-01','2099-01-03','confirmed','checked_out','paid')",
    [booking, property, unit],
  );
  await asUser(owner);
  let historical = (await board())[0];
  historical = await change(historical, "status", {
    status: "in_progress",
    note: "Historiskt arbete",
  });
  historical = await change(historical, "status", { status: "done", note: "Historiskt klart" });
  const bookingBefore = await scalar("select to_jsonb(b) from bookings b where id=$1", [booking]);
  await db.exec("reset role");
  await db.exec(read("migrations/20261214220000_operation_checklists_and_photos.sql"));
  await asUser(owner);
  const after = await scalar(
    "select to_jsonb(o)-'checklist'-'issues'-'checklist_template_revision' from stay_operations o where id=$1",
    [historical.id],
  );
  migrationEvidence = {
    before: historical,
    after,
    bookingBefore,
    bookingAfter: await scalar("select to_jsonb(b) from bookings b where id=$1", [booking]),
  };
}, 30000);
beforeEach(async () => {
  await db.exec("reset role;truncate properties cascade;truncate storage.objects;");
  await db.query("insert into properties values($1,$2),($3,$4)", [
    property,
    owner,
    foreignProperty,
    other,
  ]);
  await db.query(
    "insert into units values($1,$2,'Stuga A'),($3,$2,'Stuga B'),($4,$5,'Annat boende')",
    [unit, property, secondUnit, id(40), foreignProperty],
  );
  await db.query(
    "insert into bookings values($1,$2,$3,'Gäst','2099-01-01','2099-01-03','confirmed','checked_out','paid')",
    [booking, property, unit],
  );
  await asUser(owner);
});
afterAll(async () => {
  await db.close();
});

it("does not rewrite completed operations or bookings when the migration is applied", () => {
  expect(migrationEvidence.after).toEqual(migrationEvidence.before);
  expect(migrationEvidence.bookingAfter).toEqual(migrationEvidence.bookingBefore);
});

it("keeps property templates owner-only, validates points and rejects stale saves", async () => {
  await expect(save([{ ...step, label: " " }])).rejects.toThrow();
  await expect(save([step, step])).rejects.toThrow();
  expect((await save()).revision).toBe(1);
  await expect(save()).rejects.toThrow("ändrats");
  await asUser(other);
  expect((await db.query("select * from stay_operation_checklist_templates")).rows).toEqual([]);
  await expect(save()).rejects.toThrow("saknas");
  await asUser("", "anon");
  await expect(save()).rejects.toThrow("permission denied");
});

it("snapshots templates for new tasks without rewriting existing tasks or bookings", async () => {
  const before = await scalar("select to_jsonb(b) from bookings b where id=$1", [booking]);
  await save();
  const original = (await board())[0];
  expect(original.checklist).toEqual([{ ...step, checked: false }]);
  expect(original.checklist_template_revision).toBe(1);
  await save([{ ...step, label: "Ny instruktion" }], 1);
  expect((await board())[0].checklist).toEqual(original.checklist);
  await db.exec("reset role");
  await db.query(
    "insert into bookings select $1,property_id,unit_id,'Nästa gäst','2099-01-04','2099-01-06',status,stay_status,payment_status from bookings where id=$2",
    [id(101), booking],
  );
  await asUser(owner);
  const current = await board();
  expect(current.find((row) => row.id !== original.id)?.checklist).toEqual([
    { ...step, label: "Ny instruktion", checked: false },
  ]);
  expect(await scalar("select to_jsonb(b) from bookings b where id=$1", [booking])).toEqual(before);
});

it("attaches a template to an older open task only after an explicit action", async () => {
  let task = (await board())[0];
  await save();
  expect((await board())[0].checklist).toEqual([]);
  task = await change(task, "attach_checklist", {});
  expect(task.checklist).toEqual([{ ...step, checked: false }]);
  await expect(change(task, "attach_checklist", {})).rejects.toThrow("redan");
});

it("uses the existing revision and status transition, gates completion and resets the checklist with history", async () => {
  await save();
  let task = (await board())[0];
  const stale = task;
  task = await change(task, "status", { status: "in_progress", note: "Påbörjar" });
  await expect(change(stale, "checklist", { item_id: step.id, checked: true })).rejects.toThrow(
    "ändrats",
  );
  await expect(change(task, "checklist", { item_id: id(999), checked: true })).rejects.toThrow(
    "saknas",
  );
  await expect(change(task, "checklist", { item_id: step.id, checked: "true" })).rejects.toThrow();
  await expect(change(task, "status", { status: "done", note: "Klar" })).rejects.toThrow(
    "checklistans",
  );
  await asUser(other);
  await expect(change(task, "checklist", { item_id: step.id, checked: true })).rejects.toThrow(
    "saknas",
  );
  await asUser(owner);
  await expect(
    db.query("update stay_operations set checklist='[]' where id=$1", [task.id]),
  ).rejects.toThrow("permission denied");
  task = await change(task, "checklist", { item_id: step.id, checked: true });
  task = await change(task, "status", { status: "done", note: "Klar" });
  expect(task.status).toBe("done");
  await expect(change(task, "checklist", { item_id: step.id, checked: false })).rejects.toThrow(
    "Öppna",
  );
  task = await change(task, "reset", { note: "Kontrollerar igen" });
  expect(task.checklist).toEqual([{ ...step, checked: false }]);
  expect(task.history.at(-1)?.previous_checklist).toMatchObject([{ checked: true }]);
  expect(task.status).toBe("pending");
});

it("binds private photos to the property, task and issue, protects originals and reconciles a retried report", async () => {
  const task = (await board())[0];
  const path = photoPath(task);
  await expect(upload(photoPath(task, id(800), foreignProperty))).rejects.toThrow();
  await expect(upload(`${property}/${task.id}/${id(800)}.svg`)).rejects.toThrow();
  await upload(path);
  await expect(
    change(task, "issue", { issue_id: id(801), description: "Skada", photo_path: path }),
  ).rejects.toThrow("Bilden");
  const data = { issue_id: id(800), description: "Trasigt lås", photo_path: path };
  const saved = await change(task, "issue", data);
  expect(saved.issues).toHaveLength(1);
  expect(saved.issues[0]).toMatchObject({
    description: "Trasigt lås",
    photo_path: path,
    unit_id: unit,
    unit_name: "Stuga A",
  });
  expect((await change(task, "issue", data)).revision).toBe(saved.revision);
  await expect(change(task, "issue", { ...data, description: "Annan text" })).rejects.toThrow(
    "redan",
  );
  expect(
    (await db.query("delete from storage.objects where name=$1 returning name", [path])).rows,
  ).toEqual([]);
  expect(
    (
      await db.query("update storage.objects set name='overwritten' where name=$1 returning name", [
        path,
      ])
    ).rows,
  ).toEqual([]);
  const orphan = photoPath(task, id(802));
  await upload(orphan);
  expect(
    (await db.query("delete from storage.objects where name=$1 returning name", [orphan])).rows,
  ).toEqual([{ name: orphan }]);
  await asUser(other);
  expect((await db.query("select * from storage.objects")).rows).toEqual([]);
  await expect(upload(path)).rejects.toThrow();
  await asUser("", "anon");
  await expect(db.query("select * from storage.objects")).rejects.toThrow();
  await db.exec("reset role");
  expect(
    (
      await db.query(
        "select public,file_size_limit::int,allowed_mime_types from storage.buckets where id='operation-issue-photos'",
      )
    ).rows,
  ).toEqual([
    {
      public: false,
      file_size_limit: 6291456,
      allowed_mime_types: ["image/jpeg", "image/png", "image/webp", "image/avif"],
    },
  ]);
});

it("requires review after a booking move, preserves the old photo context and blocks cancelled bookings", async () => {
  await save();
  let task = (await board())[0];
  const path = photoPath(task);
  await upload(path);
  task = await change(task, "issue", { issue_id: id(800), description: "Lås", photo_path: path });
  task = await change(task, "checklist", { item_id: step.id, checked: true });
  await db.exec("reset role");
  await db.query("update bookings set unit_id=$1 where id=$2", [secondUnit, booking]);
  await asUser(owner);
  await expect(change(task, "checklist", { item_id: step.id, checked: false })).rejects.toThrow(
    "ändrats",
  );
  await expect(upload(photoPath(task, id(801)))).rejects.toThrow();
  task = await change(task, "reset", { note: "Flyttad bokning kontrollerad" });
  expect(task.checklist[0].checked).toBe(false);
  expect(task.issues[0].unit_id).toBe(unit);
  expect((await db.query("select name from storage.objects")).rows).toEqual([{ name: path }]);
  await db.exec("reset role");
  await db.query("update bookings set status='cancelled' where id=$1", [booking]);
  await asUser(owner);
  await expect(
    change(task, "issue", { issue_id: id(801), description: "Efter avbokning" }),
  ).rejects.toThrow("avbokad");
  expect((await board())[0].issues).toEqual(task.issues);
});

it("keeps add-on deliveries on the existing flow without attaching cleaning work", async () => {
  await save();
  await db.exec("reset role");
  await db.query(
    "insert into addons(id,property_id,name,price_type) values($1,$2,'Ved','per_booking')",
    [id(50), property],
  );
  await db.query("insert into booking_addons values($1,$2,2,100)", [booking, id(50)]);
  await asUser(owner);
  let task = (await board()).find((row) => row.details.addon_id === id(50))!;
  expect(task.checklist).toEqual([]);
  await expect(change(task, "attach_checklist", {})).rejects.toThrow("bara städuppgifter");
  task = await change(task, "status", { status: "in_progress", note: "Packar" });
  task = await change(task, "status", { status: "done", note: "Levererat" });
  expect(task.status).toBe("done");
  expect(task.details).toMatchObject({ quantity: 2, unit_price: 100 });
});

it("can roll back new writes while retaining recorded photos, checklist history and bookings", async () => {
  await save();
  let task = (await board())[0];
  const path = photoPath(task);
  await upload(path);
  task = await change(task, "issue", {
    issue_id: id(800),
    description: "Bevara avvikelsen",
    photo_path: path,
  });
  const before = await scalar("select to_jsonb(b) from bookings b where id=$1", [booking]);
  await db.exec("reset role");
  await db.exec(read("rollback/20261214220000_operation_checklists_and_photos.rollback.sql"));
  await asUser(owner);
  await expect(save([], 1)).rejects.toThrow("permission denied");
  await expect(upload(photoPath(task, id(801)))).rejects.toThrow();
  expect((await board())[0].issues).toEqual(task.issues);
  expect((await db.query("select name from storage.objects")).rows).toEqual([{ name: path }]);
  expect(await scalar("select to_jsonb(b) from bookings b where id=$1", [booking])).toEqual(before);
});
