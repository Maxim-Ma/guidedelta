# GuideDelta

**在合并 PR 前，发现这次改动弄坏的 AI 编程指令。**

有人把入门文档改名，把测试脚本从 `verify` 改成 `check`，却没碰 `AGENTS.md`。GuideDelta 会重新核对指南里的引用，在对应行标记问题。Git 识别出文件重命名，或同一包里存在唯一命令内容相同的脚本时，它还会给出替换建议。

[English](README.md) · [MIT 许可证](LICENSE)

```text
AGENTS.md:3  regressed link  docs/setup.md
  → Try docs/development.md
AGENTS.md:4  regressed script  npm run verify (package.json)
  → Try npm run check
2 findings across 1 guide.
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
      - uses: actions/checkout@v4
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
