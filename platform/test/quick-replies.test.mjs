import { readFileSync } from 'node:fs';
// 对话页快捷回复（chat.js 的 quickRepliesFor）：几道题各出各的选项、推荐项标出来、认不出的不乱出「选 N」。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'agent', 'chat.js'), 'utf8');
const block = src.slice(src.indexOf('const cutLabel'), src.indexOf("const qBox = el('div', 'qreplies');"));
const quickRepliesFor = new Function(`${block}; return quickRepliesFor;`)();
const show = gs => gs.map(g => [g.title, g.options.map(o => `${o.send}${o.rec ? '*' : ''}`)]);

test('快捷回复：两道题、选项没加引号、推荐写在选项后面', () => {
  const text = `需要你拍板：

1. iOS 怎么连：做主屏幕 Web App + Tailscale 正规证书（推荐），还是做原生壳 + 付费开发者账号签名？
2. 配对方式：主屏幕 App 首页输 6 位配对码（推荐），还是沿用现在的一次性链接？`;
  assert.deepEqual(show(quickRepliesFor(text)), [
    ['iOS 怎么连', ['主屏幕 Web App + Tailscale 正规证书*', '原生壳 + 付费开发者账号签名']],
    ['配对方式', ['主屏幕 App 首页输 6 位配对码*', '沿用现在的一次性链接']],
  ]);
});

test('快捷回复：引号写法与「推荐前者」', () => {
  const text = '1. 技能在哪看：「文档」页里加一组「技能」（推荐），还是另开一个「技能」页签？\n2. 图标：「放大居中」还是「保持原样」？我推荐后者。';
  assert.deepEqual(show(quickRepliesFor(text)), [
    ['技能在哪看', ['文档页里加一组技能*', '另开一个技能页签']],
    ['图标', ['放大居中', '保持原样*']],
  ]);
});

test('快捷回复：题里有认不出选项的，不把题当选项出「选 N」', () => {
  const text = '还有两件事要你定：\n1. 备份放哪里比较好？\n2. 要不要每天跑？';
  assert.deepEqual(quickRepliesFor(text), []);
});

test('快捷回复：编号列表本身是几个方案（不是题）时照旧出「选 N」', () => {
  const text = '有三个方案：\n1. 全部重写\n2. 只改接口\n3. 先不动\n你选哪个？';
  assert.deepEqual(show(quickRepliesFor(text)), [['', ['选 1：全部重写', '选 2：只改接口', '选 3：先不动']]]);
});

test('快捷回复：编号题下面挂 A/B 子项（含推荐），每题一组', () => {
  const text = `需要你拍板：

1. 兼容清单怎么存：
   - A（推荐）：存成机器可读的清单文件。
   - B：只写说明文档。
2. 对话历史放哪：
- A（推荐）：「系统」新加「历史」页签。
- B：放进「开发」里。
- C：先不做。
选好告诉我。`;
  assert.deepEqual(show(quickRepliesFor(text)), [
    ['兼容清单怎么存', ['A：存成机器可读的清单文件*', 'B：只写说明文档']],
    ['对话历史放哪', ['A：「系统」新加「历史」页签*', 'B：放进「开发」里', 'C：先不做']],
  ]);
});

test('对话里的 Markdown（marked）：列表按缩进保留层级，编号项下不缩进的「- 」也算子项；列表里缩进的代码块、本机图片、文件链接、裸网址遇中文标点断开', async () => {
  await import('../web/vendor/marked.umd.js');
  const a = src.indexOf('const esc ='), b = src.indexOf('// —— 复制按钮');
  const md0 = new Function('q', 'window', `${src.slice(a, b)}; return md;`)('?id=p', globalThis);
  const md = t => md0(t).replace(/\n/g, '');
  assert.equal(md('1. 题一：\n- A：甲\n- B：乙\n2. 题二：\n   - A：丙'),
    '<ol><li>题一：<ul><li>A：甲</li><li>B：乙</li></ul></li><li>题二：<ul><li>A：丙</li></ul></li></ol>');
  assert.equal(md('- x\n  - y\n- z'), '<ul><li>x<ul><li>y</li></ul></li><li>z</li></ul>');
  assert.match(md('- 改：\n\n   ```bash\n   node x\n   ```'), /<li><p>改：<\/p><div class="codebox"><pre><code>node x<\/code><\/pre><\/div>/);
  assert.match(md('图：![截图](/tmp/a.png)'), /<img class="pic" src="api\/agent\/image\?id=p&path=%2Ftmp%2Fa\.png"/);
  assert.match(md('对照图在 `/tmp/b.png`'), /<img class="pic" src="api\/agent\/image\?id=p&path=%2Ftmp%2Fb\.png"/, '代码格式里的图片绝对路径也显示成图');
  assert.match(md('看 `runtime/b.png`'), /<code>runtime\/b\.png<\/code>/, '相对路径照旧是代码');
  assert.match(md('看 [报告](file:///Users/x/r.md)'), /<a class="filelink" href="#file" data-file="\/Users\/x\/r\.md" title="\/Users\/x\/r\.md">报告<\/a>/);
  assert.equal(md('[点我](javascript:alert(1))'), '<p>点我</p>');
  assert.equal(md('见https://a.com/x。下一步'), '<p>见<a href="https://a.com/x" target="_blank" rel="noreferrer">https://a.com/x</a>。下一步</p>');
  assert.equal(md('# 标题\n<b>x</b>'), '<h3>标题</h3><p>&lt;b&gt;x&lt;/b&gt;</p>');
  assert.match(md0('> 小王，发你：\n>\n> 1. 链接：https://a.com'), /^<div class="quotebox" data-copy="小王，发你：\n\n1\. 链接：https:\/\/a\.com"><blockquote>/);
});

test('模型下拉标签一律带强度，没有强度的模型只写名字', () => {
  const a = src.indexOf('const { EFFORT'), b = src.indexOf('function drawPick()');
  const body = src.slice(a, b).replace(/^const vendorBox[^\n]*\n/m, '').replace(/^const opt = [^\n]*\n/m, '');
  // 强度名字在对话框和「选备用模型」共用的 model-picker.js 里
  const win = {};
  new Function('window', readFileSync(new URL('../lib/agent/model-picker.js', import.meta.url), 'utf8'))(win);
  const choicesOf = new Function('window', `${body}; return choicesOf;`)(win);
  const list = [
    { model: 'neon', name: 'Gemini 4 Neon', efforts: ['low', 'medium', 'high'] },
    { model: 'carbon', name: 'Gemini 4 Carbon', efforts: ['low', 'medium', 'high'] },
  ];
  assert.deepEqual(choicesOf(list).map(x => x[2]), ['Gemini 4 Neon · 高', 'Gemini 4 Neon · 中', 'Gemini 4 Carbon · 高']);
  assert.deepEqual(choicesOf([{ model: 'q', name: 'qwen', efforts: [] }]).map(x => x[2]), ['qwen']);
});

test('快捷回复：结尾的参考链接列表不当选项，认出上面的三道题', () => {
  const msg = [
    '请你定下面几件事：',
    '1. 领积分的时间：「每天凌晨 4:30 自动做（需要电脑开着、不锁屏）」（推荐）还是「每天早上打开电脑后提醒我，再由我点一下开始」？',
    '2. 天气提醒：「自动点签到」（推荐）还是「只打开 App、截图给我看」？',
    '3. 圆角框：「照上面 1–6 条全改」（推荐）还是「先改 1–3 条看看效果」？',
    '',
    '参考：',
    '1. [WorkBuddy 签到](https://www.woshipm.com/AI/6468057.html)',
    '2. [天气提醒设置](https://example.com/weather)',
  ].join('\n');
  const g = quickRepliesFor(msg);
  assert.deepEqual(g.map(x => x.title), ['领积分的时间', '天气提醒', '圆角框']);
  assert.deepEqual(g.map(x => x.options.find(o => o.rec)?.send), ['每天凌晨 4:30 自动做（需要电脑开着、不锁屏）', '自动点签到', '照上面 1–6 条全改']);
  assert.ok(g.every(x => x.options.length === 2));
  // 只有链接列表、没在问的：不出芯片
  assert.deepEqual(quickRepliesFor('做完了，你看看？\n参考：\n1. [甲](https://a.com)\n2. [乙](https://b.com)'), []);
});

test('快捷回复：交代做了什么的编号小结（后面还跟着几段话）不出选项', () => {
  const text = [
    '这次一起改了三处，已经提交并合进 main：',
    '1. **Codex 的打开说明**：旅行和剪辑的打开说明里加了一条。',
    '2. **改正我上一次的错**：Codex 那行改对了。',
    '3. **旅行页顶部**：超出部分显示省略号。',
    '平台和旅行的测试全部通过。',
    '还有一个坑：在「前往文件夹」框里按回车，选择会被取消。要先进到上一层，再点 Open。',
  ].join('\n');
  assert.deepEqual(quickRepliesFor(text), []);
  // 列表在末尾但只是交代、没在问的，也不出
  assert.deepEqual(quickRepliesFor('改了三处：\n1. 甲\n2. 乙\n3. 丙'), []);
  // 问话在列表前一行的照样出
  assert.equal(quickRepliesFor('你选哪个？\n1. 全部重写\n2. 只改接口').length, 1);
});

test('快捷回复：「- **A（推荐）**：说明」这种加粗带冒号的方案列表也出选项', () => {
  const text = '怎么办：\n- **A（推荐）**：把发布状态改成正式。以后不再过期。\n- **B**：每 7 天重新授权一次。\n选哪个？';
  const got = quickRepliesFor(text);
  assert.equal(got.length, 1);
  assert.deepEqual(got[0].options.map(o => o.send.slice(0, 4)), ['选 A：', '选 B：']);
  assert.deepEqual(quickRepliesFor('Agent：Claude\nAnthropic：好用\n你觉得呢？').length ? 'x' : '', '', '不是编号的「A」开头不算');
});

test('快捷回复：括号里的「或者」是补充说明，不拆成半截选项', () => {
  const text = '提词器那段改好了。\n\n要我把第 1 条（或者连同开头那句）改进提词器吗？';
  assert.deepEqual(show(quickRepliesFor(text)), [['', ['可以，继续', '先等等']]]);
  // 括号外面真在给选项的照样拆，括号整段留在选项里
  assert.deepEqual(show(quickRepliesFor('先改第 1 条（开头那句）还是两处都改？')), [['', ['先改第 1 条（开头那句）', '两处都改']]]);
});

test('快捷回复：编号列表是步骤、问的是「照这个做吗？」：不把步骤当选项，出「可以，继续 / 先等等」', () => {
  const text = '**顺序**\n\n1. D（后台在做）和 A 先做。\n2. 然后 B、C 改平台。\n3. 最后清旧快照里的文件，再做一次恢复演练。\n\n照这个方案执行吗？其中 D 的最后一步会永久删掉文件，恢复不回来。';
  assert.deepEqual(show(quickRepliesFor(text)), [['', ['可以，继续', '先等等']]]);
});

test('快捷回复：列表后问「要哪个？」照旧出「选 N」', () => {
  const text = '两种做法：\n1. 先改接口\n2. 先改界面\n要先做哪个？';
  assert.deepEqual(show(quickRepliesFor(text)), [['', ['选 1：先改接口', '选 2：先改界面']]]);
});

test('快捷回复：列表是动手步骤、后面问「有没有要调的？」：不把步骤当选项', () => {
  const text = '## 动手顺序\n\n1. 改规范：写三档的新定义。\n2. 拆分提交档和推送档。\n3. 加推送钩子。\n4. 待办分成两个列表。\n5. 写导出档的技能。\n\n名单有没有要调的？上面四条细节也请确认一下，没问题我就从第 1 步开始做。';
  assert.deepEqual(quickRepliesFor(text), []);
});

// —— 复核归纳出来的几类写法 ——
const YN = ['可以，继续', '先等等'];
const opts = t => quickRepliesFor(t).map(g => g.options.map(o => `${o.send}${o.rec ? '*' : ''}`));

test('快捷回复：Agent 自言自语、不是在问用户的不出（P1）', () => {
  assert.deepEqual(quickRepliesFor('Next scenario: a user clicks the button twice. Does it create two items or one?'), []);
  assert.deepEqual(quickRepliesFor('Which number do you want for each row?'), []);
  assert.deepEqual(quickRepliesFor('Meanwhile, should I keep the cache?'), []);
  assert.deepEqual(quickRepliesFor('Small check: is the folder empty or not?'), []);
  // 英文 or 只在真问用户时当分隔
  assert.deepEqual(opts('Should I merge it now or wait for the review?'), [['merge it now', 'wait for the review']]);
  assert.deepEqual(quickRepliesFor('Does the page load twice or once?'), []);
});

test('快捷回复：问号在引号或括号里的不出（P2）', () => {
  assert.deepEqual(quickRepliesFor('好，就按这个做：在旁边加一个「怎么用？」按钮，点一下展开。'), []);
  assert.deepEqual(quickRepliesFor('你要问的话我帮你发：「这两段是必须拍吗？」'), []);
  assert.deepEqual(quickRepliesFor('已经按这个改了（要不要再看看？）。'), []);
  assert.deepEqual(quickRepliesFor('页面里加个「先存还是先发？」的提示。'), []);
});

test('快捷回复：列表项是说明、步骤或各自独立的问题，不当备选（P5）', () => {
  assert.deepEqual(quickRepliesFor('我试了三种方法：\n1. 直接发；\n2. 先转码再发；\n3. 压缩后发。\n都被挡住了。要我研究哪个方法？'), []);
  assert.deepEqual(quickRepliesFor('有三件事要你定：\n1. 日期能不能排开。\n2. 填几个平台。\n3. 条款接不接受。\n你看看哪个先定？'), []);
  assert.deepEqual(quickRepliesFor('第 1 条要你点头。第 2 到 4 条我直接做。你想先做哪几条？'), []);
  assert.deepEqual(quickRepliesFor('改动如下：\n1. 甲页改标题\n2. 乙页改颜色\n3. 丙页删按钮\n你想先看哪些？'), []);
  assert.deepEqual(quickRepliesFor('两个做法：\n1. 先改甲\n2. 先改乙\n还是你自己来？'), [], '只靠「还是」不算在问选哪个');
  // 列表项里的「推荐」标出来
  assert.deepEqual(opts('有三个方案：\n1. 全部重写\n2. 只改接口（推荐）\n3. 先不动\n你选哪个？'), [['选 1：全部重写', '选 2：只改接口*', '选 3：先不动']]);
});

test('快捷回复：「X 吗？还是 Y？」「要不要 X，还是 Y？」（P3）', () => {
  assert.deepEqual(opts('两样都做吗？还是只做第 2 条？'), [['两样都做', '只做第 2 条']]);
  assert.deepEqual(opts('要不要先备份，还是直接删？'), [['先备份', '直接删']]);
  assert.deepEqual(opts('这几个文件，是先上传再删，还是直接删掉？'), [['先上传再删', '直接删掉']]);
  assert.deepEqual(opts('是否先发草稿，还是直接发正式版？'), [['先发草稿', '直接发正式版']]);
  // 末行自己有「还是」的，赢过上面的列表
  assert.deepEqual(opts('两种做法：\n1. 先备份再删\n2. 直接删\n要不要先备份，还是直接删？'), [['先备份', '直接删']]);
});

test('快捷回复：顿号并列的选项（P4）', () => {
  assert.deepEqual(opts('是用红、黄、蓝还是绿？'), [['红', '黄', '蓝', '绿']]);
  assert.deepEqual(opts('要 A、B 还是 C？我推荐 C。'), [['A', 'B', 'C*']]);
  assert.deepEqual(opts('接下来要继续开发、本地跑起来看看，还是先清理旧分支？'), [['继续开发', '本地跑起来看看', '先清理旧分支']]);
  assert.deepEqual(opts('都改好了。先发甲、乙两处还是只发丙？'), [['先发甲、乙两处', '只发丙']], '带「两处」的是一项，不拆');
});

test('快捷回复：选项中间夹着缩进的说明行、加粗标签并列、多到 6 个（P7）', () => {
  assert.deepEqual(opts('两种做法：\n- **A（推荐）**：开关一个设置\n  - 好处：不用输密码\n  - 坏处：要重启一次\n- **B**：改系统设置\n你选哪个？'), [['选 A：开关一个设置*', '选 B：改系统设置']]);
  assert.deepEqual(opts('卡住了，两条路：\n- **继续等**：可能要几小时\n- **重新转一份**：用新文件名\n你选哪条？'), [['继续等', '重新转一份']]);
  assert.deepEqual(opts('可以这样处理：\n1. 甲\n2. 乙\n3. 丙\n4. 丁\n5. 戊\n6. 己\n你想怎么处理？回数字 1–6 就行。').map(o => o.length), [6]);
  assert.deepEqual(opts('有两块要改：\n1. 左边一块\n2. 右边一块\n先改哪一块？'), [['选 1：左边一块', '选 2：右边一块']]);
});

test('快捷回复：编号题每题问法不同，各出各的（P6）', () => {
  const g = quickRepliesFor('定三件事：\n1. 授权方写昵称（推荐），还是真名？\n2. 要按这个拆吗？\n3. 先做，还是先不做？');
  assert.deepEqual(g.map(x => x.options.map(o => `${o.send}${o.rec ? '*' : ''}`)), [['授权方写昵称*', '真名'], ['可以', '先不要'], ['先做', '先不做']]);
  assert.deepEqual(g.map(x => x.key), ['1', '2', '3']);
  assert.deepEqual(opts('1. 现在重启吗？\n2. 要把页面并进来吗？'), [['可以', '先不要'], ['可以', '先不要']]);
  // 开放题那组跳过，其余照出
  assert.deepEqual(opts('1. 用甲还是乙？\n2. 现在重启吗？\n3. 文件放哪里？'), [['甲', '乙'], ['可以', '先不要']]);
});

test('快捷回复：编号题下的加粗字母选项（P6）', () => {
  const text = '1. 清单怎么存：\n- **A（推荐）** 存成清单文件\n- **B**. 只写说明\n2. 放哪：\n- **A**. 系统页\n- **B（推荐）**：开发页';
  assert.deepEqual(opts(text), [['A：存成清单文件*', 'B：只写说明'], ['A：系统页', 'B：开发页*']]);
});

test('快捷回复：各种确认请求出确认按钮（P8）', () => {
  assert.deepEqual(opts('Use the existing key to sign and publish the release?'), [YN]);
  assert.deepEqual(opts('Should the old folder also be renamed?'), [YN]);
  assert.deepEqual(opts('没问题我就直接开始跑第四步了？'), [YN]);
  assert.deepEqual(opts('接下来：\n1. 改标题\n2. 补说明：你看过后自己贴，或者我来填\n3. 发出去\n先做 1 和 2 吗？'), [YN]);
  // 选项很长的不整个放弃，截短显示
  const long = '甲'.repeat(70);
  const g = quickRepliesFor(`要${long}还是先不动？`);
  assert.equal(g[0].options.length, 2);
  assert.equal(g[0].options[0].send, long);
  assert.ok(g[0].options[0].label.length <= 30);
});

test('快捷回复：一行两个问题，都是行不行才出（P9）', () => {
  assert.deepEqual(opts('这样改可以吗？另外旧备份要不要删？'), [YN]);
  assert.deepEqual(quickRepliesFor('照这个做吗？另外你想记在哪里？'), []);
  assert.deepEqual(quickRepliesFor('这样可以吗？还有什么要补的？'), []);
});

test('快捷回复：选项是替用户回话，「要我…」去掉、「帮你…」换成「帮我…」', () => {
  const sends = t => quickRepliesFor(t).flatMap(g => (g.options || [g]).map(o => o.send));
  assert.deepEqual(sends('已经装好了。要我现在重启服务，或者帮你排一趟行程吗？'), ['现在重启服务', '帮我排一趟行程']);
  assert.deepEqual(sends('需要我先备份一份，还是直接覆盖？'), ['先备份一份', '直接覆盖']);
});

test('快捷回复：编号列表含开放题+确认题不跌落成单条无标题确认（FP-1）', () => {
  assert.deepEqual(quickRepliesFor('还差两件事：\n1. 署名写谁？等你定了名字我就去改配置。\n2. 桌面端复测：我再跑一遍端到端检查。要现在测吗？测的时候会占用屏幕几分钟。'), []);
});

test('快捷回复：推荐带理由、英文 Recommended、加粗题号、整句加粗、1a/1b、方括号编号与附注后置（FN-1~6）', () => {
  // REC_MARK 带理由 + nestedAsks 剥离
  assert.deepEqual(opts('1. 扫描工具\n- A：工具甲（推荐，速度快）\n- B：工具乙'), [['A：工具甲*', 'B：工具乙']]);
  // FN-1：问句后紧跟字母方案列表
  assert.deepEqual(opts('要不要把这些补上？\n- **A（推荐）**：全部补齐并加端到端测试。\n- **B**：只补单元测试。\n- **C**：先不补。'), [['选 A：全部补齐并加端到端测试*', '选 B：只补单元测试', '选 C：先不补']]);
  assert.deepEqual(opts('你想改成什么？\nA. 保持现状，重新授权（推荐）\nB. 换一个账号\nC. 改存放目录'), [['选 A：保持现状，重新授权*', '选 B：换一个账号', '选 C：改存放目录']]);
  // FN-2：题号被加粗包住
  assert.deepEqual(opts('**1. 选项一指什么？**\n- **A**. 改现有弹窗\n- **B（推荐）**. 复用同一套组件\n**2. 作用域选哪一处？**\n- **A（推荐）**. 仅当前页\n- **B**. 全局生效'), [['A：改现有弹窗', 'B：复用同一套组件*'], ['A：仅当前页*', 'B：全局生效']]);
  // FN-3：子选项整句加粗
  assert.deepEqual(opts('1. **按钮怎么接？**\n   - **A.（推荐）新增本机接口**：直接发送打印。\n   - **B. 调用浏览器打印框**：手动设置参数。'), [['A：新增本机接口：直接发送打印*', 'B：调用浏览器打印框：手动设置参数']]);
  // FN-4：带题号的小写字母 1a/1b
  assert.deepEqual(opts('1. **数据目录叫什么？**\n   - **1a（推荐）**：改成 `data/`。\n   - **1b**：沿用旧名。\n2. **重构什么时候做？**\n   - **2a（推荐）**：先做迁移再重构。\n   - **2b**：先重构再迁移。'), [['1a：改成 `data/`*', '1b：沿用旧名'], ['2a：先做迁移再重构*', '2b：先重构再迁移']]);
  // FN-5：方括号编号 + (Recommended)
  assert.deepEqual(opts('「自动推送」具体指哪种？\n- [1] (Recommended) 测试全过后自动推送\n- [2] 每次导出后直接推送\n- [3] 仅在明确指示时推送\n选哪个？'), [['选 1：测试全过后自动推送*', '选 2：每次导出后直接推送', '选 3：仅在明确指示时推送']]);
  // FN-6：BOLD_ITEM 加粗后带括号说明 + 问「哪一版」+ 末尾短附注行
  assert.deepEqual(opts('- **版 A（清爽）**：浅色背景。\n- **版 B**（深沉）：深色背景。\n你最喜欢哪一版？\n定下这一套风格后，我们再接着做下一组！'), [['版 A（清爽）', '版 B']]);
  assert.deepEqual(opts('要我直接发送吗？或者你自己看一眼再点发送也行。\n\n以后这类附件我都能直接处理了。'), [YN]);
});

test('快捷回复：开放题里夹着「或者 / 还是」不当选项，宁可不出', () => {
  // 「哪一个 / 哪个 / 什么」是在问开放题，切出来的半截不是可点的选项
  assert.deepEqual(quickRepliesFor('你现在用的是哪一个方案或者工具？'), []);
  assert.deepEqual(quickRepliesFor('这个字段填哪个值或者留空？'), []);
  assert.deepEqual(quickRepliesFor('先定哪一版还是全都要？你觉得呢？'), []);
  // 「你选 / 你倾向」是问话的开头，不该留在选项文字里
  assert.deepEqual(opts('你选甲还是乙？'), [['甲', '乙']]);
});

test('快捷回复：开放题后紧接的编号方案照旧出，不被开放题带跑', () => {
  // 末行「你倾向哪个？或者就维持现状？」是开放题，得退回到上面真正在给的两个方案
  assert.deepEqual(opts('我建议维持现状，理由有三点：\n\n- 第一，改动大。\n- 第二，已经上线。\n- 第三，收益不明显。\n\n如果你更想试新方案，我有两个办法：\n\n1. 小范围试点，观察一周。\n2. 全量替换，一步到位。\n\n你倾向哪个？或者就维持现状？'), [['选 1：小范围试点，观察一周', '选 2：全量替换，一步到位']]);
});

test('快捷回复：列了几版让「回个数字 / 看中哪个编号 / 选一个编号」的出「选 N」', () => {
  assert.deepEqual(opts('给你画了 4 版图标：\n\n- **1**：圆点配直线。\n- **2**：方块配曲线。\n- **3**：三角配波浪。\n- **4**：圆形配斜线。\n\n看中哪个编号告诉我，我马上换上！'), [['选 1：圆点配直线', '选 2：方块配曲线', '选 3：三角配波浪', '选 4：圆形配斜线']]);
  assert.deepEqual(opts('三版都画好了：\n\n- **1**：蓝色配白边。\n- **2**：红色配黑边。\n- **3**：绿色配金边。\n\n喜欢哪一版回个数字，我马上换上！'), [['选 1：蓝色配白边', '选 2：红色配黑边', '选 3：绿色配金边']]);
  assert.deepEqual(opts('候选如下：\n\n- **1**：方案甲。\n- **2**：方案乙。\n- **3**：方案丙。\n\n选一个编号我就直接换上。'), [['选 1：方案甲', '选 2：方案乙', '选 3：方案丙']]);
});

test('快捷回复：字母选项底下再挂一串子项、夹着开放题、题后还有附注，照样每题出选项', () => {
  const text = `准备好了，开工前有几个问题。

**要你定的问题**（每题标了推荐项）：

1. **素材不全**：清单里少了两段。
   - A. 你补上，我照着做
   - B.（推荐）按下面这套先做，你哪里不同意直接改：
     - 开头用空镜
     - 中间配示意图
     - 结尾回到人
2. **标题**：
   - A.（推荐）「第一个标题」
   - B.「第二个标题」
3. **人名怎么写**：字幕要用，正式写法是什么？
4. **配乐**：
   - A. 轻快的
   - B.（推荐）安静的

**另外说明两点**：

- 先做一版给你看，认可后再出别的尺寸。
- 只做到本地，不发布。`;
  assert.deepEqual(show(quickRepliesFor(text)), [
    ['素材不全', ['A：你补上，我照着做', 'B：按下面这套先做，你哪里不同意直接改*']],
    ['标题', ['A：「第一个标题」*', 'B：「第二个标题」']],
    ['人名怎么写', []],
    ['配乐', ['A：轻快的', 'B：安静的*']],
  ]);
});

test('快捷回复：编号题后面隔了一大段别的话、前面也没说是要定的问题：不当成在问', () => {
  const text = `做了这些：

1. **接口**：
   - A. 旧的
   - B. 新的
2. **页面**：
   - A. 左边
   - B. 右边

后来又查了一遍日志。
日志里没有报错。
服务也都起来了。
就这些。`;
  assert.deepEqual(quickRepliesFor(text), []);
});

test('快捷回复：有一题只给了一个字母选项：认不准，不出这种分组', () => {
  const text = '两件事要你定：\n1. **备份**：\n   - A. 每天\n2. **清理**：\n   - A.（推荐）每周\n   - B. 每月';
  assert.ok(!quickRepliesFor(text).some(g => g.key === '1' && g.options.length === 1));
});

test('快捷回复：前面明说要你定的问题、题里直接给「还是」，后面再跟附注也照样出选项', () => {
  const text = `有两个问题要你定：

1. 先做哪个：先做接口（推荐），还是先做页面？
2. 要不要顺手清掉旧数据？

另外说明三点：
- 改完会跑一遍测试。
- 不会动线上。
- 做完告诉你。`;
  assert.deepEqual(show(quickRepliesFor(text)), [
    ['先做哪个', ['先做接口*', '先做页面']],
    ['要不要顺手清掉旧数据', ['可以', '先不要']],
  ]);
});

test('快捷回复：编号题下挂不带字母的「- **做法（推荐）**：说明」「- 做法。」也是选项；问行不行的题出「可以 / 先不要」', () => {
  const text = `## 要你定的三件事

1. **报告用什么格式？**
   - **表格和图都要（推荐）**：一眼能比。
   - 只要文字。
2. **旧的那份要不要补？**
   - **补（推荐）**：只改说明，不动内容。
   - 不补，从下一份开始。
3. **上面那段写法行不行？** 行的话我就照着改。`;
  assert.deepEqual(show(quickRepliesFor(text)), [
    ['报告用什么格式', ['表格和图都要*', '只要文字']],
    ['旧的那份要不要补', ['补*', '不补，从下一份开始']],
    ['上面那段写法行不行', ['可以', '先不要']],
  ]);
});

test('快捷回复：编号说明下挂的「- 要点」不是选项（题不是问句）', () => {
  const text = `做完了：

1. **整理了目录**
   - 删掉了旧文件。
   - 合并了两份说明。
2. **补了测试**
   - 覆盖了空目录。`;
  assert.deepEqual(quickRepliesFor(text), []);
});
