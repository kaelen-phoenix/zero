import type { Octokit } from "@octokit/rest";
import { CoordConflict, type CoordApi, type CoordRef } from "./protocol.js";

export const COORD_PREFIX = "zero-coord/";
const RECORD_FILE = ".zero-coord";
const RECORD_TEXT = "zero coordination record: the data is in the commit message\n";

function status(err: unknown): number | undefined {
  const s = (err as { status?: unknown } | null)?.status;
  return typeof s === "number" ? s : undefined;
}

export function githubCoord(octokit: Octokit, repository: string): CoordApi {
  const [owner, repo] = repository.split("/");
  if (!owner || !repo) throw new Error(`repositorio de coordinación inválido: ${repository}`);
  const head = (name: string): string => `heads/${COORD_PREFIX}${name}`;
  let tree: Promise<string> | undefined;

  const recordTree = (): Promise<string> => {
    tree ??= octokit.git
      .createTree({ owner, repo, tree: [{ path: RECORD_FILE, mode: "100644", type: "blob", content: RECORD_TEXT }] })
      .then((r) => r.data.sha);
    tree.catch(() => {
      tree = undefined;
    });
    return tree;
  };

  const commit = async (data: string, parents: string[]): Promise<string> => {
    const created = await octokit.git.createCommit({ owner, repo, message: data, tree: await recordTree(), parents });
    return created.data.sha;
  };

  const dataOf = async (sha: string): Promise<string> => (await octokit.git.getCommit({ owner, repo, commit_sha: sha })).data.message;

  const create = async (name: string, data: string): Promise<string> => {
    const sha = await commit(data, []);
    try {
      await octokit.git.createRef({ owner, repo, ref: `refs/${head(name)}`, sha });
    } catch (err) {
      if (status(err) === 422) throw new CoordConflict(name);
      throw err;
    }
    return sha;
  };

  const move = async (name: string, sha: string, force: boolean): Promise<void> => {
    try {
      await octokit.git.updateRef({ owner, repo, ref: head(name), sha, force });
    } catch (err) {
      if (status(err) === 422) throw new CoordConflict(name);
      throw err;
    }
  };

  return {
    async read(name) {
      let sha: string;
      try {
        sha = (await octokit.git.getRef({ owner, repo, ref: head(name) })).data.object.sha;
      } catch (err) {
        if (status(err) === 404) return undefined;
        throw err;
      }
      return { name, sha, data: await dataOf(sha) };
    },
    async list(prefix) {
      let refs: { ref: string; object: { sha: string } }[];
      try {
        refs = (await octokit.git.listMatchingRefs({ owner, repo, ref: head(prefix) })).data;
      } catch (err) {
        if (status(err) === 404) return [];
        throw err;
      }
      const base = `refs/heads/${COORD_PREFIX}`;
      const out: CoordRef[] = [];
      for (const r of refs) {
        if (!r.ref.startsWith(base)) continue;
        out.push({ name: r.ref.slice(base.length), sha: r.object.sha, data: await dataOf(r.object.sha) });
      }
      return out;
    },
    create,
    async update(name, data, from) {
      // The new commit descends from `from`, so the move is a fast-forward only while the ref is still there.
      const sha = await commit(data, [from]);
      await move(name, sha, false);
      return sha;
    },
    async write(name, data) {
      const sha = await commit(data, []);
      try {
        await move(name, sha, true);
        return sha;
      } catch (err) {
        // A forced move only fails with 422 when the ref does not exist yet.
        if (!(err instanceof CoordConflict)) throw err;
      }
      try {
        await octokit.git.createRef({ owner, repo, ref: `refs/${head(name)}`, sha });
      } catch (err) {
        if (status(err) !== 422) throw err;
        await move(name, sha, true);
      }
      return sha;
    },
    async delete(name) {
      try {
        await octokit.git.deleteRef({ owner, repo, ref: head(name) });
      } catch (err) {
        if (status(err) !== 404 && status(err) !== 422) throw err;
      }
    },
  };
}