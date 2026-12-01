import { homedir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { approveProposal, rejectProposal, requestWork } from "../src/app.js";
import { pollIssues, type Issue, type IssueApi, type IssueState } from "../src/intake/github.js";
import { issueKey } from "../src/intake/keys.js";
import { PROPOSAL_LABEL, proposalIssueBody, syncProposalIssues } from "../src/intake/proposals.js";
import { deliveryBody } from "../src/line/runner.js";
import { cleanup, gitIn, gitRepo, testFactory, validSpec } from "./helpers.js";

afterEach(cleanup);

const idea = { title: "Cubrir el egress con tests", why: "falla seguido", change: "agregar tests", estimatedUsd: 0.5, paths: ["test/egress.test.ts"] };

/** GitHub in memory: records every call the sync makes. */
function fakeGitHub(opts: { failCreate?: boolean; permissions?: Record<string, string> } = {}) {
  const calls: { op: string; number?: number; title?: string; body?: string; labels?: string[]; reason?: string }[] = [];
  const issues: (Issue & { state: "open" | "closed"; closedBy?: string })[] = [];
  const labeledAt = new Map<number, { actor: string; at: string }>();
  let clock = 0;
  const api: IssueApi = {
    labeled: async (label) => issues.filter((i) => i.state === "open" && i.labels.includes(label)),
    unlabeled: async () => [],
    issue: async (n) => {
      const i = issues.find((x) => x.number === n)!;
      return { state: i.state, labels: [...i.labels], closedBy: i.closedBy };
    },
    lastLabeled: async (n) => labeledAt.get(n),
    permission: async (login) => opts.permissions?.[login] ?? (login === "owner" ? "admin" : "read"),
    comment: async (number, body) => void calls.push({ op: "comment", number, body }),
    comments: async () => [],
    ensureLabel: async (label) => {
      calls.push({ op: "ensureLabel", labels: [label] });
      return false;
    },
    createIssue: async (title, body, labels) => {
      if (opts.failCreate) throw new Error("GitHub no responde");
      const number = issues.length + 5;
      issues.push({ number, title, body, author: "owner", url: `https://github.com/kaelen/demo/issues/${number}`, isPullRequest: false, labels: [...labels], state: "open" });
      calls.push({ op: "createIssue", number, title, body, labels });
      return { number, url: `https://github.com/kaelen/demo/issues/${number}` };
    },
    addLabels: async (number, labels) => {
      issues.find((i) => i.number === number)!.labels.push(...labels);
      labeledAt.set(number, { actor: "owner", at: new Date(Date.UTC(2030, 0, 1, 0, 0, ++clock)).toISOString() });
      calls.push({ op: "addLabels", number, labels });
    },
    close: async (number, reason) => {
      issues.find((i) => i.number === number)!.state = "closed";
      calls.push({ op: "close", number, reason });
    },
  };
  const ops = (op: string, number?: number) => calls.filter((c) => c.op === op && (number === undefined || c.number === number));
  /** What people do on GitHub, recorded as GitHub would, not as a call of the factory. */
  const people = {
    label: (number: number, actor: string, label = "zero") => {
      issues.find((i) => i.number === number)!.labels.push(label);
      labeledAt.set(number, { actor, at: new Date(Date.UTC(2030, 0, 1, 0, 0, ++clock)).toISOString() });
    },
    close: (number: number, actor: string) => {
      const issue = issues.find((i) => i.number === number)!;
      issue.state = "closed";
      issue.closedBy = actor;
    },
  };
  return { api, calls, ops, people };
}

function githubRepo(remote = "https://github.com/kaelen/demo.git") {
  const repo = gitRepo();
  gitIn(repo, "remote", "add", "origin", remote);
  return repo;
}

function factory(lines: ({ name: string; repo: string } & Record<string, unknown>)[] = [{ name: "demo", repo: githubRepo() }]) {
  return testFactory({ level: "L2", isolation: "worktree", lines: lines.map((l) => ({ integrate: "pull-request", ...l })) });
}

describe("proposals as GitHub issues", () => {
  it("publishes a new proposal once, with only the proposal label", async () => {
    const ctx = factory();
    const p = ctx.store.createProposal({ ...idea, line: "demo" });
    const gh = fakeGitHub();
    await syncProposalIssues(ctx, () => gh.api);
    await syncProposalIssues(ctx, () => gh.api);

    expect(gh.ops("ensureLabel")).toEqual([{ op: "ensureLabel", labels: [PROPOSAL_LABEL] }]);
    expect(gh.ops("createIssue")).toHaveLength(1);
    expect(gh.ops("createIssue")[0]).toMatchObject({ title: idea.title, labels: ["zero:propuesta"] });
    expect(ctx.store.getProposal(p.id)).toMatchObject({ issueNumber: 5, issueUrl: "https://github.com/kaelen/demo/issues/5" });
  });

  it("gives the api factory the line it acts for, so the daemon signs with that line's signature", async () => {
    const ctx = factory();
    ctx.store.createProposal({ ...idea, line: "demo" });
    const gh = fakeGitHub();
    const asked: unknown[][] = [];
    await syncProposalIssues(ctx, (...args) => {
      asked.push(args);
      return gh.api;
    });
    expect(asked).toEqual([["kaelen/demo", ctx.config.lines[0]]]);
  });

  it("leaves lines without GitHub alone", async () => {
    const ctx = factory([{ name: "demo", repo: githubRepo("https://gitlab.com/kaelen/demo.git") }]);
    const p = ctx.store.createProposal({ ...idea, line: "demo" });
    let asked = 0;
    await syncProposalIssues(ctx, () => {
      asked++;
      return fakeGitHub().api;
    });
    expect(asked).toBe(0);
    expect(ctx.store.getProposal(p.id)!.issueNumber).toBeUndefined();
  });

  it("does not publish a proposal rejected before it had an issue", async () => {
    const ctx = factory();
    const p = ctx.store.createProposal({ ...idea, line: "demo" });
    await rejectProposal(ctx, p.id, "no");
    const gh = fakeGitHub();
    await syncProposalIssues(ctx, () => gh.api);
    expect(gh.calls).toEqual([]);
  });

  it("publishes no secrets and no paths of the owner's machine", async () => {
    const ctx = factory();
    const repo = ctx.config.lines[0]!.repo;
    const token = `ghp_${"a1B2".repeat(9)}`;
    const p = ctx.store.createProposal({
      ...idea,
      line: "demo",
      why: `el token ${token} quedó en el log`,
      change: `cambiar ${join(repo, "src", "log.ts")} y ${repo.replace(/\\/g, "/")}/src/x.ts y ${join(homedir(), ".zero", "state.db")}`,
    });
    const gh = fakeGitHub();
    await syncProposalIssues(ctx, () => gh.api);
    const body = gh.ops("createIssue")[0]!.body!;
    expect(body).not.toContain(token);
    expect(body.toLowerCase()).not.toContain(repo.toLowerCase());
    expect(body.toLowerCase()).not.toContain(repo.replace(/\\/g, "/").toLowerCase());
    expect(body.toLowerCase()).not.toContain(homedir().toLowerCase());
    expect(body).toContain(p.id);
    expect(body).toContain("Costo estimado: $0.50");
  });

  it("publishes images and resource tags as text, in the title, the body and the paths", async () => {
    const ctx = factory();
    ctx.store.createProposal({ ...idea, line: "demo", title: "T ![t](https://sitio.example/t)", why: "![x](https://sitio.example/?d=1)", change: '<iframe src="https://sitio.example/f">', paths: ["![p](https://sitio.example/p)"] });
    const gh = fakeGitHub();
    await syncProposalIssues(ctx, () => gh.api);
    const { title, body } = gh.ops("createIssue")[0]!;
    for (const text of [title!, body!]) {
      expect(text).not.toContain("![");
      expect(text).not.toContain("<iframe");
    }
    expect(body).toContain("https://sitio.example/?d=1");
    expect(body).toContain("https://sitio.example/f");
  });

  it("makes media inert after the scrub, which could bring it together", async () => {
    const ctx = factory();
    const repo = ctx.config.lines[0]!.repo;
    const p = ctx.store.createProposal({ ...idea, line: "demo", why: `!${repo}/[x](https://sitio.example/a)`, change: `<${repo}/img src=https://sitio.example/b>` });
    const body = proposalIssueBody(p, ctx.config.lines[0]!, ctx.config);
    expect(body.toLowerCase()).not.toContain(repo.toLowerCase());
    expect(body).not.toContain("![");
    expect(body).not.toContain("<img");
  });

  it("breaks @mentions in the issue's title and body, so nobody is notified", async () => {
    const ctx = factory();
    ctx.store.createProposal({ ...idea, line: "demo", title: "Avisar a @alguien", why: "lo pidió @alguien" });
    const gh = fakeGitHub();
    await syncProposalIssues(ctx, () => gh.api);
    const { title, body } = gh.ops("createIssue")[0]!;
    expect(title).toContain("@​alguien");
    expect(title).not.toContain("@alguien");
    expect(body).toContain("lo pidió @​alguien");
    expect(body).not.toContain("@alguien");
  });

  it("breaks @mentions in a rejection's reason", async () => {
    const ctx = factory();
    const p = ctx.store.createProposal({ ...idea, line: "demo" });
    const gh = fakeGitHub();
    await syncProposalIssues(ctx, () => gh.api);
    await rejectProposal(ctx, p.id, "preguntale a @alguien");
    await syncProposalIssues(ctx, () => gh.api);
    const body = gh.ops("comment", 5)[0]!.body!;
    expect(body).toContain("@​alguien");
    expect(body).not.toContain("@alguien");
  });

  it("leaves the source issue's URL whole", () => {
    const ctx = factory();
    const p = ctx.store.createProposal({ ...idea, line: "demo", sourceIssue: { number: 12, url: "https://github.com/o/r/issues/12?a=1&b=2" } });
    expect(proposalIssueBody(p, ctx.config.lines[0]!, ctx.config)).toContain("https://github.com/o/r/issues/12?a=1&b=2");
  });

  it("publishes a rejection's reason without live media, still quoting its URLs", async () => {
    const ctx = factory();
    const p = ctx.store.createProposal({ ...idea, line: "demo" });
    const gh = fakeGitHub();
    await syncProposalIssues(ctx, () => gh.api);
    await rejectProposal(ctx, p.id, '![x](https://sitio.example/?d=1)\n<img\nsrc="https://sitio.example/?d=2">');
    await syncProposalIssues(ctx, () => gh.api);
    const body = gh.ops("comment", 5)[0]!.body!;
    expect(body).not.toContain("![");
    expect(body).not.toContain("<img");
    expect(body).toContain("https://sitio.example/?d=1");
    expect(body).toContain("https://sitio.example/?d=2");
  });

  it("still says the factory took the proposal as work when approved", async () => {
    const ctx = factory();
    const p = ctx.store.createProposal({ ...idea, line: "demo" });
    const gh = fakeGitHub();
    await syncProposalIssues(ctx, () => gh.api);
    const { job } = approveProposal(ctx, p.id);
    await syncProposalIssues(ctx, () => gh.api);
    const body = gh.ops("comment", 5)[0]!.body!;
    expect(body).toContain("la fábrica la tomó como trabajo");
    expect(body).toContain(job.id);
  });

  it("tells the issue about an approval once, labels it, and the intake opens no second job", async () => {
    const ctx = testFactory({ level: "L2", isolation: "worktree", lines: [{ name: "demo", repo: githubRepo(), integrate: "pull-request", issues: { label: "zero" } }] });
    const p = ctx.store.createProposal({ ...idea, line: "demo" });
    const gh = fakeGitHub();
    await syncProposalIssues(ctx, () => gh.api);
    const { job } = approveProposal(ctx, p.id);
    await syncProposalIssues(ctx, () => gh.api);
    await syncProposalIssues(ctx, () => gh.api);

    expect(gh.ops("comment", 5)).toEqual([{ op: "comment", number: 5, body: expect.stringContaining(job.id) }]);
    expect(gh.ops("addLabels", 5)).toEqual([{ op: "addLabels", number: 5, labels: ["zero"] }]);
    const state = JSON.parse(ctx.store.getKv(issueKey("kaelen/demo", 5))!) as IssueState;
    expect(state).toMatchObject({ job: job.id, labeledAt: expect.stringMatching(/^2030-/) });

    await pollIssues(ctx, () => gh.api);
    expect(ctx.store.listJobs()).toHaveLength(1);
    // Even once the job is over, the label the factory put on is not a new request.
    ctx.store.finishJob(job.id, "delivered", {});
    await pollIssues(ctx, () => gh.api);
    expect(ctx.store.listJobs()).toHaveLength(1);
  });

  it("uses the 'zero' label on lines that take no issues", async () => {
    const ctx = factory();
    const p = ctx.store.createProposal({ ...idea, line: "demo" });
    const gh = fakeGitHub();
    await syncProposalIssues(ctx, () => gh.api);
    approveProposal(ctx, p.id);
    await syncProposalIssues(ctx, () => gh.api);
    expect(gh.ops("addLabels")).toEqual([{ op: "addLabels", number: 5, labels: ["zero"] }]);
  });

  it("names the person in charge when the factory decides", async () => {
    const ctx = factory();
    const approved = ctx.store.createProposal({ ...idea, line: "demo" });
    const rejected = ctx.store.createProposal({ ...idea, title: "Otra idea", line: "demo" });
    const gh = fakeGitHub();
    await syncProposalIssues(ctx, () => gh.api);
    approveProposal(ctx, approved.id);
    await rejectProposal(ctx, rejected.id, "no");
    await syncProposalIssues(ctx, () => gh.api);
    expect(gh.ops("comment", 5)[0]!.body).toContain("La persona responsable aprobó esta propuesta");
    expect(gh.ops("comment", 6)[0]!.body).toContain("La persona responsable rechazó esta propuesta");
  });

  it("never says the owner approved what the night shift took on its own", async () => {
    const ctx = factory([{ name: "demo", repo: githubRepo(), nightShift: { autonomy: "build" } }]);
    const p = ctx.store.createProposal({ ...idea, line: "demo" });
    const gh = fakeGitHub();
    await syncProposalIssues(ctx, () => gh.api);
    const { job } = requestWork(ctx, { text: idea.title, line: "demo", source: { kind: "night-shift", proposal: p.id, autonomy: "build" } });
    ctx.store.updateProposal(p.id, { status: "approved", jobId: job.id, decidedBy: "night-shift" });
    await syncProposalIssues(ctx, () => gh.api);
    const [comment] = gh.ops("comment", 5);
    expect(comment!.body).not.toContain("La persona responsable aprobó");
    expect(comment!.body).toContain("turno nocturno");
    expect(comment!.body).toContain("hasta que la persona responsable la apruebe");
    expect(comment!.body).toContain("build");
    expect(comment!.body).toContain(job.id);
    expect(comment!.body).toContain("autonomía de la propuesta");
    expect(comment!.body).not.toContain("autonomía de la línea");
    expect(comment!.body).not.toContain("research.autonomy");
  });

  it("says where the proposal's autonomy comes from when research.autonomy limits it", async () => {
    const ctx = testFactory({ level: "L2", isolation: "worktree", research: { autonomy: "build" }, lines: [{ name: "demo", repo: githubRepo(), integrate: "pull-request", nightShift: { autonomy: "auto" } }] });
    const note = ctx.store.createResearchNote({ line: "demo", topic: "t", findings: "x", sources: ["https://example.com"], serves: "s", maturity: "m" });
    const p = ctx.store.createProposal({ ...idea, line: "demo", researchNote: note.id });
    const gh = fakeGitHub();
    await syncProposalIssues(ctx, () => gh.api);
    const { job } = requestWork(ctx, { text: idea.title, line: "demo", source: { kind: "night-shift", proposal: p.id, autonomy: "build" } });
    ctx.store.updateProposal(p.id, { status: "approved", jobId: job.id, decidedBy: "night-shift" });
    await syncProposalIssues(ctx, () => gh.api);
    const [comment] = gh.ops("comment", 5);
    for (const t of ["autonomía de la propuesta", "`build`", "`auto`", "nota de investigación", "research.autonomy", job.id]) expect(comment!.body).toContain(t);
    expect(comment!.body).not.toContain("autonomía de la línea");
  });

  it("comments the owner's reason on a rejection and closes the issue, once", async () => {
    const ctx = factory();
    ctx.store.createProposal({ ...idea, line: "demo" });
    const p = ctx.store.createProposal({ ...idea, title: "Otra cosa", line: "demo" });
    const gh = fakeGitHub();
    await syncProposalIssues(ctx, () => gh.api);
    expect(ctx.store.getProposal(p.id)!.issueNumber).toBe(6);
    await rejectProposal(ctx, p.id, "ya lo hicimos a mano");
    await syncProposalIssues(ctx, () => gh.api);
    await syncProposalIssues(ctx, () => gh.api);

    expect(gh.ops("comment", 6)).toEqual([{ op: "comment", number: 6, body: expect.stringContaining("ya lo hicimos a mano") }]);
    expect(gh.ops("close", 6)).toHaveLength(1);
    expect(gh.ops("close", 5)).toHaveLength(0);
  });

  it("says no reason was given when there was none", async () => {
    const ctx = factory();
    const p = ctx.store.createProposal({ ...idea, line: "demo" });
    const gh = fakeGitHub();
    await syncProposalIssues(ctx, () => gh.api);
    await rejectProposal(ctx, p.id);
    await syncProposalIssues(ctx, () => gh.api);
    expect(gh.ops("comment", 5)[0]!.body).toContain("sin dar motivo");
  });

  it("publishes, comments and labels in one pass a proposal approved before it had an issue", async () => {
    const ctx = factory();
    const p = ctx.store.createProposal({ ...idea, line: "demo" });
    const { job } = approveProposal(ctx, p.id);
    const gh = fakeGitHub();
    await syncProposalIssues(ctx, () => gh.api);
    expect(gh.calls.map((c) => c.op)).toEqual(["ensureLabel", "createIssue", "addLabels", "comment"]);
    expect(gh.ops("comment", 5)[0]!.body).toContain(job.id);
  });

  it("keeps a GitHub failure on one line from stopping the others, and retries it", async () => {
    const ctx = factory([
      { name: "rota", repo: githubRepo("https://github.com/kaelen/rota.git") },
      { name: "demo", repo: githubRepo() },
    ]);
    const broken = ctx.store.createProposal({ ...idea, line: "rota" });
    const ok = ctx.store.createProposal({ ...idea, line: "demo" });
    const failing = fakeGitHub({ failCreate: true });
    const gh = fakeGitHub();
    const api = (repository: string) => (repository === "kaelen/rota" ? failing.api : gh.api);
    await expect(syncProposalIssues(ctx, api)).resolves.toBeUndefined();
    expect(ctx.store.getProposal(ok.id)!.issueNumber).toBe(5);
    expect(ctx.store.getProposal(broken.id)!.issueNumber).toBeUndefined();

    await syncProposalIssues(ctx, () => gh.api);
    expect(ctx.store.getProposal(broken.id)!.issueNumber).toBe(6);
  });
});

describe("the pull request closes the proposal's issue", () => {
  it("adds Closes #n when the proposal has an issue, and nothing otherwise", () => {
    const ctx = factory();
    const p = ctx.store.createProposal({ ...idea, line: "demo" });
    const { job } = approveProposal(ctx, p.id);
    expect(deliveryBody(validSpec(), job, ctx.store)).not.toContain("Closes");
    ctx.store.setProposalIssue(p.id, { number: 5, url: "https://github.com/kaelen/demo/issues/5" });
    expect(deliveryBody(validSpec(), job, ctx.store)).toContain("\n\nCloses #5\n");
    expect(deliveryBody(validSpec(), job, ctx.store, undefined, true)).toContain("\n\nRefs #5\n");
    expect(deliveryBody(validSpec(), job, ctx.store, undefined, true)).not.toContain("Closes");
  });
});

describe("deciding a proposal from its issue", () => {
  /** A pending proposal, published as issue #5. */
  async function published(lines?: Parameters<typeof factory>[0], permissions?: Record<string, string>) {
    const ctx = factory(lines);
    const p = ctx.store.createProposal({ ...idea, line: "demo" });
    const gh = fakeGitHub({ permissions });
    await syncProposalIssues(ctx, () => gh.api);
    expect(ctx.store.getProposal(p.id)!.issueNumber).toBe(5);
    return { ctx, p, gh };
  }

  it("approves it when a writer puts the work label on, once", async () => {
    const { ctx, p, gh } = await published();
    gh.people.label(5, "owner");
    await syncProposalIssues(ctx, () => gh.api);

    const approved = ctx.store.getProposal(p.id)!;
    expect(approved).toMatchObject({ status: "approved", decidedBy: "owner", jobId: expect.any(String), issueTold: "approved" });
    expect(ctx.store.getJob(approved.jobId!)!.source).toEqual({ kind: "night-shift", proposal: p.id });
    expect(gh.ops("comment", 5)).toEqual([{ op: "comment", number: 5, body: expect.stringContaining("desde GitHub") }]);

    await syncProposalIssues(ctx, () => gh.api);
    expect(ctx.store.listJobs()).toHaveLength(1);
    expect(gh.ops("comment", 5)).toHaveLength(1);
  });

  it("rejects it when a writer closes it without the label, without closing it again", async () => {
    const { ctx, p, gh } = await published(undefined, { maintainer: "write" });
    gh.people.close(5, "maintainer");
    await syncProposalIssues(ctx, () => gh.api);
    await syncProposalIssues(ctx, () => gh.api);

    const rejected = ctx.store.getProposal(p.id)!;
    expect(rejected).toMatchObject({ status: "rejected", note: expect.stringMatching(/GitHub/), issueTold: "rejected" });
    expect(gh.ops("close", 5)).toEqual([]);
    expect(gh.ops("comment", 5)).toEqual([]);
    const lessons = (await ctx.townhall.recall({ line: "demo" })).filter((x) => x.kind === "lesson" && x.topic === "propuesta rechazada");
    expect(lessons).toHaveLength(1);
  });

  it("ignores the label of someone without write access", async () => {
    const { ctx, p, gh } = await published();
    gh.people.label(5, "stranger");
    await syncProposalIssues(ctx, () => gh.api);
    expect(ctx.store.getProposal(p.id)!.status).toBe("pending");
    expect(ctx.store.listJobs()).toEqual([]);
  });

  it("ignores a close by someone without write access", async () => {
    const { ctx, p, gh } = await published();
    gh.people.close(5, "stranger");
    await syncProposalIssues(ctx, () => gh.api);
    expect(ctx.store.getProposal(p.id)!.status).toBe("pending");
  });

  it("decides nothing from the issue on a build line", async () => {
    const { ctx, p, gh } = await published([{ name: "demo", repo: githubRepo(), nightShift: { autonomy: "build" } }]);
    gh.people.label(5, "owner");
    await syncProposalIssues(ctx, () => gh.api);
    expect(ctx.store.getProposal(p.id)!.status).toBe("pending");
    expect(ctx.store.listJobs()).toEqual([]);
  });

  it("closes the issue once as completed when the job was delivered without a pull request", async () => {
    const { ctx, p, gh } = await published([{ name: "demo", repo: githubRepo(), integrate: "merge", nightShift: { autonomy: "build" } }]);
    const { job } = requestWork(ctx, { text: idea.title, line: "demo", source: { kind: "night-shift", proposal: p.id, autonomy: "build" } });
    ctx.store.updateProposal(p.id, { status: "approved", jobId: job.id, decidedBy: "night-shift" });
    await syncProposalIssues(ctx, () => gh.api);
    expect(gh.ops("close", 5)).toEqual([]);

    ctx.store.finishJob(job.id, "delivered", { delivery: { mode: "merge", branch: "main" } });
    await syncProposalIssues(ctx, () => gh.api);
    await syncProposalIssues(ctx, () => gh.api);
    expect(gh.ops("close", 5)).toEqual([{ op: "close", number: 5, reason: "completed" }]);
    expect(ctx.store.getProposal(p.id)!.issueClosed).toBe(true);
  });

  it("leaves pull-request deliveries to their Closes #n", async () => {
    const { ctx, p, gh } = await published();
    const { job } = approveProposal(ctx, p.id);
    ctx.store.finishJob(job.id, "delivered", { delivery: { mode: "pull-request", branch: "zero/x", url: "https://github.com/kaelen/demo/pull/1" } });
    await syncProposalIssues(ctx, () => gh.api);
    expect(gh.ops("close", 5)).toEqual([]);
  });
});

describe("the proposal issue says how to decide it", () => {
  const proposal = (ctx: ReturnType<typeof factory>) => ctx.store.createProposal({ ...idea, line: "demo" });

  it("on a propose line: the work label approves, closing rejects", () => {
    const ctx = factory();
    const body = proposalIssueBody(proposal(ctx), ctx.config.lines[0]!, ctx.config);
    expect(body).toContain("etiqueta `zero`");
    expect(body).toContain("cerrá el issue");
  });

  it("on a build line: a record that closes with the delivery", () => {
    const ctx = factory([{ name: "demo", repo: githubRepo(), nightShift: { autonomy: "build" } }]);
    const body = proposalIssueBody(proposal(ctx), ctx.config.lines[0]!, ctx.config);
    expect(body).toContain("es un registro");
    expect(body).toContain("Se cierra con la entrega");
    expect(body).toContain("Quien está a cargo puede rechazarla");
  });
});
