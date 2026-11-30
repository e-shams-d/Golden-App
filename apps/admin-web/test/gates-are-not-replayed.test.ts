import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * No suite's result is replayed from turbo's cache. Every suite runs.
 *
 * Turbo hashes a task from its own package's files and the tasks it depends on. A suite that
 * reads a file from anywhere else is blind to that hash: a change confined to that file leaves
 * the task a cache hit, the log is replayed, the assertions are not evaluated, and the run is
 * green. Three packages' suites read outside what turbo hashes for them:
 * - this one reads the trader app's sources (`permission-refusal-is-not-a-retry`,
 *   `typed-amounts-are-folded`, `server-errors-are-translated`, `state-kinds-are-not-borrowed`
 *   and others), because each of those rules spans both apps;
 * - the trader app's reads this app's sources (`amounts-read-right-to-left`,
 *   `no-money-arithmetic`);
 * - `@gold/api-client`'s reads `tests/fixtures/api_error_envelopes.json` and document 21
 *   (`application-state`), and neither file is in any package.
 *
 * **Each was found by a sabotage that was applied and produced no failure.** F-38: after a
 * trader-only change, `turbo run test` exited 0 with
 * `@gold/admin-web:test: cache hit, replaying logs`, and `cache: false` went on that one task.
 * On 2026-11-29 the same kind of control replayed `@gold/trader-pwa:test` green after an
 * admin-only change, and `@gold/api-client:test` green after a change to document 21's list
 * of states. Run directly, each suite failed. A fresh CI checkout has no cache, so CI was never
 * wrong. The only run this misleads is the local one a person trusts before pushing.
 *
 * **So the line is on the generic `test` task, not on a list of packages.** A list is kept true
 * by memory, and memory had missed two of the three. Running every suite costs about three
 * seconds: a steady-state `turbo run test` took about 4 s with the replays and 7 s without.
 *
 * `turbo.json` is plain JSON and carries no comment, so the reason lives here, where the line
 * is defended by a test that fails when it is removed.
 *
 * Covers: F-38.
 */

const TURBO = join(import.meta.dirname, "..", "..", "..", "turbo.json");

/** A task that runs suites: `test`, `test:<kind>`, and either of them for a single package. */
function runsSuites(name: string): boolean {
  return /(^|#)test(:|$)/u.test(name);
}

describe("the tasks that run suites", () => {
  const config = JSON.parse(readFileSync(TURBO, "utf8")) as {
    tasks: Record<string, { cache?: boolean }>;
  };
  const suites = Object.keys(config.tasks).filter(runsSuites);

  it("are told apart from the other tasks by name", () => {
    const suiteNames = ["test", "test:a11y", "@gold/ui#test", "@gold/ui#test:platform"];
    const otherNames = ["typecheck", "lint", "build", "dev", "@gold/ui#typecheck", "attest"];
    expect(suiteNames.filter((name) => !runsSuites(name))).toEqual([]);
    expect(otherNames.filter(runsSuites)).toEqual([]);
  });

  it("include the three this repository has", () => {
    // Guard the guard: a name pattern that stopped matching would leave the next assertion
    // checking an empty list.
    expect(suites).toEqual(expect.arrayContaining(["test", "test:platform", "test:a11y"]));
  });

  it("are never served from the cache", () => {
    // This includes an entry for one package, such as `@gold/x#test`. That entry replaces the
    // generic one instead of merging with it, so without its own `cache: false` it turns the
    // cache back on for that package. Checked on 2026-11-29: an entry for `@gold/config` with
    // only `dependsOn` and `outputs` was a cache hit on its first run.
    expect(suites.filter((name) => config.tasks[name]?.cache !== false)).toEqual([]);
  });
});
