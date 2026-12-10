# Demo recording

`zero.tape` is a [charmbracelet/vhs](https://github.com/charmbracelet/vhs) script that records the 30 to 60 second demo shown at the top of the README: a `zero request`, the job moving through the stations in `zero status`, and the merged pull request.

Record it by hand, with a factory whose line is a small sample project with tests and a GitHub remote:

```sh
vhs docs/demo/zero.tape
```

The result is `docs/demo/zero.gif`, which both READMEs reference. It is never recorded on each build: `ci.yml` does not run vhs, and the person in charge records it when the demo changes (or from a workflow that only runs on `workflow_dispatch`).
