// 界面语言：界面上的字在代码里写中文，设成英文时照这张对照表换（整段字一样的直接换，带名字、数字的按式子换）。
// 服务在最前面写上 window.CATBOX_LANG（GET /i18n.js，见 core/theme.mjs）；平台的页面在 <head> 里第一个引它。
// 页面上的字自己会换（连后来画上去的）；弹框（confirm、alert）的字用 catboxT() 包一下。
// 用户的内容（对话里的话、文件名）所在的元素标 translate="no"，不换。新加界面上的字，同时在这里补英文。
(() => {
  const qp = (() => { try { return new URLSearchParams(location.search).get('lang'); } catch { return ''; } })();
  const lang = (qp === 'en' || qp === 'zh') ? qp : (window.CATBOX_LANG === 'en' ? 'en' : 'zh');
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  const WORDS = {
    // 外壳
    '列表': 'Chats', '对话': 'Chat', '页面': 'Tabs', '界面': 'Tabs', '文件': 'Files', '服务': 'Services', '日志': 'Logs', '设备': 'Devices',
    '左栏宽度': 'Left column width', '中栏宽度': 'Middle column width', '收起左边两栏': 'Collapse left columns', '放出左边两栏': 'Expand left columns',
    '+ 新对话': '+ New chat', '新对话': 'New chat', '空白对话': 'Blank chat', '已建': 'Created', '模板': 'Template', '打开': 'Open', '归档是空的': 'Archive is empty', '恢复到原处': 'Restore', '彻底删除': 'Delete forever', '确认彻底删除': 'Confirm delete forever', '从本地删除': 'Delete locally', '确认从本地删除': 'Confirm delete locally', '移出列表': 'Remove from list', '本地已经删了，只在备份里有': 'Already deleted locally; only in backup', '没成功': 'Didn’t work', '归档里没有这一条': 'Not in the archive', '归档里的目录已经不在了': 'The archived folder is gone', '原来的位置已经有同名的目录了': 'A folder with the same name already exists there', '上级对话已经不在了': "The parent chat no longer exists", '原来的位置上已经有一段同名的新对话了，把那段归档后才能恢复这一段': 'A newer chat with the same name is in its place. Archive that one first, then restore this.', '这个目录已经是一段对话了': 'That folder is already a chat', '试用版不推送': 'Staging doesn’t push', '文件太大（最多 2 GB）': 'File too large (2 GB max)', '文件读不了': "Can't read this file", '来源不对': 'Invalid origin', '允许': 'Allow', '以后都允许': 'Always allow', '拒绝': 'Deny', '编辑': 'Edit', '保存中…': 'Saving…', '没有这份说明': 'No README found', '内容不能为空': 'Content cannot be empty', '读不了这个文件（文件夹要先打成压缩包）': 'Can’t read this file (zip folders first)', '试用版不删共用的东西': 'Staging doesn’t delete shared things', '试用版不改说明': 'Staging doesn’t edit READMEs', '试用版不起模板服务': 'Staging doesn’t start template services', '没连上，稍后再试': 'Couldn’t connect; try again later', 'CatBox 以外的目录只能在电脑上选': 'Folders outside CatBox can only be chosen on the computer itself', '只能在电脑上装': 'Can only be installed on the computer itself', '未命名设备': 'Unnamed device', '查询没有结果': 'The query returned nothing', '只能在本机写命令': 'Commands can only be written on the computer itself', '找不到这段对话的文件夹': 'Can’t find this chat’s folder', '上级对话也在归档里，先恢复上级': 'Its parent chat is archived too; restore the parent first', '没起来': 'Didn’t start', '对话清单文件（roots.json 或 catbox.json）坏了，先修好再改': 'A chat list file (roots.json or catbox.json) is broken; fix it first', '这段对话的待办文件坏了，先修好再改': 'This chat’s to-do file is broken; fix it first', '这段对话的定时任务文件坏了，先修好再改': 'This chat’s schedule file is broken; fix it first', '请求太大': 'Request too large', '请求格式不正确': 'Malformed request', '这段对话的 .catbox/chat.json 坏了，先修好再改': 'This chat’s .catbox/chat.json is broken; fix it first', '这个时间已经过了': 'That time has already passed', '这个时间永远到不了': 'That time never comes', '截止日期已经过了': 'The end date has already passed', '没有这个模板': 'No such template', '只能查询（SELECT），不能改': 'Queries only (SELECT); no changes', '没有 SQL': 'No SQL', '找不到数据库': 'Database not found', "对话服务没起来": "The chat service isn’t running", "没有这个对话": "No such chat", "桌面外壳没开，网页登录暂时用不了": "The desktop app isn’t open, so web sign-ins are unavailable for now", "没有这个连接": "No such connection", "这个连接没连着": "This connection isn’t connected", "这个连接没有令牌，网页登录请用 /api/connections/fetch": "This connection has no token; for web sign-ins use /api/connections/fetch", "缺端口或口令": "Missing port or token", "这个连接不用在这里登录": "This connection doesn’t sign in here", "没有这个网页登录连接": "No such web sign-in", "这个连接不能从 Chrome 导入": "This connection can’t be imported from Chrome", "没有可导入的 Cookie（主 Chrome 里没登录？）": "No cookies to import (not signed in in Chrome?)", "没有这一级": "No such level", "没有这份文档": "No such document", "文档太大": "Document too large", "Google Drive 尚未授权": "Google Drive isn’t authorized yet", "缺少 Google Drive OAuth 客户端凭据": "Missing Google Drive OAuth client credentials", "还没配 Google 客户端：跟猫窝说「帮我配好 Google 连接」": "No Google client set up yet. Ask the CatBox chat to “set up my Google connection”.", "这次授权已经过期，请重新点连接": "This authorization expired; click Connect again", "这一条不能删": "This item can’t be deleted", "当前系统暂不支持直接调用 lp 打印": "Printing with lp isn’t supported on this system", "缺少对话编号或文件路径": "Missing chat ID or file path", "找不到要打印的文件": "Can’t find the file to print", "只支持打印 PDF 文件": "Only PDF files can be printed", "打印机名称不合法": "Invalid printer name", "份数须为 1–10 整数": "Copies must be a whole number from 1 to 10", "纸张规格不合法": "Invalid paper size", "双面参数不合法": "Invalid duplex setting", "打印质量参数不合法": "Invalid print quality", "缩放参数不合法": "Invalid scaling", "这个服务不归平台起": "This service isn’t started by the platform", "目标对话不能为空": "Target chat can’t be empty", "消息内容不能为空": "Message can’t be empty", "不能给自己发跨对话消息": "Can’t send a cross-chat message to itself", "缺命令": "Missing command", "这个进程已经不在没人认领的列表里了": "This process is no longer in the unclaimed list", "技能编号不对": "Invalid skill ID", "没有这个技能": "No such skill", "没有这份文件": "No such file", "用量库已关": "Usage database is closed", "Token 数据库快照完整性校验失败": "Token database snapshot failed its integrity check", "清单里没有这个工具": "This tool isn’t in the list", "这台电脑上要用户自己装": "On this computer you need to install it yourself", "系统装的工具不在这里删": "System-installed tools aren’t removed here", "位置不对": "Wrong location", "不是装在 CatBox 里的，在这里删不掉": "Not installed inside CatBox, so it can’t be removed here", '层数太深了，不能再往下加': 'Too many levels; can’t nest deeper', '没有这个上级对话': 'That parent chat doesn’t exist', '名字不能空': 'Name can’t be empty', '平台自己不能改名': 'The platform itself can’t be renamed', '平台自己删不掉': 'The platform itself can’t be removed', '清单里找不到这一条': 'Not found in the list', '上级对话的清单已经不在了': 'The parent chat’s list is gone', '下级对话要有自己的目录': 'A sub-chat needs its own folder', '最上层的对话要给目录': 'A top-level chat needs a folder', '这个目录已经是一段对话了，换个名字或目录': 'That folder is already a chat; pick another name or folder', '新建': 'Create', '改名': 'Rename', '取消': 'Cancel', '好': 'OK', '删除': 'Delete', '归档': 'Archive', '隐藏': 'Hide', '取消隐藏': 'Unhide', '已隐藏': 'Hidden', '移除': 'Remove', '只给本机用': 'Only for this computer', '缺少本机请求标记': 'Missing the local request header', '找不到图片': 'Image not found', '地址不对': 'Bad address', '只能在本机起': 'Can only be started on this computer', '没有这份图片': 'No such image', '没有图标': 'No icon', '缺对话编号': 'Missing chat ID', '配对码不对或过期了': 'Wrong or expired pairing code', '这台设备还没配对': 'This device isn’t paired yet', '只接受本机访问': 'Only this computer can access this', '不支持的方法': 'Method not supported', '页面不存在': 'Page not found', '等太久了': 'Took too long', '它要问你，一次性的活答不了': 'It wants to ask you something, which a one-off task can’t answer', '命令里的引号没配对': 'Unmatched quote in the command', '命令是空的': 'The command is empty', 'Agent 的回答里没有 JSON': 'The agent’s answer has no JSON', '对话已经关了': 'The chat has been closed', '这一条还没有对话': 'This item has no chat yet', '没有这张图': 'No such image', 'Agent 已经退出': 'The agent has exited', 'Agent 一分钟没起来': 'The agent didn’t start within a minute', '这个 Agent 不支持命令行一键登录': 'This agent doesn’t support one-step sign-in from the command line', '清单里没有这一条': 'Not in the list', '没有这个 Agent': 'No such agent', '没有这个模型': 'No such model', '这一家不会生图': 'This agent can’t generate images', '没有这个文件': 'No such file', '没有这个目录': 'No such folder', '没有提示词': 'No prompt', '回到首页': 'Back to home', '这段对话已经不在了': 'This chat no longer exists', '不再提醒': "Don't ask again", '归档前先问一声': 'Ask before archiving',
    '目录': 'Folder', '放在哪': 'Place under', '最上层': 'Top level', '打不开这个目录': 'Can’t open this folder', '复制路径': 'Copy path', '找不到这个文件': 'File not found', '暂不支持预览此文件类型': 'Preview not supported for this file type', '仅显示前 512 KB': 'Showing first 512 KB only', '文件预览': 'File preview', '根目录': 'Root', '设计文档': 'Design docs', '空目录': 'Empty folder', '暂无文件': 'No files',
    '启动': 'Start', '停': 'Stop', '正在干': 'Working', '在跑': 'Running', '没在跑': 'Stopped', '收起日志': 'Hide logs', '这段对话没有服务': "No services",
    '手机和别的电脑': 'Phones and other computers', '连一台新的': 'Pair a new one', '更多': 'More', '清空对话，重新开一段': 'Clear the chat and start fresh', '去掉技能': 'Remove skill', '清空对话？': 'Clear the chat?', '正在干的会停下，这一段归档，重新开一段空白的。': 'Current work will stop. This chat is archived and a blank one starts.', '清空': 'Clear', '收起': 'Close', "怎么连？": "How to connect?", "收起说明": "Hide guide", "安卓": "Android", "要知道的": "Good to know", "手机上装 Tailscale，登录和这台电脑同一个账号，打开连接。": "Install Tailscale on the phone, sign in with the same account as this computer, and turn it on.", "在这里点「连一台新的」。": "Click \"Pair a new one\" here.", "用 Safari 打开下面第一条地址。": "Open the first address below in Safari.", "输入这里显示的 6 位数字。": "Enter the 6-digit code shown here.", "点 Safari 的「分享」→「添加到主屏幕」，以后从桌面图标打开。": "In Safari tap Share → Add to Home Screen, then open it from the home screen icon.", "手机上装 Tailscale，登录同一个账号，打开连接。": "Install Tailscale on the phone, sign in with the same account, and turn it on.", "手机用 USB 线连上电脑，跟 Agent 说「把猫窝 App 装到我手机上」，它会装好并配对（步骤见仓库里的 docs/phone.md）。": "Connect the phone to this computer with a USB cable and tell your agent \"Install the CatBox app on my phone\". It installs and pairs it (steps in docs/phone.md in the repo).", "不装 App 也行：在这里点「连一台新的」，用手机浏览器打开下面第一条链接。": "Or skip the app: click \"Pair a new one\" here and open the first link in the phone's browser.", "没装 Tailscale 只能在同一个 Wi‑Fi 里用；浏览器说「不是私密连接」时点「高级」再点「继续前往」。": "Without Tailscale it only works on the same Wi‑Fi. If the browser says the connection isn't private, tap \"Advanced\", then \"Proceed\".", "配对码 10 分钟内有效，只能用一次，过期了再点一次「连一台新的」。": "Codes last 10 minutes and work once. If one expires, click \"Pair a new one\" again.", "人不在家也能用，只要手机上的 Tailscale 开着。": "Works away from home too, as long as Tailscale is on on the phone.", "不用了的设备点「移除」，它就再也连不上了。": "Click \"Remove\" on a device you no longer use and it can no longer connect.",
    '猫窝': 'CatBox', '平台': 'Platform', '试用版': 'Staging', '草稿': 'Draft', '已发布': 'Published', '定时': 'Scheduled', '导航': 'Navigation', '主视图': 'Primary tabs', '总用量': 'Total tokens', 'Token 总用量': 'Total tokens',
    '未登录 · 去登录': 'Sign in', '未登录': 'Signed out', '去登录': 'Sign in', '重新登录': 'Sign in again', '请在浏览器完成登录…': 'Complete sign-in in browser…',
    '选择模型': 'Select model', '模型': 'Model', '思考强度': 'Reasoning effort', '质量': 'Quality', '默认': 'Default', '确认': 'Confirm', '正在读取各厂商余额…': 'Loading provider quotas…', '暂无额度数据': 'No quota data', '业务基座': 'Bases', '共享技能': 'Shared skills', '管理': 'Manage', '简介': 'About', '规范': 'Rules', '搜规范': 'Search rules', '规矩': 'Rules', '模板说明': 'Template guide', '做法': 'How-to', '总目录': 'Root', '没有对上的规范': 'No matching rules', '下级模板': 'Sub-templates', '空对话': 'Blank chat', '私有': 'Private', '设置、待办和定时、后台、Token、开发、简介': 'Settings, todos & schedules, Background, Token, Dev, About', '私有技能': 'Private skills', '用在': 'Used by', '没装': 'Not installed', '没人用': 'Unused', '自带': 'Own', '要用': 'Requires', '可单跑可组合': 'Standalone & composable',
    '额度用完时': 'When quota runs out', '顺序': 'Order', '等恢复后接着做': 'Wait, then continue', '换备用模型': 'Use backup models', '选备用模型': 'Choose backup models',
    'Agent 模型': 'Agent models', '对话模型': 'Chat models', '上下文窗口': 'Context window', '执行权限': 'Permissions', '每步先问': 'Ask before acting', '查看': 'View', '本地需要备份的数据': 'Local data to back up', '本地共': 'Total local', '上次备份失败': 'Last backup failed', '自备份': 'Self-managed', '设置与对话列表': 'Settings & chat list', '对话清单与归档的对话': 'Chat list & archived chats', '暂时算不出来': 'Unavailable right now',  '关闭': 'Close', '备份了哪些数据': 'What is backed up', '上次备份': 'Last backup', '还没备份过': 'No backups yet', 'Token 用量库': 'Token usage database', '各对话的上下文、文档、定时、待办': "Per-chat context, docs, schedules and todos", '弹窗': 'Popup', '生图模型': 'Image models', '暂无生图模型': 'No image models', '全选': 'Select all', '取消全选': 'Deselect all', '置顶': 'Pin to top', '展开下级': 'Expand', '收起下级': 'Collapse', '取消置顶': 'Unpin', '导出': 'Export', '试装': 'Trial install', '上线': 'Publish', '导到本机': 'Export locally', '处理中': 'Working…', '这一层没有要导出的包': 'Nothing to export at this level', '清单': 'Manifest', '包含': 'Includes', '排除': 'Excludes', '导到': 'Output', '仓库': 'Repository', '密钥与本机路径': 'Secrets & local paths', '私人词': 'Private words', '许可 MIT': 'License MIT', '缺 LICENSE': 'Missing LICENSE', '不是 MIT': 'Not MIT', '仅留默认': 'Default only', '暂无可用模型': 'No models available', '提交历史': 'Commit history', '推送远端': 'Push to remote', '推送中…': 'Pushing…', '暂无提交记录': 'No commits yet', '备份与仓库': 'Backup & Repository', '连接': 'Connections', '账号': 'Accounts', '兼容': 'Compatibility', '能用': 'Works', '能用有坑': 'Works, with caveats', '没测': 'Untested', '不行': "Doesn't work", '各家怎么用': 'How to use in each app', '状态': 'Status', '技能装在哪': 'Skill location', '界面怎么打开': 'How to open the UI', '已知的坑': 'Known issues', '模板在各家 App 里': 'Templates in each agent app', '猫窝接各家 Agent': 'Agents CatBox can run', '部分': 'Partial', '续接': 'Resume', '提问卡片': 'Question cards', '额度': 'Usage', '强度': 'Effort', '未连接': 'Not connected', '缺授权': 'Needs access', '闲置': 'Idle', '外壳未开': 'App not open', '授权': 'Authorize', '登录': 'Sign in', '确认删除': 'Confirm delete', '在用，确认删除': 'In use — confirm delete', '平台备份': 'Platform backup', '上下文': 'Context', '文档': 'Docs', '返回': 'Back', '本对话': 'This chat', '还差几样工具': 'A few tools are missing', '安装': 'Install', '正在装': 'Installing', '没装上': 'Install failed', '已装': 'Installed', '去下载': 'Download', '要在终端里跑': 'Run this in Terminal', '页面暂时打不开': 'Page unavailable', '没在运行': 'is not running', '启动服务': 'Start service', '页面还没生成': 'Page not generated yet', '的这个页面文件还不存在，生成后会自动显示。': "'s page file doesn't exist yet; it will appear here once generated.", '共享': 'Shared', '数据备份': 'Data backup', '代码仓库': 'Code repository', '已连接': 'Connected', '未配置': 'Not configured', '更改': 'Change', '已交给对话': 'Sent to chat', '上次失败': 'Last run failed', '平台数据': 'Platform data', '已删除': 'Deleted', '撤销': 'Undo', '设置与用量': 'Settings & usage', '聊天记录': 'Chat history', '对话里的文件': 'Files in chats', '对话档案': 'Chat archive', '对话数据': "Chat data", '历史': 'History', '背景任务': 'Background tasks', '等你回答': 'Waiting for you', '没有在跑的背景任务': 'No background tasks running', '没有这段对话': "No such chat", '还有对话在用，确认后再删': "Still used by a chat \u2014 confirm to delete", '没有在跑的 Agent': 'No agents running', '主服务': 'Main service', '对话服务': 'Chat service', '临时进程': 'Temporary processes', '没人认领': 'Unclaimed', '已退': 'Exited', '睡着': 'Asleep', '还没有 README': 'No README yet', '关于': 'About', '写一份': 'Write one', '对话在跑': 'Chat running', '后台命令': 'Background command', '盯着': 'Monitor', '工作流': 'Workflow', '定时回来': 'Scheduled return', '后台在等': 'Waiting in background', '测试中': 'Testing', '等回话': 'Awaiting reply', '搜对话': 'Search chats', '网页版': 'Web access', 'WebView 调试': 'WebView debugging', '开启': 'Enable', '未开启': 'Disabled', '地址': 'URL', '密码': 'Password', '重置密码': 'Reset password', '复制链接和密码': 'Copy link & password', '更多地址': 'More addresses', '外网入口未就绪': 'Remote access not ready', '密码不对': 'Wrong password', '密码错太多次，请稍后再试': 'Too many attempts, try again later', '暂不可用': 'Unavailable', '网页版密码登录未开启': 'Web password sign-in is off', '不支持网页版密码': 'Web password not supported', '密码至少 6 位': 'Password must be at least 6 characters',
'没有对上的对话': 'No matching chats', '没取到对话列表': "Couldn't load the chat list", '这个月没有记录': 'Nothing this month', '没搜到': 'No matches', '还没有对话记录': 'No chats yet', '读取中…': 'Loading…', '空': 'Empty',
    '按天': 'Daily', '按周': 'Weekly', '按月': 'Monthly', '其他历史': 'Other history', '用量趋势': 'Usage trend', 'Agent 分布': 'By Agent', '消耗构成': 'Breakdown', '对话分布': "By chat", '全部对话': "All chats", '总 Token': 'Total tokens', '净消耗（输入 + 输出）': 'Net (input + output)', '缓存命中': 'Cache hit', '缓存读取': 'Cache read', '缓存写入': 'Cache write', '净输入': 'Input', '输出': 'Output', '暂无 Token 记录': 'No token records yet', '暂无数据': 'No data',
    // 定时
    '新建定时任务': 'New scheduled task', '还没有定时任务': 'No scheduled tasks', '读不到定时任务': 'Can’t read scheduled tasks', '立即运行': 'Run now', '暂停': 'Pause', '恢复': 'Resume',
    '改': 'Edit', '记录': 'Runs', '收起记录': 'Hide runs', '存': 'Save', '名字': 'Name', '哪段对话': "Chat", '时间': 'When', '几点': 'Time', '哪天': 'Day',
    '隔几小时': 'Every (hours)', '隔几分钟': 'Every (minutes)', '什么时候': 'Date and time', '做什么': 'Does', '交给这段对话': "Send to this chat", '去对话': 'Open chat', '跑一条命令': 'Run a command',
    '到哪天为止': 'Until', '要它做什么': 'Instructions', '命令': 'Command',
    '每天': 'Daily', '每周': 'Weekly', '每隔几小时': 'Every few hours', '每隔几分钟': 'Every few minutes', '只一次': 'Once', '暂停了': 'Paused', '不再跑了': 'Done',
    '每小时': 'Hourly', '正在跑': 'Running', '还没跑过': 'Hasn’t run yet', '时间写得不对': 'Invalid time', '名字是空的': 'Name is empty', '截止日期写得不对': 'Invalid end date',
    '要么交给 Agent 做一件事，要么跑一条命令': 'Give either Agent instructions or a command', '这家 Agent 不能定时跑': 'This Agent can’t run on a schedule',
    '没有这个定时任务': 'No such scheduled task', '跑了太久，收掉了': 'Ran too long and was stopped', '手动停了': 'Stopped by hand', '做完了，结果在对话里': 'Done; see the chat for the result', '过了 90 分钟还在做，不再等了，结果看对话': 'Still running after 90 min; check the chat for results', 
    '周日': 'Sunday', '周一': 'Monday', '周二': 'Tuesday', '周三': 'Wednesday', '周四': 'Thursday', '周五': 'Friday', '周六': 'Saturday',
    // 平台的页
    '系统': 'System', '任务': 'Tasks', '设置': 'Settings', '通用': 'General', '皮肤': 'Theme', '跟随系统': 'System', '黑夜': 'Dark', '光明': 'Light', '浅色': 'Light', '深色': 'Dark', '语言': 'Language', '数据表': 'Table', '数据库文件': 'Database',
    '开发': 'Dev', '开发数据': 'Dev metrics', '待办': 'Todo', '讨论': 'Discuss', '发送中': 'Sending', '执行': 'Run', '执行中': 'Running', '准备中': 'Starting', '对话已停': 'Chat stopped', '后台在跑': 'Background running', '去这段对话': 'Go to this chat', '完成': 'Done', '等对话回话': 'Waiting on chat', '这段对话已经停了，待办还挂着：做完了就勾完成，没做完就退回': 'This chat has stopped but the to-do is still marked running: mark it done if it finished, or reset it', '更多执行方式': 'More ways to run', '子对话段数': 'Number of sub-chats', '在待办关联的对话下面新开几段子对话（用它的模型），把选中的待办平均分给它们同时做。': 'Opens a few sub-chats under the chat these todos belong to (same model) and splits the selected todos evenly among them to run in parallel.', '开始': 'Start', '在': 'In', '退回': 'Reset', '添加': 'Add', '已完成': 'Completed', '清除已完成': 'Clear done', '输入待办…': 'Add a todo…', '输入开发待办…': 'Add a dev todo…', '还没有任务': 'No tasks yet', '数据库': 'Databases', '崩溃': 'Crash', '错误': 'Error', '警告': 'Warning', '暂无异常日志': 'No crash or warning logs', '全部': 'All', '运行': 'Run', '正在查…': 'Running…', '暂未配置测试': 'No tests configured', '猫窝平台': 'Platform', '猫窝模板': 'Templates', '暂无数据库': 'No databases', '刷新': 'Refresh', '全屏': 'Full screen', '退出全屏': 'Exit full screen', '有更新': 'Update', '离线': 'Offline', '重试': 'Retry', '重新配对': 'Pair again', '换电脑': 'Switch computer', '添加电脑': 'Add computer', '电脑': 'Computers', '本机': 'This computer', '当前': 'Current', '切换': 'Switch', '连接远端电脑': 'Connect remote computer', '配对链接或远端地址（如 https://host:4502/p/...）': 'Pairing link or remote URL (e.g. https://host:4502/p/...)', '6 位配对码（贴链接可不填）': '6-digit code (optional with link)', '正在连接…': 'Connecting…', '确认移除': 'Confirm remove', '请输入配对链接或远端地址': 'Enter a pairing link or remote address', '只支持 https:// 远端地址': 'Remote URL must use https://', '远端地址必须使用 https://': 'Remote URL must use https://', '地址格式不正确': 'Invalid address', '配对码应为 6 位数字': 'Code must be 6 digits', '这是本机地址，无需重复添加': 'This is already your local computer', '已连上': 'Connected', '正在重试…': 'Retrying…', '正在重新连接…': 'Reconnecting…', '重启': 'Restart', '重启猫窝': 'Restart CatBox', '重启服务': 'Restart services', '电脑上的猫窝服务全部停掉再起来，App 不动': 'Stop all CatBox services on the computer and start them again; the app stays open', '让电脑上的猫窝 App 退出再自动打开，服务全部重起': 'Quit CatBox on the computer and reopen it, restarting all services', '重启电脑上的猫窝？电脑上的 App 会退出、停掉服务再自动打开，要一会儿；正在干活的对话会被打断，打开后接着做。电脑上的 App 没开着就只重启服务。': 'Restart CatBox on the computer? The app there quits, stops its services and reopens, which takes a moment; chats that are working get interrupted and carry on afterwards. If the app isn’t open there, only the services restart.', '重启服务？会把电脑上的猫窝服务全部停掉再起来，要一会儿；正在干活的对话会被打断，起来后接着做。': 'Restart services? All CatBox services on the computer stop and start again, which takes a moment; chats that are working get interrupted and carry on afterwards.', '没重启成功：连不上电脑': 'Restart failed: can’t reach the computer', '退出猫窝再自动打开，服务全部重起': 'Quit CatBox and reopen it, restarting all services', '重启猫窝？会先退出、停掉本机服务，再自动打开；正在干活的对话会被打断，打开后接着做。': 'Restart CatBox? It quits, stops the local services and reopens; chats that are working get interrupted and carry on after it reopens.', '还是连不上 · 点右上角再试': 'Still can’t connect · tap the top-right button to retry', '还是连不上': 'Still can’t connect', '离线中，连上后再发': 'Offline — send once connected', '离线 · 显示的是存下的内容': 'Offline · showing saved content', '服务端已更新，点此刷新': 'Server updated — tap to refresh', '未提交代码': 'Uncommitted', '未推送提交': 'Unpushed', '最近测试': 'Last test', '工作树': 'Worktrees',
    '测试': 'Tests', '代码': 'Code', '提交': 'Commit', '行覆盖率': 'Line coverage', '无头单测': 'Unit tests', '端到端测试': 'E2E tests', '覆盖矩阵': 'Coverage matrix', '耗时趋势': 'Latency trend',
    '模块覆盖率详情': 'Module coverage', '用例详情': 'Test case details', '无头单测 / 契约': 'Unit / Contract', '端到端（E2E）': 'E2E', '代码覆盖率': 'Coverage', 'Mac / 服务端': 'Mac / Server',
    '图片': 'Image', '各项检查': "Checks", '审的是导出到本机的那一份，只看会发出去的文件': "Reviews the local export, only files that would be published", '不该带的文件': "Files that must not ship", '本机路径与凭据': "Local paths & credentials", '密钥扫描': "Secret scan", '逐文件审查': "File-by-file review", '导出仓库自测': "Exported repos' own tests", '上线仓库历史': "Publish repo history", '按各 oss.json 把公开仓库导到本机': "Export the public repos locally per each oss.json", '钥匙、签名、数据库、视频、模型、个人数据目录、超过 5 MB 的文件': "Keys, signing files, databases, videos, models, personal data folders, files over 5 MB", '本机用户目录、个人邮箱、私钥、常见令牌和凭据字段': "Local home paths, personal email, private keys, common tokens and credential fields", '私人词表逐字查，和私人资料对照列出可疑词组': "Exact match against the private word list, plus suspicious phrases found in private notes", 'gitleaks 和 trufflehog 查各种密钥格式': "gitleaks and trufflehog check for secret formats", 'Agent 把每个文件读一遍，找真人名字、地点、账号、私人链接、安全漏洞和确定的 bug（没改的文件不再问）': "An agent reads every file for real names, places, accounts, private links, security holes and definite bugs (unchanged files are skipped)", '导出的每个仓库自己的测试全过': "Each exported repo passes its own tests", '三档测试': 'Test tiers', '推送': 'Push', '导出测试': 'Export test', '审核': 'Review', '优化': 'Optimize', '模拟': 'Simulate', '三步': 'Three steps', '停止条件': 'Stop when', '照顺序': 'in order', '找到的问题': 'Issues found', '已修': 'Fixed', '待议': 'To discuss', '可执行': 'Actionable', '转待办': 'Move to to-do', '转待议': 'Move to discuss', '推荐': 'Recommended', '我': 'You', '回应': 'Reply', '输入决定直接转待办，或追问继续讨论…': 'Type a decision, or ask a question…', '缺少待办编号': 'Missing todo ID', '请先选一个选项或输入想法': 'Pick an option or enter a message first', '找不到这条待办': 'Todo not found', '这条待办已不在待议里': 'This todo is no longer open for discussion', '没有可用的 Agent': 'No available Agent', '暂时连不上 Agent，可点「转可执行」手动确认': 'Could not reach Agent; click Make actionable to confirm manually', '选定的对话正开在 Claude 应用里，没发进去': 'The selected chat is open in the Claude app and could not be reached', '没能发进选定的对话': 'Could not send to the selected chat', '正在思考中，请稍等': 'Already thinking, please wait', '选定的对话正在等你回答，先处理完或换一个对话': 'The selected chat is waiting for your answer — handle it first or pick another chat', '选定的对话出错或已关闭，未收到回应': 'The selected chat errored or closed before replying', '等待回应超时，可重试或换一个对话': 'Timed out waiting for a reply — retry or pick another chat', '执行对话': 'Target chat', '测了哪些': 'What was tested', '测些什么': 'What it covers', '正在测': 'Testing now', '提交档（npm test）': 'Commit tier (npm test)', '核心那批': 'Core set', '一起跑、计时，按上次耗时从长到短排': 'Run together and timed, longest first', '这次改动碰到的推送档测试': 'Push-tier tests touched by this change', '提交档': 'Commit tier', '推送档自动测试': 'Push-tier tests', '模板的推送档': 'Template push tiers', '另外几项检查': 'Extra checks', '英文界面巡检': 'English UI audit', '攻击测试': 'Attack test', '导出体检': 'Export check', '历史体检': 'History check', '临时实例里各系统页面切英文，拦残留中文、按钮折行和横向溢出': 'System pages in English on a scratch instance: no leftover Chinese, wrapped buttons or overflow', '另起一套开着外面的口，从局域网试未授权访问': 'A separate instance with the outside port open, probed from the LAN for unauthorized access', '导出各公开仓库：私人词一个不带出去，导出的仓库自己的测试全过': 'Export each public repo: no private words leak, and its own tests pass', '本机要推的公开仓库全部分支、标签、作者、提交说明里没有私人词和密钥': 'No private words or secrets in any branch, tag, author or commit message of the public repos to push', '规定动作': 'Required checks', '自由发挥': 'Free exploration', '测试文件': 'Test files', '没有这一档': 'No such tier', '各步': 'Steps', '没过的': 'Failed', '推送档': 'Push tier', '跟着跑的推送档测试（不计时）': 'Push-tier tests run along (not timed)', '最慢的几条': 'Slowest', '没有这一次的记录': 'No record of this run', '测试详情': 'Test run', '覆盖率': 'Coverage', '加载中…': 'Loading…', '档位': 'Tier', '最近一次': 'Last run', '结果': 'Result', '这份代码': 'This code', '测的就是它': 'Up to date', '只跑了一部分': 'Partial', '改过了，要重测': 'Needs rerun', '契约 + 真机': 'Contract + Device', '未接入': 'Not set up', '未记录': 'Not recorded', '未跑过': 'Not run', '总提交': 'Total commits', '跑一次测试生成': 'Run tests to measure',
    '技能': 'Skills', '依赖': 'Dependencies', '可选': 'Optional', '暂无外部工具依赖': 'No external tool dependencies', '暂无技能': 'No skills', '技能总数': 'Total skills', '工具技能': 'Tool skills', '总占用': 'Total size', '同步到各 Agent': 'Sync to Agents', '同步中': 'Syncing', '三家 Agent 共用': 'Shared across Agents', '独立目录存储': 'Standalone folders', '暂无': 'None',
    '干净': 'Clean', '0 个改动': '0 changes', '已同步': 'Synced', '无远端': 'No remote', '没跑过': 'Never run', '测试耗时': 'Test duration', '还没有测试记录': 'No test runs yet',
    '未提交改动': 'Uncommitted changes', '新文件': 'New', '最近提交': 'Recent commits', '全部已推送': 'All pushed', '未推送': 'Unpushed', '失败': 'Failed', '提交详情': 'Commit', '提交编号不对': 'Invalid commit hash', '找不到这条提交': 'Commit not found', '改动文件': 'Changed files', '代码差异': 'Diff', '展开全部': 'Expand all', '折叠全部': 'Collapse all', '二进制': 'Binary', '二进制文件变更': 'Binary file changed', '无文本差异': 'No text diff', '差异过长，已截断显示': 'Diff truncated for display',
    '存储': 'Storage', '磁盘': 'Disk', '生图能用': 'Image generation available', '用完了': 'Used up', '按对话': 'By chat', '按种类': 'By kind', '其余': 'Rest', '其他已用': 'Other used', '可用': 'Free', '工具': 'Tools', '重新数': 'Recount', '正在数': 'Counting', '删': 'Delete', '还没有占空间的文件': 'No files yet',
    'Agent 命令行': 'Agent CLIs', '命令行工具（Homebrew）': 'Command-line tools (Homebrew)', '共享工具': 'Shared tools', '缓存': 'Caches',
    'CatBox 应用': 'CatBox app', '平台程序': 'Platform program', '平台的数据': 'Platform data', '废纸篓': 'Trash', '对话文件夹里的其余文件': "Other files in the chat folder",
    '对话大模型': 'Chat LLM', '看图对话大模型': 'Vision chat LLM', '看图说话': 'Image captioning', '文字转语音': 'Text to speech', '语音转文字': 'Speech to text',
    '文字生图': 'Text to image', '改图': 'Image editing', '图片生成 3D 模型': 'Image to 3D', '图片生成 3D 模型工具': 'Image-to-3D tool', '文字生成 3D 模型': 'Text to 3D', '生成声音': 'Audio generation',
    '生成音乐': 'Music generation', '歌声合成': 'Singing voice synthesis', '歌声合成的预处理': 'Singing voice preprocessing', '歌声与音色转换': 'Voice & singing conversion', '声音降噪': 'Audio denoising', '口播降噪': 'Voice denoising', '人声分离': 'Vocal separation', '人像抠像': 'Portrait matting', '文字生成视频': 'Text to video',
    '图片生成视频': 'Image to video', '文本向量': 'Text embeddings', '抠图分割': 'Segmentation', '物体检测': 'Object detection', '深度估计': 'Depth estimation',
    '声音处理': 'Audio processing', '翻译': 'Translation', '人声检测': 'Voice activity detection', '图片分类': 'Image classification', '图文匹配': 'Image-text matching',
    '声音分类': 'Audio classification', '用途不明': 'Unknown use',
    // 对话页
    '说': 'Message', '输入框高度': 'Input height', '添加文件': 'Add files', '语音输入': 'Voice input', '识别中': 'Transcribing', '到底部': 'Jump to latest', '发送': 'Send', '其他': 'Other', '停下': 'Stop', '重开': 'Restart', '换': 'Switch', '好几分钟没动静了': 'No activity for several minutes',
    '当前环境不支持语音输入': 'Voice input is not supported here', '语音识别失败': 'Speech recognition failed', '没有麦克风权限': 'Microphone permission denied',
    '厂商': 'Vendor', '模型和强度': 'Model and effort', '生图': 'Image generation', '5 小时': '5-hour', '本地 (Z-Image)': 'Local (Z-Image)', '本地运行 · 无额度限制': 'Runs locally · no quota', '模型和生图': 'Model & image', '拿掉': 'Remove', '关上': 'Close', '复制': 'Copy', '已复制': 'Copied',
    'Goose (本地)': 'Goose (local)', 'Homebrew 下载缓存': 'Homebrew download cache', 'npm 缓存': 'npm cache', 'pip 缓存': 'pip cache', 'uv 缓存': 'uv cache', 'Playwright 浏览器': 'Playwright browsers', 'Electron 下载缓存': 'Electron download cache', '未配置云端备份': 'No cloud backup set up', '还没有备份': 'No backup yet', 'Time Machine 等整机备份': 'Whole-computer backup (Time Machine, etc.)', '文件夹': 'Folder', '整机备份': 'Whole-computer backup', '保存': 'Save', '没存上，稍后再试': "Couldn't save, try again later", '要写完整的文件夹路径': 'Enter the full folder path', '这个文件夹不存在': "This folder doesn't exist", '这不是文件夹': 'This is not a folder', '这个文件夹写不进去': "Can't write to this folder", '不能选 CatBox 里面的文件夹': "Can't use a folder inside CatBox", '只能在这台电脑上选': 'Only on this computer', '不认得这种备份': 'Unknown backup type', '定时任务没起来': 'Schedules are not running', '备份在设置里直接选': 'Pick the backup in Settings', '未配置远端仓库': 'No remote repository set up', '每小时增量快照，两天内每小时、一个月内每天、三个月内每周、再往前每月一张永久保留': 'Hourly incremental snapshots: hourly for two days, daily for a month, weekly for three months, then one a month kept forever', '这台电脑上没有终端方式，请在设置里选一个能对话的 Agent': 'Terminal mode isn\u2019t available on this computer. Pick an agent that supports chat in Settings.', '欢迎来到猫窝': 'Welcome to CatBox', 'Agent 会直接动手': 'Agents act without asking', '现在：每一步先问你': 'Now: asks you before each step', '跑命令、改文件之前，Agent 会先停下来等你同意。': 'Before running commands or changing files, the agent stops and waits for your OK.', '默认不逐步问你：跑命令、改文件、装软件都直接做，权限和你自己在终端里一样。想让它每一步先问你同意，点下面切换，以后在「设置」里也能改。': 'By default agents don’t ask first: they run commands, change files and install software with the same rights you have in a terminal. To have them ask before each step, switch below; you can change this later in Settings.', '改成每步先问': 'Ask before each step', '改回直接动手': 'Act without asking', '没改成，到「设置」里再试': 'Couldn’t change it; try again in Settings', '每段对话一个文件夹，干活的是你电脑上装好的 Agent，右边是这段对话的页面。': "Each chat has its own folder. The work is done by the agents installed on your computer, and the right side shows the chat’s pages.",
    '用哪家 Agent': 'Pick an agent', '正在查本机装了哪些 Agent…': 'Checking which agents are installed…', '找到了：': 'Found: ', '。输入框下面随时可以换。': '. Switch any time below the input box.',
    '还没找到能用的 Agent。装一个，在终端里运行一次登录，再刷新这个页面：': 'No agent found yet. Install one, sign in once in Terminal, then refresh this page:',
    '开一段新对话': 'Start a new chat', '选一个装好的模板，右边会自动出现它的页面：': 'Pick an installed template; its pages appear on the right:', '新对话：': 'New chat: ',
    '还没装模板。跟 Agent 说一声，它就装上，装好的模板会出现在这里：': 'No templates installed yet. Ask the agent and it installs one; installed templates show up here:',
    '帮我装上旅游模板（github.com/guigulaoshi/travelcat）': 'Install the Travel template for me (github.com/guigulaoshi/travelcat)',
    '帮我装上自媒体模板（github.com/guigulaoshi/cupcat）': 'Install the Creator template for me (github.com/guigulaoshi/cupcat)',
    '开一段空白对话': 'Start a blank chat',
    'Agent 在这段对话的文件夹里干活，右边是它的页面。': "The agent works in this chat’s folder, and the right side shows its pages.",
    '输入框下面随时可以换 Agent、模型和强度：难的活用强的，简单的用快的、省额度。换了这张卡还在，说了第一句话才收起。': 'Switch the agent, model and effort below the input box any time: stronger for hard work, faster for simple tasks to save quota. This card stays when you switch and goes away after your first message.',
    '让它记住这段对话': "Make it remember this chat", '规矩、做到哪了、常用资料记在这段对话的长期上下文里，每次开口前它都会先读，清空对话、换 Agent 也接得上。直接说「记下来：……」就行。': "Rules, progress and key links live in this chat’s long-term context. The agent reads it before every reply, so clearing the chat or switching agents loses nothing. Just say “Remember: …”.",
    '这是一段下级对话，想做什么直接说就行。': "This is a sub-chat. Tell me what you’d like to do.",
    '现在做到哪了？': "Where are we at?", '加个待办：': 'Add a todo: ', '先问一句': 'Ask something', '猫窝能帮我做什么？': 'What can CatBox do for me?', '帮我新建一段对话：规划 4 月去京都玩 3 天': "Start a new chat for me: plan 3 days in Kyoto in April",
    'Agent 退出了': 'Agent exited', '正在打开': 'Opening', '正在恢复': 'Resuming', '正在加载记录': 'Loading history', '没能打开': 'Couldn’t open', '重新打开': 'Reopen', '再试一次': 'Try again',
    '对话服务重连中…': 'Reconnecting to chat service…', '连接断开，正在重连…': 'Disconnected, reconnecting…',
    '对话服务重启，上一轮执行被中断；已重新接上，如需继续请直接发消息': 'Chat service restarted and interrupted the previous turn; reconnected—send a message to continue',
    '这段对话正在 Claude 应用里': 'This chat is open in the Claude app', '接过来': 'Take over', '确定': 'Confirm', '要权限': 'Permission', '默认模型': 'Default model',
    '批计划 · 已回答': 'Plan · answered', '批计划': 'Plan', '批准': 'Approve', '再想想': 'Not yet',
    '最小': 'minimal', '低': 'low', '中': 'medium', '高': 'high', '超高': 'xhigh', '最高': 'max', '极致': 'ultra',
    // 常见的项目页签
    '剪辑': 'Edit', '视频': 'Video', '录像': 'Recordings', '电脑直播': 'Desktop live', '直播记录': 'Live history', '数据': 'Data', '行程': 'Itinerary', '学习': 'Study',
    // 本机与试用版限制提示
    '禁止经代理关闭对话服务': 'Stopping the chat service via proxy is not allowed',
    '只能在这台电脑上改命令': 'Commands can only be changed on this computer',
    '只能在这台电脑上登录': 'Sign-in is only available on this computer',
    '只能在这台电脑上推送': 'Git push is only available on this computer',
    '只能在这台电脑上清理': 'Cleanup is only available on this computer',
    '只能在这台电脑上同步': 'Syncing skills is only available on this computer',
    '只能在这台电脑上删': 'Removing skills is only available on this computer',
    '只能在本机操作': 'This action is only available on this computer',
    '试用版不停模板服务': 'Staging does not stop template services',
    '试用版不同步共用的东西': 'Staging does not sync shared skills',
    '试用版不停本机残留进程': 'Staging does not stop host orphan processes',
    '试用版不改备份设置': 'Staging does not change backup settings',
    '数据文件损坏，已停止写入以防覆盖': 'Data file is corrupted; write aborted to prevent overwrite',
    '推送失败': 'Push failed',
    '切换失败': 'Switch failed',
    '没能发出去，请再试一次': "Couldn't send, please try again",
    '没能重开，请再试一次': "Couldn't restart, please try again",
    '后台任务详情': 'Background Tasks',
    '运行详情': 'Running Tasks',
    '前台': 'Foreground',
    '后台': 'Background',
    '后台 · 测试中': 'Background · Testing',
    '后台 · 子 Agent': 'Background · Subagent',
    '切换中': 'Switching',
    '等待切换': 'Switch queued',
    '正在切换模型…': 'Switching model…',
    '正在切换到': 'Switching to',
    '本轮结束后换成': 'After this turn, switch to',
    '后台任务结束后换成': 'After background tasks, switch to',
    '思考中…': 'Thinking…',
    '正在回复': 'Replying…',
    '当前任务已全部结束': 'All tasks finished',
    '当前没有运行中的任务': 'No tasks running',
    '后台任务已全部结束': 'All background tasks finished',
    '当前没有后台任务': 'No background tasks running',
    '后台任务': 'Background task',
    '子 Agent': 'Subagent',
    '剩余': 'Left',
    '完整日志': 'Full log',
    '跳到对话': 'Open chat',
    '当前步骤': 'Current step',
    '最新进展': 'Latest update',
    '实时输出': 'Live output',
    '预定时间': 'Scheduled time',
    '请先选择待办': 'Select at least one to-do first',
    '对话打不开': 'Could not open chat',
    '发送到对话失败': 'Failed to send to chat',
    '谷歌没给长期钥匙': 'Google did not issue a refresh token',
    '刷新令牌失败': 'Failed to refresh token',
    '对话服务未连接': 'Chat server is not connected',
    '重载失败': 'Reload failed',
    '打印失败': 'Print failed',
    '禁止跨站请求': 'Cross-origin request blocked',
    '不转发到平台自己的端口': 'Cannot proxy to CatBox internal port',
    '端口没在任何对话里登记': 'Port is not registered in any chat',
    '服务没开或连不上': 'Service is not running or unreachable',
    '没找到本机语音模型（whisper-ggml）': 'Local speech model (whisper-ggml) not found',
    '口令不对': 'Invalid token',
    '请从 CatBox 的页面打开': 'Open this from CatBox',
    '编号不对': 'Invalid ID',
    '这一条还没有会话': 'No active session for this chat',
    '没有这个页面': 'Page not found',
    'Claude 起不来': 'Could not start Claude',
    '拒绝了': 'Declined',
    '出错了': 'Something went wrong',
    '退出了': 'Exited',
    '没装 Tailscale': 'Tailscale is not installed',
  };
  const WEEK = { 周日: 'Sun', 周一: 'Mon', 周二: 'Tue', 周三: 'Wed', 周四: 'Thu', 周五: 'Fri', 周六: 'Sat' };
  const word = s => WORDS[s] ?? s;
  // 今天 05:30、12月13日 05:30 这种时刻
  const when = t => t.replace(/^今天/, 'today').replace(/^明天/, 'tomorrow').replace(/^昨天/, 'yesterday').replace(/^(\d+)月(\d+)日/, (_, m, d) => `${m}/${d}`);
  const SHAPES = [
    [/^上次 (\d+\/\d+ \d+:\d+)$/, (_, t) => `Last: ${t}`],
    [/^离线 · 显示的是 (.+) 存下的内容$/, (_, t) => `Offline · showing content saved at ${t}`],
    [/^删除「(.+)」？它的目录会放进废纸篓。$/, (_, n) => `Delete “${n}”? Its folder goes to the Trash.`],
    [/^把「(.+)」从树上拿掉？目录不动。$/, (_, n) => `Remove “${n}” from the tree? The folder stays.`],
    [/^归档「(.+)」？它和它的对话 30 天后从本地删除，之前能从左栏底下的「归档」恢复，之后只能从备份里找回。$/, (_, n) => `Archive “${n}”? It and its chat will be deleted locally after 30 days. Until then you can restore it from Archive at the bottom of the left column; after that, only from your backup.`],
    [/^移除「(.+)」？手机上不再记它，以后要连得重新配对。$/, (_, n) => `Remove “${n}”? This phone forgets it; you'll need to pair again to connect.`],
    [/^归档「(.+)」？只从树上拿掉，目录不动，30 天内能从左栏底下的「归档」放回来。$/, (_, n) => `Archive “${n}”? It's only removed from the tree; the folder stays, and you can put it back from Archive at the bottom of the left column within 30 days.`],
    [/^(\d+)月(\d+)日 (\d\d:\d\d) 归档 · 本地还留 (\d+) 天( · 连同 (\d+) 个下级对话)?$/, (_, m, d, t, n, sub, k) => `Archived ${m}/${d} ${t} · ${n} days left locally${sub ? ` · with ${k} sub-chats` : ''}`],
    [/^(\d+)月(\d+)日 (\d\d:\d\d) 归档 · 本地已删除，只在备份里有( · 连同 (\d+) 个下级对话)?$/, (_, m, d, t, sub, k) => `Archived ${m}/${d} ${t} · Deleted locally, only in backup${sub ? ` · with ${k} sub-chats` : ''}`],
    [/^放在「(.+)」下面$/, (_, n) => `Under “${n}”`], [/^查询超过 (\d+(?:\.\d+)?) 秒，已停止$/, (_, n) => `Query ran over ${n} s and was stopped`], [/^模板「(.+)」需要放在「(.+)」下面$/, (_, a, b) => `The “${a}” template has to go under “${b}”`], [/^模板「(.+)」还要装模板「(.+)」才能用$/, (_, a, b) => `The “${a}” template also needs the “${b}” template installed`], [/^这里最多只能建 (\d+) 个「(.+)」$/, (_, n, t) => `Only ${n} “${t}” allowed here`], [/^这里最多只能有 (\d+) 个「(.+)」，先把现在那个归档再恢复这一个$/, (_, n, t) => `Only ${n} “${t}” allowed here; archive the current one before restoring this one`], [/^还有 (\d+) 个没列出$/, (_, n) => `${n} more not listed`],
    [/^移除「(.+)」？$/, (_, n) => `Remove “${n}”?`],
    [/^上次连 (.+)$/, (_, t) => `Last seen ${t}`],
    [/^出错了（(\d+)）$/, (_, c) => `Something went wrong (${c})`],
    [/^端口 (\d+)$/, (_, p) => `Port ${p}`],
    [/^端口 (\d+) · (.+)$/, (_, p, rest) => `Port ${p} · ${word(rest)}`],
    [/^跑了 (\d+(?::\d\d){1,2})$/, (_, t) => `Running ${t}`],
    [/^第 (\d+) 步$/, (_, n) => `Step ${n}`],
    [/^还要约 (\d+) 分钟$/, (_, n) => `About ${n} min left`],
    [/^还要约 (\d+) 小时 (\d+) 分钟$/, (_, h, m) => `About ${h} h ${m} min left`],
    [/^比平时多了 (\d+) 分钟$/, (_, n) => `${n} min over usual`],
    [/^比平时多了 (\d+) 小时 (\d+) 分钟$/, (_, h, m) => `${h} h ${m} min over usual`],
    [/^(\d+) 分钟后$/, (_, n) => `in ${n} min`],
    [/^(\d+) 小时 (\d+) 分钟后$/, (_, h, m) => `in ${h} h ${m} min`],
    [/^跑了 (\d+) (天|小时|分钟)$/, (_, n, u) => `Running ${n} ${{ 天: 'day', 小时: 'hour', 分钟: 'minute' }[u]}${n === '1' ? '' : 's'}`],
    [/^共 (\d+) 步$/, (_, n) => `${n} steps`],
    [/^输入 ([^\s]+) · 输出 ([^\s]+)$/, (_, a, b) => `In ${a} · Out ${b}`],
    [/^总计 ([^\s]+) · 净消耗 ([^\s]+)$/, (_, a, b) => `Total ${a} · Net ${b}`],
    [/^缓存读 ([^\s]+) · 写 ([^\s]+)（共 ([^）]+)）$/, (_, a, b, c) => `Cache read ${a} · write ${b} (${c} total)`],
    [/^(.+) · (\d+) 个未提交$/, (_, a, n) => `${word(a)} · ${n} uncommitted`],
    [/^(\d+) 个未提交$/, (_, n) => `${n} uncommitted`],
    [/^含 (\d+) 个业务基座$/, (_, n) => `Includes ${n} base${n === '1' ? '' : 's'}`],
    [/^(\d+) 个月 · (.+)$/, (_, n, z) => `${n} months · ${z}`],
    [/^(\d+) 个月$/, (_, n) => `${n} months`],
    [/^用了 (\d+) 步工具$/, (_, n) => `${n} tool step${n === '1' ? '' : 's'}`],
    [/^未完成 (\d+)$/, (_, n) => `${n} open`],
    [/^清除全部已完成 (\d+)$/, (_, n) => `Clear all done (${n})`],
    [/^在跑 (\d+)$/, (_, n) => `${n} running`],
    [/^上次导出 (.+)$/, (_, t) => `Last exported ${t}`],
    [/^约 (\d+) MB$/, (_, n) => `About ${n} MB`],
    [/^没装上：(.+)$/, (_, e) => `Install failed: ${e.replace(/^退出码 (-?\d+)$/, 'exit code $1').replace(/^装完了但还是找不到$/, 'installed but still not found')}`],
    [/^密钥与本机路径 (\d+) 处$/, (_, n) => `Secrets & local paths: ${n}`],
    [/^私人词 (\d+) 处$/, (_, n) => `Private words: ${n}`],
    [/^试装通过 (.+)$/, (_, t) => `Trial passed ${t}`],
    [/^试装有问题 (.+)$/, (_, t) => `Trial found issues ${t}`],
    [/^已上线 (.+)$/, (_, t) => `Published ${t}`],
    [/^讨论 \((\d+)\)$/, (_, n) => `Discuss (${n})`],
    [/^执行 \((\d+)\)$/, (_, n) => `Run (${n})`],
    [/^(\d+) 段$/, (_, n) => `${n} chat${n === '1' ? '' : 's'}`],
    [/^每段 (\d+) 条$/, (_, n) => `${n} todo${n === '1' ? '' : 's'} each`],
    [/^每段 (\d+)–(\d+) 条$/, (_, a, b) => `${a}–${b} todos each`],
    [/^(.+) · (.+) · 每小时增量快照，两天内每小时、一个月内每天、三个月内每周、再往前每月一张永久保留$/, (_, a, b) => `${a} · ${b} · hourly incremental snapshots: hourly for 2 days, daily for a month, weekly for 3 months, monthly kept forever`],
    [/^(\d+) 份 · 最新 (.+)$/, (_, n, z) => `${n} copies · latest ${z}`],
    [/^（收起了 (\d+) 个）$/, (_, n) => `(${n} hidden)`],
    [/^（折叠了 (\d+) 个）$/, (_, n) => `(${n} collapsed)`],
    [/^(草稿|定时)：(.+)$/, (_, g, n) => `${word(g)}: ${n}`],
    [/^等 (\d+) 步$/, (_, n) => `${n} steps`],
    [/^(.+) · 已回答$/, (_, q) => `${word(q)} · answered`],
    [/^换成 (.+)？$/, (_, n) => `Switch to ${n}?`],
    [/^换成 (.+)，强度(最小|低|中|高|超高|最高|极致)$/, (_, n, e) => `Switched to ${word(n)}, effort ${word(e).toLowerCase()}`],
    [/^换成 (.+)$/, (_, n) => `Switched to ${word(n)}`],
    [/^(正在干的会停下，)?这一段写好交接稿交给 (.+) 接着做。$/, (_, busy, n) => `${busy ? 'The current work will stop. ' : ''}A handoff note will be written for ${n} to continue.`],
    [/^生图用完了(?: · (.+))?$/, (_, at) => `Image generation used up${at ? ` · ${at}` : ''}`],
    [/^(5 小时|每周)还剩 (\d+)%(?:，(.+) 恢复)?$/, (_, w, p, at) => `${w === '每周' ? 'Weekly' : '5-hour'}: ${p}% left${at ? `, resets ${at.replace(/周./, d => WEEK[d] || d)}` : ''}`],
    [/^(.+) 每周还剩 (\d+)%(?:，(.+) 恢复)?$/, (_, n, p, at) => `${n} weekly: ${p}% left${at ? `, resets ${at.replace(/周./, d => WEEK[d] || d)}` : ''}`],
    [/^生图还剩 (\d+)%(?:，(.+) 恢复)?$/, (_, p, at) => `Image generation: ${p}% left${at ? `, resets ${at.replace(/周./, d => WEEK[d] || d)}` : ''}`],
    [/^(.+) · (最小|低|中|高|超高|最高|极致)$/, (_, m, e) => `${m} · ${word(e)}`],
    [/^（贴了(一张图|一个 PDF|一个文件)：(.+)）$/, (_, k, f) => `(attached ${k === '一张图' ? 'an image' : k === '一个 PDF' ? 'a PDF' : 'a file'}: ${f})`],
    [/^ ?〔图 (\d+) 张〕$/, (_, n) => ` [${n} image${n === '1' ? '' : 's'}]`],
    [/^还剩 (.+)$/, (_, s) => `${s} free`],
    [/^共 (.+)，用了 (.+)$/, (_, a, b) => `${a} total, ${b} used`],
    [/^下面这些占 (.+)$/, (_, c) => `listed below: ${c}`],
    [/^(\d+) 样$/, (_, n) => `${n} items`],
    [/^(\d+) 个文件$/, (_, n) => `${n} files`],
    [/^(\d+) 个$/, (_, n) => `${n}`],
    [/^(\d+) 个未推送$/, (_, n) => `${n} unpushed`],
    [/^(\d+)\/(\d+) 通过$/, (_, a, b) => `${a}/${b} passed`],
    [/^(\d+) 通过$/, (_, a) => `${a} passed`],
    [/^(\d+) 失败$/, (_, a) => `${a} failed`],
    [/^(\d+) 跳过$/, (_, a) => `${a} skipped`],
    [/^(.+) · (\d+) 个问题$/, (_, a, n) => `${a} · ${n} issues`],
    [/^· (\d+) 跳过$/, (_, a) => `· ${a} skipped`],
    [/^(\d+) 条$/, (_, a) => `${a}`],
    [/^共 (\d+) 条无头单测$/, (_, a) => `${a} unit tests total`],
    [/^(\d+) 端已验$/, (_, a) => `${a} platform(s) verified`],
    [/^近 (\d+) 次均值 (.+)$/, (_, n, d) => `Last ${n} avg ${d}`],
    [/^函数 (.+) · 分支 (.+)$/, (_, f, b) => `Funcs ${f} · Branch ${b}`],
    [/^函数 (.+)$/, (_, f) => `Funcs ${f}`],
    [/^(\d+) 个文件 · 行 (.+)$/, (_, n, p) => `${n} files · ${p} lines`],
    [/^(\d+) 条 · 按耗时排序$/, (_, n) => `${n} cases · by duration`],
    [/^(\d+)\/(\d+) 已全同步$/, (_, a, b) => `${a}/${b} synced`],
    [/^模板：(.+)（已建）$/, (_, n) => `Template: ${one(n)} (exists)`],
    [/^模板：(.+)$/, (_, n) => `Template: ${one(n)}`],
    [/^把技能「(.+)」移到废纸篓？$/, (_, n) => `Move skill “${n}” to the Trash?`],
    [/^进行中 (\d+)$/, (_, n) => `In progress ${n}`],
    [/^待办 (\d+)$/, (_, n) => `To-do ${n}`],
    [/^待议 (\d+)$/, (_, n) => `To discuss ${n}`],
    [/^待办 \((\d+)\)$/, (_, n) => `To-do (${n})`],
    [/^待议 \((\d+)\)$/, (_, n) => `To discuss (${n})`],
    [/^讨论记录 \((\d+)\)$/, (_, n) => `Discussion (${n})`],
    [/^进行中 \((\d+)\)$/, (_, n) => `In progress (${n})`],
    [/^最近 (\d+) 次 · 本次 (.+)$/, (_, n, d) => `Last ${n} runs · ${d}`],
    [/^(.+) · (\d+) (秒|分钟|小时|天)前$/, (_, x, n, u) => `${x} · ${n}${({ 秒: 's', 分钟: 'm', 小时: 'h', 天: 'd' })[u]} ago`],
    [/^(\d+) 个文件 · (.+)$/, (_, n, d) => `${n} files · ${d}`],
    [/^\+(\d+) \/ -(\d+) 行$/, (_, a, d) => `+${a} / -${d} lines`],
    [/^(\d+) 秒前$/, (_, n) => `${n}s ago`],
    [/^(\d+) 分钟前$/, (_, n) => `${n}m ago`],
    [/^(\d+) 小时前$/, (_, n) => `${n}h ago`],
    [/^(\d+) 天前$/, (_, n) => `${n}d ago`],
    [/^把「(.+)」（(.+)）挪进废纸篓？$/, (_, n, s) => `Move “${word(n)}” (${s}) to the Trash?`],
    [/^把「(.+)」挪进废纸篓$/, (_, n) => `Move “${word(n)}” to the Trash`],
    [/^(.+) 每周$/, (_, n) => `${n} weekly`],
    [/^版本 (.+)$/, (_, v) => `version ${v}`],
    [/^(.+) 下载缓存$/, (_, n) => `${n} download cache`],
    [/^(.+) 浏览器$/, (_, n) => `${n} browsers`],
    [/^(.+) 缓存$/, (_, n) => `${n} cache`],
    [/^每天 (\d+:\d+)$/, (_, t) => `Daily at ${t}`],
    [/^每(周.) (\d+:\d+)$/, (_, d, t) => `${word(d)}s at ${t}`],
    [/^工作日 (\d+:\d+)$/, (_, t) => `Weekdays at ${t}`],
    [/^周末 (\d+:\d+)$/, (_, t) => `Weekends at ${t}`],
    [/^每(周.(?:、周.)+) (\d+:\d+)$/, (_, d, t) => `${d.split('、').map(x => word(x)).join(', ')} at ${t}`],
    [/^每月 (\d+) 日 (\d+:\d+)$/, (_, d, t) => `Monthly on day ${d} at ${t}`],
    [/^每 (\d+) (分钟|小时)$/, (_, n, u) => `Every ${n} ${u === '小时' ? 'hours' : 'minutes'}`],
    [/^(\d+)月(\d+)日 (\d+:\d+) 一次$/, (_, m, d, t) => `Once on ${m}/${d} at ${t}`],
    [/^下次 (.+)$/, (_, t) => `Next ${when(t)}`],
    [/^上次 (.+)$/, (_, t) => `Last ${when(t)}`],
    [/^正在跑（(.+) 开始）$/, (_, t) => `Running (since ${when(t)})`],
    [/^正在对话里做（(.+) 开始）$/, (_, t) => `Working in chat (since ${when(t)})`],
    [/^删除定时任务「(.+)」？$/, (_, n) => `Delete scheduled task “${n}”?`],
    [/^输出太多（超过 (\d+) MB），收掉了$/, (_, n) => `Too much output (over ${n} MB), stopped`],
    [/^「(.+)」是空的$/, (_, n) => `“${n}” is empty`],
    [/^出错了（退出码 (-?\d+)）：(.*)$/, (_, c, r) => `Failed (exit ${c}): ${r}`],
    [/^出错了：(.+)$/, (_, r) => `Failed: ${r}`],
    [/^(.+) · CatBox$/, (_, n) => `${word(n)} · CatBox`],
    [/^(.+) 未登录$/, (_, n) => `${n} not signed in`],
    [/^已完成 (\d+)$/, (_, n) => `Done ${n}`],
    [/^已完成 \((\d+)\)$/, (_, n) => `Done (${n})`],
    [/^(\d+) 通过 \/ (\d+) 失败$/, (_, p, f) => `${p} passed / ${f} failed`],
    [/^(.+) · 覆盖 (.+)$/, (_, a, b) => `${one(a)} · coverage ${b}`],
    [/^(今天|昨天|明天) (\d+:\d+)$/, (_, d, t) => `${when(d)} ${t}`],
    [/^(\d+)月(\d+)日 (\d+:\d+)$/, (_, m, d, t) => `${m}/${d} ${t}`],
    [/^共 (\d+) 项后台任务运行中$/, (_, n) => `${n} background task${n === '1' ? '' : 's'} running`],
    [/^共 (\d+) 项任务运行中$/, (_, n) => `${n} task${n === '1' ? '' : 's'} running`],
    [/^关联推送档（(\d+) 个文件）$/, (_, n) => `Related push tests (${n} files)`],
    [/^(\d+) 个子 Agent$/, (_, n) => `${n} subagent${n === '1' ? '' : 's'}`],
    [/^已完成 (\d+) 步$/, (_, n) => `${n} step${n === '1' ? '' : 's'} completed`],
    [/^已执行 (\d+) 步$/, (_, n) => `${n} step${n === '1' ? '' : 's'} executed`],
    [/^显示最近 (\d+) 步$/, (_, n) => `Showing latest ${n}`],
    [/^外壳没应：(.+)$/, (_, m) => `App did not respond: ${m}`],
    [/^外壳回 (\d+)$/, (_, c) => `App returned ${c}`],
    [/^只能发到 (.+)$/, (_, d) => `Only allowed for ${d}`],
    [/^Google 还没授权：(.+)$/, (_, s) => `Google not authorized: ${s === '任何范围' ? 'any scope' : s}`],
    [/^Google 授权失效了：(.+)$/, (_, m) => `Google authorization expired: ${m}`],
    [/^刷新失败（(\d+)）$/, (_, c) => `Refresh failed (${c})`],
    [/^Drive 授权失效：(.+)$/, (_, m) => `Drive authorization expired: ${m}`],
    [/^Drive 接口出错（(\d+)）(.*)$/, (_, c, m) => `Drive API error (${c})${m}`],
    [/^Drive 里没有「(.+)」$/, (_, n) => `“${n}” not found in Drive`],
    [/^Drive 拒绝上传（(\d+)）(.*)$/, (_, c, m) => `Drive rejected upload (${c})${m}`],
    [/^Drive 上传中断（(\d+)）$/, (_, c) => `Drive upload interrupted (${c})`],
    [/^(.+) 还不能用对话方式$/, (_, a) => `${a} does not support chat mode yet`],
    [/^开不起来（(\d+)）$/, (_, c) => `Failed to start (${c})`],
    [/^退出码 (-?\d+)$/, (_, c) => `Exit code ${c}`],
    [/^(\d+) 分钟没答$/, (_, n) => `No response for ${n} min`],
    // 兜底：「甲 · 乙」两半各自翻
    [/^(.+?) · (.+)$/, (_, k, f) => `${one(k)} · ${one(f)}`],
  ];
  // 模板和猫窝自带的英文（服务从 template.json / catbox.json 的 en 收来）
  Object.assign(WORDS, window.CATBOX_WORDS || {});
  const HAN = /[㐀-鿿]/;
  function one(s) {
    const k = s.trim();
    if (!k || !HAN.test(k)) return s;
    let out = WORDS[k];
    if (out == null) for (const [re, f] of SHAPES) { const m = k.match(re); if (m) { out = f(...m); break; } }
    return out == null ? s : s.replace(k, () => out);   // 换成函数：译文里带 $& 之类（抓来的报错、名字）不被当成替换符
  }
  // 几行（\n）、几句（；）拼起来的，一段一段换
  // 整段在对照表里有的（比如模板介绍）整段换，不然按行、按句一段一段换
  const t = s => (lang !== 'en' || typeof s !== 'string' || !HAN.test(s) ? s : WORDS[s.trim()] != null ? one(s) : s.split(/(\n|；)/).map(p => (p === '；' ? '; ' : one(p))).join(''));
  window.catboxLang = lang;
  window.catboxT = t;
  // 断网时浏览器给的原话（Chrome「Failed to fetch」、Safari「Load failed」、Firefox「NetworkError…」）不给用户看，弹框里换成「没连上，稍后再试」
  const NET = /^(?:TypeError: )?(?:Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.?)$/;
  const netMsg = m => (NET.test(String(m ?? '')) ? '没连上，稍后再试' : String(m ?? ''));
  { const raw = window.alert.bind(window); window.alert = m => raw(netMsg(m)); }
  if (lang !== 'en') return;

  const ATTRS = ['aria-label', 'title', 'placeholder', 'data-tip'];
  const kept = n => !!(n && n.closest && (n.closest('[translate]')?.getAttribute('translate') === 'no' || n.closest('script, style, textarea, pre, code')));
  // 输入框、代码里的字不翻，但它们自己的提示（aria-label、title、placeholder）是界面，照翻；标了 translate="no" 的才连提示一起不翻
  const noTr = n => n.closest?.('[translate]')?.getAttribute('translate') === 'no';
  function node(n) {
    if (n.nodeType === 3) { if (!kept(n.parentElement)) { const v = t(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; } return; }
    if (n.nodeType !== 1) return;
    if (!noTr(n)) for (const a of ATTRS) { const v = n.getAttribute(a); if (v && HAN.test(v)) { const w = t(v); if (w !== v) n.setAttribute(a, w); } }
    if (kept(n)) { for (const y of n.querySelectorAll('[translate="yes"]')) if (y !== n) node(y); return; }
    for (const c of n.childNodes) node(c);
  }
  const titled = () => { const v = t(document.title); if (v !== document.title) document.title = v; };
  const start = () => {
    node(document.documentElement); titled();
    new MutationObserver(list => {
      for (const m of list) {
        if (m.type === 'childList') m.addedNodes.forEach(node);
        else if (m.type === 'characterData') node(m.target);
        else node(m.target);
      }
      titled();
    }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
  // 弹框
  const ask = window.confirm.bind(window), say = window.alert.bind(window);
  window.confirm = m => ask(t(String(m ?? '')));
  window.alert = m => say(t(netMsg(m)));
})();
