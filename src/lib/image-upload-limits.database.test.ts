import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, describe, expect, it } from "vitest";
import {
  IMAGE_UPLOAD_ACCEPT,
  IMAGE_UPLOAD_EXTENSIONS,
  IMAGE_UPLOAD_MAX_BYTES,
  imageUploadExtension,
} from "./image-uploads";

const read = (path: string) =>
  readFileSync(new URL(`../../supabase/${path}`, import.meta.url), "utf8");
const migration = read("migrations/20261214150000_limit_image_uploads.sql");
const rollback = read("rollback/20261214150000_limit_image_uploads.rollback.sql");
const dbs: PGlite[] = [];
afterAll(async () => Promise.all(dbs.map((db) => db.close())));

async function withBuckets() {
  const db = new PGlite();
  dbs.push(db);
  await db.exec(`
    create schema storage;
    create table storage.buckets(id text primary key, name text not null, public boolean not null,
      file_size_limit bigint, allowed_mime_types text[]);
    insert into storage.buckets(id, name, public) values
      ('unit-images','unit-images',true), ('addon-images','addon-images',true), ('private-docs','private-docs',false);
  `);
  return db;
}
type Bucket = { id: string; file_size_limit: string | null; allowed_mime_types: string[] | null };
const buckets = async (db: PGlite) =>
  Object.fromEntries(
    (
      await db.query<Bucket>("select id, file_size_limit, allowed_mime_types from storage.buckets")
    ).rows.map((row) => [row.id, row]),
  );

describe("image bucket limits", () => {
  it("limits both public image buckets to the types and size the app accepts", async () => {
    const db = await withBuckets();
    await db.exec(migration);
    const rows = await buckets(db);
    for (const id of ["unit-images", "addon-images"]) {
      expect(Number(rows[id].file_size_limit)).toBe(IMAGE_UPLOAD_MAX_BYTES);
      expect(rows[id].allowed_mime_types).toEqual(Object.keys(IMAGE_UPLOAD_EXTENSIONS));
    }
    expect(rows["private-docs"]).toMatchObject({ file_size_limit: null, allowed_mime_types: null });
  });

  it("runs in a database without the storage schema", async () => {
    const db = new PGlite();
    dbs.push(db);
    await expect(db.exec(migration)).resolves.toBeDefined();
  });

  it("rolls back to no limits", async () => {
    const db = await withBuckets();
    await db.exec(migration);
    await db.exec(rollback);
    const rows = await buckets(db);
    expect(rows["unit-images"]).toMatchObject({ file_size_limit: null, allowed_mime_types: null });
  });
});

describe("imageUploadExtension", () => {
  it("names allowed images by their type, not their file name", () => {
    expect(imageUploadExtension({ type: "image/png", size: 1000 })).toBe("png");
    expect(imageUploadExtension({ type: "image/jpeg", size: IMAGE_UPLOAD_MAX_BYTES })).toBe("jpg");
  });

  it.each([
    { type: "image/svg+xml", size: 100 },
    { type: "text/html", size: 100 },
    { type: "image/gif", size: 100 },
    { type: "", size: 100 },
    { type: "image/webp", size: IMAGE_UPLOAD_MAX_BYTES + 1 },
  ])("refuses %o", (file) => {
    expect(imageUploadExtension(file)).toBeNull();
  });

  it("offers the same types in the file picker", () => {
    expect(IMAGE_UPLOAD_ACCEPT).toBe("image/jpeg,image/png,image/webp,image/avif");
  });
});
