# GuideDelta

**在合并 PR 前，发现这次改动弄坏的 AI 编程指令。**

GuideDelta 比较两次 Git 提交，找出编程指南和 README 中因本次改动而失效的链接和脚本命令。

[English](README.md) · [MIT 许可证](LICENSE)

## OpenSRE 的一次框架迁移

OpenSRE 移除 LangGraph 时，在 README 里请贡献者阅读 `AGENT_ARCHITECTURE.md`，但仓库里没有这个文件。六周后，维护者合并了另一个 PR，将链接改为 `AGENTS.md`。[迁移 PR #1957](https://github.com/Tracer-Cloud/opensre/pull/1957) · [修复 PR #2958](https://github.com/Tracer-Cloud/opensre/pull/2958/files)

用 GuideDelta v0.1.0 回放迁移提交，工具定位到了当时 README 的第 179 行。

```text
README.md:179  introduced link  AGENT_ARCHITECTURE.md
1 finding across 33 guides.
```

在空目录中运行以下命令即可复现，需要 Git 和 Node.js 20 或更新版本。最后一条命令的预期退出码是 `1`，表示发现了坏链接。

```sh
git init -q
git fetch --quiet --no-tags --depth=2 https://github.com/Tracer-Cloud/opensre.git 57a5cbe0cfb5efa0fe12d125d74c1300fc397270
npx --yes https://github.com/Maxim-Ma/guidedelta/archive/refs/tags/v0.1.0.tar.gz --base 'FETCH_HEAD^' --head FETCH_HEAD
```

## 运行演示

需要 Git 和 Node.js 20 或更新版本。以下命令会在临时目录创建两个提交，运行检查，再清理临时仓库。

```sh
npx --yes https://github.com/Maxim-Ma/guidedelta/archive/refs/tags/v0.1.0.tar.gz --demo
```

在你自己的项目目录运行下面的命令，可以检查当前分支。请将 `origin/main` 换成实际的目标分支。

```sh
npx --yes https://github.com/Maxim-Ma/guidedelta/archive/refs/tags/v0.1.0.tar.gz --base origin/main
```

## 接入 GitHub Actions

保存为 `.github/workflows/guidedelta.yml`。检查结果会带上文件名和行号。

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

## 检查范围

- 读取分支共同祖先与当前提交里的 Git 对象，即使这次只改了代码或包配置，也会核对相关指南。未提交的修改不参与比较。
- 识别各级目录的 `AGENTS.md`、`AGENTS.override.md`、`CLAUDE.md`、`GEMINI.md`、README 及其语言版本，也识别根目录下的 `.github/copilot-instructions.md`。
- 检查单行 Markdown 内联链接和图片指向的仓库文件或目录。相对路径从指南所在目录解析。外部 URL、页内锚点和引用式链接不在检查范围内。
- 从距离指南最近的 `package.json` 查找 npm、pnpm、yarn 和 bun 的显式 run 脚本。支持行内代码，以及只包含这类命令、空行和注释的 shell 代码块。扫描过程只读取脚本定义。
- `regressed` 表示旧引用在这次改动后失效，`introduced` 表示新增的引用找不到目标。分支起点就存在的坏引用不会阻塞 PR。

使用 `--format json` 获取结构化结果，使用 `--format github` 输出 Actions 注解。退出码 `0` 表示检查通过或演示成功，`1` 表示有发现，`2` 表示参数或 Git 错误。克隆本仓库后运行 `npm test` 即可执行测试。
