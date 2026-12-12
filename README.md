# GuideDelta

**Catch the PR that breaks your agent instructions.**

GuideDelta compares two Git commits to find newly broken links and package scripts in agent guides and READMEs.

[简体中文](README.zh-CN.md) · [MIT license](LICENSE) · [CI runs](https://github.com/Maxim-Ma/guidedelta/actions/workflows/test.yml)

## OpenSRE case study

When OpenSRE migrated off LangGraph, its README directed contributors to `AGENT_ARCHITECTURE.md`. That file was missing. Six weeks later, a follow-up PR pointed the link to `AGENTS.md`. [Migration PR #1957](https://github.com/Tracer-Cloud/opensre/pull/1957) · [Fix PR #2958](https://github.com/Tracer-Cloud/opensre/pull/2958/files)

Replaying the migration commit with GuideDelta v0.1.0 flags line 179 of the README.

```text
README.md:179  introduced link  AGENT_ARCHITECTURE.md
1 finding across 33 guides.
```

To reproduce it, run these commands in an empty directory with Git and Node.js 20 or later. The expected exit code is `1` because the check found a broken link.

```sh
git init -q
git fetch --quiet --no-tags --depth=2 https://github.com/Tracer-Cloud/opensre.git 57a5cbe0cfb5efa0fe12d125d74c1300fc397270
npx --yes https://github.com/Maxim-Ma/guidedelta/archive/refs/tags/v0.1.0.tar.gz --base 'FETCH_HEAD^' --head FETCH_HEAD
```

## Try it in 20 seconds

With Git and Node.js 20 or later installed, run the demo anywhere. It creates two commits in a temporary repository, compares them, then cleans up.

```sh
npx --yes https://github.com/Maxim-Ma/guidedelta/archive/refs/tags/v0.1.0.tar.gz --demo
```

To check your own feature branch, run this from your repository with the base branch available locally.

```sh
npx --yes https://github.com/Maxim-Ma/guidedelta/archive/refs/tags/v0.1.0.tar.gz --base origin/main
```

## Add a PR check

Save this workflow as `.github/workflows/guidedelta.yml`. The Action uses the pull request's base and head SHAs and emits file-and-line annotations. Fetching the history lets Git find the common ancestor.

```yaml
name: GuideDelta
on: pull_request
permissions:
  contents: read
jobs:
  guides:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: Maxim-Ma/guidedelta@v0.1.0
```

## What counts as broken?

GuideDelta reads committed Git trees, including guides that the PR never touched. It resolves each reference at the branch point and again at the head.

| What changed | Result |
| --- | --- |
| A working reference lost its target | `regressed` |
| A new reference points to a missing target | `introduced` |
| A reference was already broken at the branch point | Suppressed |
| Git detects the target file was renamed | Suggest the new path relative to the guide |
| A removed script has exactly one script with the same command body in the current package | Suggest that script name |

**Coverage.** GuideDelta scans `AGENTS.md`, `AGENTS.override.md`, `CLAUDE.md`, `GEMINI.md`, `README.md`, localized READMEs such as `README.zh-CN.md`, and the root `.github/copilot-instructions.md`. Nested guides resolve links from their own directories. A leading slash resolves from the repository root.

- **Links** cover single-line Markdown inline links and images targeting tracked paths. The check tests path existence. Fragments, external URLs, reference-style links, HTML and filesystem symlink traversal are outside its scope.
- **Commands** cover literal `<npm|pnpm|yarn|bun> run <name>` code spans. Fenced `sh`, `bash`, `shell` and `console` blocks also qualify when every executable line is a literal run command. Package lookup starts beside the guide and walks up to the nearest tracked `package.json`. Blocks that change directories or use shell expressions are skipped.
- **Baseline** matching uses the guide's Git rename history and the reference value. Existing broken occurrences are counted, so adding another copy still produces a finding.

The scanner runs locally using Node built-ins and Git. It reads package scripts as data and never invokes them.

## CLI

For a local checkout of the tool, run `node bin/guidedelta.js --demo`. To put the command on your PATH, run `npm install --global .` from the checkout. From the repository being reviewed:

```sh
guidedelta --base origin/main --head HEAD
guidedelta --base HEAD^ --format json
guidedelta --help
```

The default comparison is the last commit against its parent. JSON contains the resolved comparison SHAs, guide count and an array of findings with locations and optional suggestions. Exit codes are `0` for a clean check or successful demo, `1` for findings and `2` for input or Git errors. Uncommitted changes are outside the comparison.

## Contribute

Run `npm test` after cloning. The integration tests build disposable repositories for divergent branches, moved guides and nested packages. For a false positive, open an issue with the guide line, affected paths or package scripts, and the expected result. A small two-commit reproduction makes matching bugs easier to fix.
