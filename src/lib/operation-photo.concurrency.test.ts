import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { operationWorkFixture } from "./test-support/operation-work-db";

// Reuse the repository's CI-only disposable PostgreSQL setup. PGlite has one
// connection and cannot prove that cleanup waits for an in-flight report.
const bin = process.env.STAYBOOST_POSTGRES_BIN;
const driver = process.env.STAYBOOST_POSTGRES_DRIVER;
const port = Number(process.env.STAYBOOST_OPERATION_POSTGRES_PORT ?? 5432);
const tcp = process.env.STAYBOOST_OPERATION_POSTGRES_TCP === "1";
type Sql = {
  unsafe: (
    sql: string,
    args: unknown[],
    options: { simple: boolean },
  ) => Promise<Record<string, unknown>[]>;
  end: (options: { timeout: number }) => Promise<void>;
};
const owner = "00000000-0000-4000-8000-000000000001";
const property = "00000000-0000-4000-8000-000000000010";
const unit = "00000000-0000-4000-8000-000000000030";
const booking = "00000000-0000-4000-8000-000000000100";
const issue = "00000000-0000-4000-8000-000000000800";
describe.skipIf(!bin || !driver)(
  "operation photo cleanup with independent PostgreSQL sessions",
  () => {
    let directory: string, task: string, path: string;
    let started = false;
    let postgres: (options: Record<string, unknown>) => Sql;
    let observer: Session, reporter: Session, cleanup: Session;
    const sessions: Session[] = [];
    class Session {
      sql: Sql;
      constructor(name: string) {
        this.sql = postgres({
          host: tcp ? "127.0.0.1" : directory,
          port,
          user: "postgres",
          database: "postgres",
          max: 1,
          prepare: false,
          connection: { application_name: name },
          onnotice: () => {},
        });
        sessions.push(this);
      }
      async query(sql: string) {
        return (await this.sql.unsafe(sql, [], { simple: true }))
          .map((row) => Object.values(row).join("|"))
          .join("\n");
      }
      async close() {
        await this.sql.end({ timeout: 0 });
      }
    }
    const identity = `set local role authenticated; select set_config('request.jwt.claim.sub','${owner}',true);`;
    const report = () =>
      `select change_stay_operation('${task}',1,'issue','${JSON.stringify({ issue_id: issue, description: "Lås", photo_path: path })}'::jsonb);`;
    async function waitForLock(name: string) {
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        if (
          (await observer.query(
            `select count(*) from pg_stat_activity where application_name='${name}' and wait_event_type='Lock'`,
          )) === "1"
        )
          return;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      throw new Error(`Expected ${name} to wait for the operation row`);
    }
    beforeAll(async () => {
      postgres = (await import(pathToFileURL(driver!).href)).default;
      directory = mkdtempSync(join(tmpdir(), "stayboost-operation-pg-"));
      execFileSync(
        join(bin!, "initdb"),
        ["-D", join(directory, "data"), "-U", "postgres", "-A", "trust", "--no-locale"],
        { stdio: "pipe" },
      );
      try {
        execFileSync(
          join(bin!, "pg_ctl"),
          [
            "-D",
            join(directory, "data"),
            "-l",
            join(directory, "postgres.log"),
            "-o",
            `-c listen_addresses='${tcp ? "127.0.0.1" : ""}' -c unix_socket_directories='${tcp ? "" : directory}' -c port=${port}`,
            "-w",
            "start",
          ],
          { stdio: "pipe" },
        );
        started = true;
      } catch (error) {
        throw new Error(
          `Local PostgreSQL could not start: ${readFileSync(join(directory, "postgres.log"), "utf8")}`,
          { cause: error },
        );
      }
      observer = new Session("operation_observer");
      await observer.query(operationWorkFixture);
      for (const name of [
        "20260907162510_stay_operations_and_guest_fulfillment.sql",
        "20260929191426_addon_delivery_schedule.sql",
        "20261214220000_operation_checklists_and_photos.sql",
      ]) {
        await observer.query(
          readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), "utf8"),
        );
      }
      await observer.query(
        `insert into properties values('${property}','${owner}'); insert into units values('${unit}','${property}','Stuga'); insert into bookings values('${booking}','${property}','${unit}','Gäst','2099-01-01','2099-01-03','confirmed','checked_out','paid');`,
      );
      await observer.query(
        `begin; ${identity} select stay_operations_board('${property}','2099-01-01','2099-01-30'); commit;`,
      );
      task = await observer.query("select id from stay_operations where kind='cleaning'");
      path = `${property}/${task}/${issue}.jpg`;
    }, 60000);
    beforeEach(async () => {
      await observer.query(
        `update stay_operations set issues='[]',history='[]',revision=1; truncate storage.objects; insert into storage.objects(bucket_id,name) values('operation-issue-photos','${path}');`,
      );
      reporter = new Session("operation_reporter");
      cleanup = new Session("operation_cleanup");
    });
    afterEach(async () => {
      await Promise.all([reporter?.close(), cleanup?.close()]);
    });
    afterAll(async () => {
      await Promise.all(sessions.map((session) => session.close()));
      if (directory) {
        try {
          if (started)
            execFileSync(
              join(bin!, "pg_ctl"),
              ["-D", join(directory, "data"), "-m", "immediate", "-w", "stop"],
              { stdio: "pipe" },
            );
        } finally {
          rmSync(directory, { recursive: true, force: true });
        }
      }
    });
    it("retains a photo when its report commits while cleanup waits", async () => {
      await reporter.query(`begin; ${identity} ${report()}`);
      const deletion = cleanup.query(
        `begin; ${identity} delete from storage.objects where name='${path}'; commit;`,
      );
      await waitForLock("operation_cleanup");
      await reporter.query("commit");
      await deletion;
      expect(await observer.query("select count(*) from storage.objects")).toBe("1");
      expect(await observer.query("select jsonb_array_length(issues) from stay_operations")).toBe(
        "1",
      );
    });
    it("rejects attachment if orphan cleanup commits before the waiting report", async () => {
      await cleanup.query(`begin; ${identity} delete from storage.objects where name='${path}';`);
      const result = reporter.query(`begin; ${identity} ${report()}`).then(
        () => "accepted",
        (error: Error) => error.message,
      );
      await waitForLock("operation_reporter");
      await cleanup.query("commit");
      expect(await result).toContain("Bilden tillhör inte");
      expect(await observer.query("select count(*) from storage.objects")).toBe("0");
      expect(await observer.query("select jsonb_array_length(issues) from stay_operations")).toBe(
        "0",
      );
    });
  },
);
