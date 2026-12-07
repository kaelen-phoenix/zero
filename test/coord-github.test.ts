import { Octokit } from "@octokit/rest";
import { describe, expect, it } from "vitest";
import { githubCoord } from "../src/coord/github.js";
import { claimJob, CoordConflict, heartbeat, listMachines, probeCoord, releaseJob, stillHolds } from "../src/coord/protocol.js";

/**
 * A real Octokit over a fake fetch that keeps git refs and commits like GitHub's git data API,
 * with its validation: an empty tree is refused (422 Invalid tree info) and so is a commit on a
 * tree it does not hold. `failTrees` makes that many tree creations answer 502 first.
 */
function fakeGithub(opts: { failTrees?: number } = {}) {
  const paths: string[] = [];
  const refs = new Map<string, string>();
  const commits = new Map<string, { message: string; parents: string[]; tree: string }>();
  const trees = new Set<string>(["7".repeat(40)]);
  const treeBodies: unknown[] = [];
  let createdTrees = 0;
  let failTrees = opts.failTrees ?? 0;
  let n = 0;
  const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const descends = (sha: string, from: string): boolean => sha === from || (commits.get(sha)?.parents ?? []).some((p) => descends(p, from));
  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const method = (init?.method ?? "GET").toUpperCase();
    const path = decodeURIComponent(url.pathname);
    paths.push(`${method} ${path}`);
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const base = "/repos/me/zero-coord/git";
    if (method === "POST" && path === `${base}/trees`) {
      treeBodies.push(body.tree);
      if (failTrees > 0) {
        failTrees--;
        return json(502, { message: "Bad Gateway" });
      }
      if (!Array.isArray(body.tree) || body.tree.length === 0) return json(422, { message: "Invalid tree info" });
      const sha = `${++n}`.padStart(40, "e");
      trees.add(sha);
      createdTrees++;
      return json(201, { sha });
    }
    if (method === "POST" && path === `${base}/commits`) {
      if (!trees.has(body.tree)) return json(422, { message: "Tree SHA does not exist" });
      const sha = (++n).toString(16).padStart(40, "0");
      commits.set(sha, { message: body.message, parents: body.parents, tree: body.tree });
      return json(201, { sha });
    }
    if (method === "GET" && path.startsWith(`${base}/commits/`)) {
      const c = commits.get(path.slice(`${base}/commits/`.length));
      return c ? json(200, { message: c.message }) : json(404, { message: "Not Found" });
    }
    if (method === "POST" && path === `${base}/refs`) {
      if (refs.has(body.ref)) return json(422, { message: "Reference already exists" });
      refs.set(body.ref, body.sha);
      return json(201, { ref: body.ref, object: { sha: body.sha } });
    }
    if (method === "GET" && path.startsWith(`${base}/matching-refs/`)) {
      const prefix = `refs/${path.slice(`${base}/matching-refs/`.length)}`;
      return json(200, [...refs].filter(([r]) => r.startsWith(prefix)).map(([ref, sha]) => ({ ref, object: { sha } })));
    }
    if (path.startsWith(`${base}/ref/`) || path.startsWith(`${base}/refs/`)) {
      const ref = `refs/${path.replace(/^.*?\/git\/refs?\//, "")}`;
      const tip = refs.get(ref);
      if (method === "GET") return tip ? json(200, { ref, object: { sha: tip } }) : json(404, { message: "Not Found" });
      if (method === "PATCH") {
        if (!tip) return json(422, { message: "Reference does not exist" });
        if (!body.force && !descends(body.sha, tip)) return json(422, { message: "Update is not a fast forward" });
        refs.set(ref, body.sha);
        return json(200, { ref, object: { sha: body.sha } });
      }
      if (method === "DELETE") {
        if (!tip) return json(422, { message: "Reference does not exist" });
        refs.delete(ref);
        return new Response(null, { status: 204 });
      }
    }
    return json(404, { message: `unexpected ${method} ${path}` });
  };
  const octokit = new Octokit({ request: { fetch } });
  const seed = (ref: string, message: string): string => {
    const sha = "c".repeat(40);
    commits.set(sha, { message, parents: [], tree: "7".repeat(40) });
    refs.set(ref, sha);
    return sha;
  };
  return { octokit, paths, refs, commits, trees, treeBodies, seed, createdTrees: () => createdTrees };
}

const A = { id: "id-a", name: "pc-vieja" };
const B = { id: "id-b", name: "notebook" };
const caps = { platform: "linux" as const, box: true, engines: ["claude"] };
const t0 = new Date("2026-11-15T12:00:00Z");

describe("githubCoord", () => {
  it("maps an existing ref to CoordConflict", async () => {
    const octokit = {
      git: {
        createTree: async () => ({ data: { sha: "tree" } }),
        createCommit: async () => ({ data: { sha: "c1" } }),
        createRef: async () => {
          throw Object.assign(new Error("Reference already exists"), { status: 422 });
        },
      },
    } as unknown as Octokit;
    await expect(githubCoord(octokit, "me/zero-coord").create("claims/job1", "{}")).rejects.toBeInstanceOf(CoordConflict);
  });

  it("maps a move that is not a fast-forward to CoordConflict", async () => {
    const { octokit } = fakeGithub();
    const api = githubCoord(octokit, "me/zero-coord");
    const first = await api.create("claims/job1", "1");
    await api.update("claims/job1", "2", first);
    await expect(api.update("claims/job1", "3", first)).rejects.toBeInstanceOf(CoordConflict);
    expect((await api.read("claims/job1"))?.data).toBe("2");
  });

  it("keeps records under refs/heads/zero-coord/ and never calls Actions", async () => {
    const { octokit, paths, refs } = fakeGithub();
    const api = githubCoord(octokit, "me/zero-coord");
    expect(await claimJob(api, "job1", A, t0)).toEqual({ claimed: true });
    expect(await claimJob(api, "job1", B, t0)).toEqual({ claimed: false, holder: expect.objectContaining({ machine: A.id }) });
    await heartbeat(api, A, caps, ["job1"], t0);
    await heartbeat(api, A, caps, ["job1"], new Date(t0.getTime() + 60_000));
    await heartbeat(api, B, caps, [], t0);
    expect((await listMachines(api, new Date(t0.getTime() + 60_000))).map((m) => [m.name, m.alive])).toEqual([
      ["notebook", true],
      ["pc-vieja", true],
    ]);
    const later = new Date(t0.getTime() + 20 * 60_000);
    expect(await claimJob(api, "job1", B, later, 10)).toEqual({ claimed: true, takenFrom: expect.objectContaining({ machine: A.id }) });
    expect(await stillHolds(api, "job1", A.id)).toBe(false);
    expect(await releaseJob(api, "job1", A, "stopped", later)).toBe(false);
    expect(await releaseJob(api, "job1", B, "delivered", later)).toBe(true);
    expect([...refs.keys()].sort()).toEqual(["refs/heads/zero-coord/claims/job1", "refs/heads/zero-coord/machines/id-a", "refs/heads/zero-coord/machines/id-b"]);
    expect(JSON.parse((await api.read("claims/job1"))!.data)).toMatchObject({ machine: B.id, released: true, status: "delivered" });
    expect(await probeCoord(api, "id-b-1")).toEqual({ ok: true });
    expect([...refs.keys()].some((k) => k.includes("/probe/"))).toBe(false);
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.some((p) => p.includes("/actions/"))).toBe(false);
  });

  it("writes every record on a non-empty tree created once", async () => {
    const fake = fakeGithub();
    const api = githubCoord(fake.octokit, "me/zero-coord");
    const first = await api.create("claims/job1", "1");
    await api.update("claims/job1", "2", first);
    await api.write("machines/id-a", "m1");
    await api.write("machines/id-a", "m2");
    await api.create("queue/job2", "q");
    expect(fake.createdTrees()).toBe(1);
    expect(fake.treeBodies.every((t) => Array.isArray(t) && t.length > 0)).toBe(true);
    expect(fake.commits.size).toBe(5);
    expect([...fake.commits.values()].every((c) => fake.trees.has(c.tree))).toBe(true);
    expect((await api.read("machines/id-a"))?.data).toBe("m2");
  });

  it("runs the protocol against a GitHub that refuses empty trees", async () => {
    const fake = fakeGithub();
    const api = githubCoord(fake.octokit, "me/zero-coord");
    expect(await claimJob(api, "job1", A, t0)).toEqual({ claimed: true });
    await heartbeat(api, A, caps, ["job1"], t0);
    expect(await releaseJob(api, "job1", A, "delivered", t0)).toBe(true);
    expect(await probeCoord(api, "id-a-1")).toEqual({ ok: true });
    expect(fake.treeBodies.some((t) => Array.isArray(t) && t.length === 0)).toBe(false);
    expect(fake.paths.some((p) => p.includes("/actions/"))).toBe(false);
  });

  it("creates the tree again after a failed attempt", async () => {
    const fake = fakeGithub({ failTrees: 1 });
    const api = githubCoord(fake.octokit, "me/zero-coord");
    await expect(api.create("claims/job1", "1")).rejects.toMatchObject({ status: 502 });
    expect(fake.refs.size).toBe(0);
    await api.create("claims/job1", "1");
    expect((await api.read("claims/job1"))?.data).toBe("1");
    expect(fake.createdTrees()).toBe(1);
  });

  it("reads and fast-forwards a record whose commit is on another tree", async () => {
    const fake = fakeGithub();
    const claim = JSON.stringify({ job: "job1", machine: A.id, name: A.name, at: t0.toISOString() });
    const old = fake.seed("refs/heads/zero-coord/claims/job1", claim);
    const api = githubCoord(fake.octokit, "me/zero-coord");
    expect(await api.read("claims/job1")).toEqual({ name: "claims/job1", sha: old, data: claim });
    expect(await stillHolds(api, "job1", A.id)).toBe(true);
    const next = await api.update("claims/job1", "2", old);
    expect(fake.refs.get("refs/heads/zero-coord/claims/job1")).toBe(next);
    expect(fake.commits.get(next)?.parents).toEqual([old]);
    await expect(api.update("claims/job1", "3", old)).rejects.toBeInstanceOf(CoordConflict);
    expect((await api.read("claims/job1"))?.data).toBe("2");
  });

  it("refuses a repository not shaped owner/name", () => {
    expect(() => githubCoord(fakeGithub().octokit, "zero-coord")).toThrow();
  });
});
