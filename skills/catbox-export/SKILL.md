---
name: catbox-export
description: 把 CatBox 的平台、某个模板（Template）或全局技能（Skill）整理成能公开发布的干净仓库：拆开程序和个人规范、写导出清单 oss.json、去掉个人信息和私有素材、配好开源许可、保证脱离 CatBox 也能用并且第一步就打开自己的界面，导到本机目录后当新用户在别的 Agent App 里试一遍；导出和上线分开：「导出」只到本机目录，用户说「上线」时才把干净版和 GitHub 上的公开仓库合并（保留线上历史和别人的改动），测完推送并打版本号。用于「导出平台/模板/技能」「准备开源」「发布前查漏补缺」「上线」。Export the CatBox platform, a template or a skill as a clean, publishable repository.
---

# 导出（发布前整理）

把自己做的东西变成别人拿去就能用的仓库。第 1–5 步只动源码和本机导出目录；第 6 步合并线上版并推送，只在用户当次说「上线」时做；只说「导出」都不推送。上线真推送之前还要用户再确认两次（见第 6 步第 5 条），两次都明确同意才推。改可见性、删仓库永远另外问。

下文路径都相对 CatBox 根目录（`~/CatBox`）。程序是平台自带的 `platform/scripts/export-oss.sh`。

## 1. 先把三样东西分开

每个要导出的包，先分清哪些是程序、哪些是做法、哪些是个人的：

| 是什么 | 放哪 | 进不进仓库 |
|---|---|---|
| 程序：代码、脚本、页面、默认值 | 包目录本身 | 进 |
| 模板做法：`SKILL.md` 里的通用流程、中性默认（如「字幕约在画面 80% 高度」） | 包目录本身 | 进 |
| 个人规范和档案：口味偏好、人设、家人、账号、选题、本人形象素材 | 对话的 `.catbox/docs/`（如 `剪辑规范.md`、`创作档案.md`） | **不进** |

技能里只留中性默认，再加一句「开工前读对话的 `.catbox/docs/` 里的规范，有就读，规范写了的优先于本篇默认」。别人用的时候写自己的规范就行。

## 2. 写导出清单 `oss.json`

清单放在包自己的目录里（`platform/oss.json`、`templates/<名>/oss.json`、`skills/<名>/oss.json`）：

```json
{
  "repo": "仓库名",
  "include": [
    { "from": "templates/<名>/oss/root", "to": "." },
    { "from": "templates/<名>", "to": "templates/<名>" }
  ],
  "exclude": ["templates/<名>/media/assets/本人形象素材目录"]
}
```

- 只拿 Git 跟踪的文件；`.git`、`.catbox`、`.local`、`node_modules`、日志永远跳过。
- 仓库根目录要的 `README.md`、`LICENSE`、`install.sh` 放在包里的 `oss/root/`，用 `"to": "."` 拼到根上（单个模板自己就是根时直接放在模板目录）。
- 本人形象、私人照片、真实素材用 `exclude` 排掉；`.gitignore` 不算数，按实际文件查。

## 3. 导出前逐条检查

1. **个人信息**（两个扫描脚本都在本技能 `scripts/`，导出后在导出目录上跑，再配合人工核对）：
   - **私人词**：真名、家人名、学校、城市、账号名、手机号、邮箱、真实作品标题、对话名一行一个写进 `chats/猫窝/.catbox/docs/私人词.txt`（个人数据，不进仓库；自动检查只读这一份）；看过确认没问题的（公开仓库地址这类）写进同目录的 `导出白名单.txt`。跑 `node scripts/leak-scan.mjs <导出目录> --words <私人词.txt> --corpus <个人对话目录> --dict platform/web/i18n.js --ignore <白名单>`：私人词一条都不能有；后半段列出导出里引号括起来、在个人资料里原样出现过的词组，逐个看，真实做过的换成编的，通用词加进白名单。每轮新发现的私人词补进私人词表。
   - **提示词里的例子**：`node scripts/prompt-examples.mjs <导出目录>` 列出技能、规范、安装说明、模板说明里举例和写判例的句子，逐行看。提示词只写规则：例子一律编通用的，不拿真实做过的项目、作品、人、地点、账号、活动、链接当例子；判例（某天出过什么事、用户原话）改写成一句规则。
   - **代码和测试里的示例数据**：测试夹具、默认值、注释里的名字同样换成编的（示例旅行写虚构的京都三日游这种），改名时保住测试原来的意思（排序、前缀匹配这类依赖字面的要跟着核对）。
   - **逐文件 Agent 扫描**：`node scripts/agent-scan.mjs <导出目录> --model sonnet --cache <运行目录>/release/scan-cache.json --ignore <白名单>` 让 Agent 把每个文本文件读一遍，找关键词扫不出来的真人名字、真实作品和地点、账号、私人链接、本机路径、真密钥、明显的安全漏洞和确定的 bug；查出来的逐条看，真的回源码改，有意为之的把那一行里的片段加进白名单。导出测试会跑。
   - **历史**：现在的文件干净不等于历史干净。`node scripts/history-scan.mjs <仓库> --words <私人词.txt> --ignore <白名单> --allow-author "<账号> <<账号>@users.noreply.github.com>"` 查全部分支、标签、提交说明、作者和打标签人；导出测试和模拟的长程脚本会跑。查出问题且仓库还没公开：用 `git filter-repo`（`uvx git-filter-repo`）改写（作者用 `--mailmap` 换成 noreply 地址，文件用 `--replace-text` 或 `--invert-paths`），改完再扫一遍干净、确认仓库还是私有。强推后 GitHub 上旧提交按编号仍取得到，所以不强推，而是删库用干净历史重建：先把镜像克隆、各 Release 的说明和附件、仓库设置备份进 `runtime/repo-backup/<日期>/`，`gh repo delete` 后用同名建私有库、`git push --mirror`，再照备份补回 Release（标签、标题、说明、附件、哪个是最新），核对引用、附件和说明都一致、旧提交编号取不到；本机的克隆跟着接到新历史上。已经公开的不改写，告诉用户。
2. **密钥**：导出测试查钥匙类文件、令牌、凭据字段、本机用户目录和个人邮箱，再用 gitleaks、trufflehog 扫一遍；测试里明显的假数据可以留（那一行的片段加进白名单），真的就改源码。
3. **许可**：一律 MIT。仓库根放标准全文 `LICENSE`（版权方写 `CatBox contributors`），不另加商标或别的条款；随附的第三方代码保留原许可，在 `THIRD_PARTY_NOTICES.md` 里列出；`package.json` 和 `package-lock.json` 根上的 `license` 同步改成 `MIT`。没有权利授权的素材不放进去。
4. **离开 CatBox 也能跑**：
   - 有服务的给出独立启动方式（`--dir <项目目录> --port <端口>`），不依赖平台 `4500` 的接口，自带语言文件。
   - 脚本的「是不是直接运行」判断要用真实路径：`import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href`。技能常被软链进 `~/.claude/skills/`，用 `path.resolve(argv[1])` 比较会静默什么都不做。
   - 生成的静态页如果要双击 `file://` 打开，构建后把 `<script type="module" crossorigin src>` 和 `crossorigin` 样式内联进页面，否则浏览器会拦掉，页面一片空白。
5. **兼容代码单独放**：为别的 Agent App 写的东西只放模板的 `compat/`（做法照平台 `AGENTS.md`「兼容代码单独放」，样板是 `templates/vibecut/compat/`），核心代码不为某一家改。
6. **第一步打开界面**：每个模板的界面是它的精华。`SKILL.md` 第一个 `##` 小节写「第一步：打开「<页签>」页（每次都做）」，分两条，照平台 `AGENTS.md`「模板一律打开自己的界面」：
   - CatBox：切到右栏对应页签。写明判断方法：只有系统提示里写明在 CatBox 工作台的对话里才算；项目文件夹叫 CatBox、本机开着 CatBox 服务都不算，否则别的 App 里的 Agent 会以为在 CatBox 里而跳过打开界面。
   - 别的 Agent App：跑 `compat/open-ui.mjs`（一条命令起好界面并打印各家打开方法）；各家怎么开到侧边栏、预览或浏览器（Claude 桌面 App 的 `launch.json` 与 `preview_start`、豆包的 `present_files` 等）写在 `compat/README.md` 和 `open-ui.mjs` 里，不写进 `SKILL.md`。静态页也走本机服务，别直接开 `file://`。
   简介（frontmatter `description`）里也写一句「第一步永远是把某页打开给用户看」。平台测试 `platform/test/template-ui-first.test.mjs` 会拦下没写的模板。
7. **会上传技能的 App 有上限**：豆包会把用户技能目录打包上传，文件太多会被标成 FILE_COUNT_EXCEEDED 不加载（带 `node_modules` 的四千多个文件不行，三百个可以）。技能目录里别放 `node_modules`，依赖装在仓库里，README 写清楚怎么只把技能目录放进去。
8. **README**：写清是什么、两种装法（装进 CatBox / 单独把技能目录放进 `~/.claude/skills/` 等）、运行要求、许可、仓库地址。没实测过的话不写。README、INSTALL 和配图的定稿就放在包的 `oss/root/`（或模板目录）里直接改，不另存一份再盖；导出测试会查 README 里引用的文件都在。标题前的图标不另存拷贝：照导出后的路径直接指向模板或技能自己的 `icon.svg`（平台是 `platform/web/logo.svg`），技能要有图标就放 `skills/<名>/icon.svg`，用它的对话在 `chat.json` 写 `"icon": "/api/skills/icon/<名>"`；`docs/images` 里不放 logo（`platform/test/oss-icon.test.mjs` 拦）。
9. **测试**：在源码里各包的测试全过之后，导出目录里再跑 `node scripts/test-export.mjs <导出目录>`：每个包的 `test` 和全部 `test:*`（界面、手机这些也跑；推送档和模拟的 `test:push`、`test:release` 不在这跑），加上没有 `package.json` 的 `test/` 目录。导出版少了私有的技能、文档和本机资料，只在导出版里挂的测试照样算挂；跳过的逐条看是不是这个仓库本来就该跳。挂了回源码修（程序或测试），合回 `main` 再重新导出，不在导出目录里改。

## 4. 导出到本机，紧接着审（导出测试）

每次导出都跑一条命令，导完立刻审导出的这一份，不另外导：

```sh
node platform/bin/export-review.mjs                    # 全部清单导到 runtime/release/export/<repo>/ 并审
node platform/bin/export-review.mjs --repo <repo 名>   # 只导、只审一个（记成只跑了一部分）
```

- 审的是导出到本机的那一份、只看会发出去的文件（导出目录里 Git 忽略的不算），先审文件再跑测试。各步：不该带的文件（钥匙、签名、数据库、视频、模型、个人数据目录、超过 5 MB 的）、本机路径与凭据、私人词、密钥扫描（gitleaks、trufflehog，没装的按工具清单装）、逐文件审查（`agent-scan.mjs`，没改的文件不再问；`--no-ai` 跳过）、导出仓库自测（`test-export.mjs`；`--no-tests` 跳过）、上线仓库历史（`runtime/oss/<仓库>` 的全部历史）。
- 结果记进导出那档（数据目录的 `export-tests.json`），在管导出上线的对话「开发 › 代码」里看：这段对话的 `chat.json` 写 `"tests": ["export"]` 才显示。
- 没过的回源码改，测完合回 `main` 再跑一遍，不在导出目录里改。跳过了步骤的（`--repo`、`--no-ai`、`--no-tests`）记成只跑了一部分，不算审过。
- 单技能还是用 `platform/scripts/export-oss.sh --skill <技能名> <导出目录>`，导完对它跑第 3 步的几个扫描。

## 5. 当新用户试一遍

1. 在独立目录（如 `/tmp/<名>-newuser/`）装导出的仓库，照 README 一步步来；不碰正在用的 CatBox、它的端口和真实数据（端口冲突就用环境变量换）。要在后台跑的（试装的平台、模板服务）一律用 `node ~/CatBox/platform/bin/catbox-run.mjs --name <名> --port <端口> -- <命令>` 起，不用 `nohup` 或 `&`。
2. 在至少一个别的 Agent App（如 Claude 桌面 App）里，以这个目录新开会话，只说一句普通的话（「帮我剪个视频」「帮我规划去京都三天」），看：
   - 界面是不是自己在侧边栏打开了，改完是不是跟着刷新；
   - 流程能不能走完，有没有去读不存在的个人文件、有没有用到你本机才有的东西；
   - 回话和页面里有没有你的个人信息。
3. 发现问题回到源码改，测完再导出、再试，直到新用户一路顺畅。把试过的结果记进当前对话的 `.catbox/docs/`。
4. **收尾（每次都做）**：`catbox-run --stop` 停掉自己起的；在别的 Agent App 里开的那段会话关掉；删掉试装目录（目录一删，别的 App 在里面起的残留进程平台也会自动收）。

### 上线前整套验收

发第一版、或大改之后再发，照 [references/acceptance.md](references/acceptance.md) 把导出、备份恢复、新用户、手机、隐私、安全、升级停止、出错引导、许可、英文和别家 Agent、不弄坏正式版逐条验一遍；安全用 `scripts/probe.mjs` 打试装那套，没有公开仓库时用 `scripts/git-mirror.mjs` 给别的电脑当 GitHub。

## 6. 合并线上版 + 上线

用户说「上线」就把下面做完，中途只在有拿不准的冲突时问，推送前停下来请用户确认两次：

1. **导出干净版**：跑第 4 步的导出测试，整轮全过、测的就是现在这份代码才往下；有问题先回源码改。再把要发的那个仓库导进它的克隆（`platform/scripts/export-oss.sh <repo> runtime/oss/<repo>`）。
2. **拉线上版**：`runtime/oss/<repo>` 里已有 `.git` 就 `git fetch` 后在线上最新提交上工作（这个克隆的 `user.name` / `user.email` 设成 GitHub 账号和它的 noreply 地址，提交不带私人邮箱）；没有就 `git clone` 公开仓库再把干净版放进去。线上还没有仓库（第一次发布）：从干净版建独立的初始历史（`git init`、一次提交），不带私库历史。
3. **合并**：以线上最新提交为底，把干净版的改动合进去，保住线上历史。线上有别人的提交或合进来的 PR 改动，逐个看：和我们的改动不冲突就保留；冲突的按「谁的更新、谁更对」判断，拿不准就问用户。**不强推、不重写历史、不 rebase 线上分支。**
4. **验收合并后的版本**（测的是合并结果，不是干净版）：
   - 测试（平台仓库）：这台跑 `npm run test:push`；优化照 `catbox-test-optimize` 跑完三步、模拟照 `catbox-test-user` 跑过（停止条件定为规定动作做完，Mac、Windows 两边都测到），全过才往下走。
   - 合并后的目录跑 `node scripts/test-export.mjs <合并后的目录>`；第 3 步的私人词、提示词例子、逐文件 Agent 扫描和历史四个扫描，加密钥扫描，在合并结果上再跑一遍（线上别人的改动也要过）。
   - 从合并结果当新用户装一遍（第 5 步，用 `scripts/git-mirror.mjs` 把合并后的目录当 GitHub）；改到手机、安全、安装、升级的，照验收清单把对应几条再验。
   - 升级路径：在装着线上上一版的目录里照 INSTALL 升级到合并结果，数据还在、服务能重起。
   - 把改动摘要（加了什么、改了什么、保住了哪些线上改动、验了哪几条）给用户看。
5. **确认两次再推送**：
   - 第一次：列出要推的仓库、版本号、改动摘要和验收结果，问用户「确认上线吗」。
   - 用户同意后第二次：再问一句「最后确认：推送到 GitHub 公开仓库并打 <版本> 标签？」。
   - 两次都明确同意才往下推；任何一次没同意、没回答或含糊，都停下不推，改好的留在本机。
6. **推送上线**：提交说明写清这一版的变化，推到默认分支，打版本号标签（看线上已有标签，每次只加修订号 0.0.1；用户另说才加次版本或主版本），用附注标签 `git tag -a <版本> -m <版本>`（`--follow-tags` 不带轻量标签），`git push --follow-tags` 后用 `git ls-remote origin 'refs/tags/*'` 核对标签真上去了。带安卓 App 的同时把签名好的安装包传到这个版本的 Release（附件名固定 `CatBox.apk`，手机安装脚本按这个名字从最新 Release 下载）：每一版都用同一把发布签名钥匙签（私有总仓库根目录有 `signing/` 时打包脚本自动用它），换了钥匙装过的人就升级不了。
7. **冒烟**：推完从真 GitHub 地址当新用户装一遍（不用镜像），装好能开对话、能打开模板界面；不行就马上修了再发一个修订号。

改仓库可见性、删仓库、改别人的提交，都不在这一步，另外问。
