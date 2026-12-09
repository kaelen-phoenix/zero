/** Drops Node's warning lines (`(node:N) [CODE] Warning: ...` and its `(Use \`node --trace-warnings ...\`)` hint) from command output. */
export function dropNodeWarnings(output: string): string {
  return output
    .split("\n")
    .filter((line) => !/^\(node:\d+\) (\[[^\]]+\] )?\w*Warning: /.test(line) && !/^\(Use `node --[\w-]+ \.\.\.`/.test(line))
    .join("\n");
}
