# Contributing

Thanks for helping. CatBox is small on purpose: the agents do the work, CatBox keeps the chats, pages and services together.

- **Bugs**: open an issue with what you did, what you expected and what happened. Say which OS and which agent. Leave out keys, cookies and private chats.
- **Security problems**: don't open an issue; see [SECURITY.md](SECURITY.md).
- **Pull requests**: keep them focused. Run the tests first:

  ```bash
  cd platform && npm test
  ```

  The UI tests run in a headless browser and are skipped until you install it: `node platform/bin/tools.mjs ensure playwright`.

  Fix a bug together with a test that fails without the fix. UI text goes into `platform/web/i18n.js` in both Chinese and English.
- **Templates**: a template is its own repository (see [TravelCat](https://github.com/guigulaoshi/travelcat) for a small one). The contract is in [platform/AGENTS.md](platform/AGENTS.md).

By contributing you agree that your contribution is licensed under the MIT License.

---

# 参与

- **报 bug**：开 Issue，写清做了什么、想要什么、实际怎样，哪个系统、哪家 Agent；别贴钥匙、Cookie 和私人对话。
- **安全问题**：不要开 Issue，见 [SECURITY.md](SECURITY.md)。
- **提 PR**：一个 PR 做一件事，先跑 `cd platform && npm test`（界面测试要先 `node platform/bin/tools.mjs ensure playwright` 装好无头浏览器，不然跳过）；修 bug 带一条撤掉修复就会失败的测试；界面文字中英都写进 `platform/web/i18n.js`。
- **模板**：一个模板一个仓库，约定见 [platform/AGENTS.md](platform/AGENTS.md)。

提交即表示你同意以 MIT 许可发布你的贡献。
