# 小作家工坊（SH-Writer）

给小学低年级孩子的**中文写作训练**网页 app：完全离线、不需要安装、不需要账号，进度只保存在这台设备的浏览器里。

**在线试玩**：<https://goddardoven110907.github.io/SH-Writer-Public/>（GitHub Pages）

## 它练什么

按真实写作能力的路径分三阶：**写清楚 → 有章法 → 写出自己**。

- **观察与表达**：五感观察（4 场景 + 今日观察卡）、反差魔法、口语翻译官、词语变装秀、修辞变身器、灵感抽抽乐。
- **字词与标点**：拼音全面体检（32 题）、an/ang 听辨、看字选拼音、跟读对比；标点警察 20 关；生字保险箱（21,254 字的拼音、组词、部首、结构、笔顺与描红挑战，全量笔顺按需加载）；听写考场；字帖工坊（A4 打印）。
- **句子与篇章**：今日一句（34 个提示轮换）；标题工坊（7 招）；开头工坊（6 招）；写话流水线八步（可上传自家照片 / 选 10 张手绘场景）；修改工作台（11 个修改目标，一稿一稿保存）；结尾工坊、语言调味厂、想象工坊、文体框架、详略游戏、日记、小事放大镜、给真实读者写、读后感、观点小喇叭、三看自检、构思云。
- **收集与激励**：作品集（11 类标签、三稿对照、印成我的书）、招式句、徽章墙（8 枚）、星星商店、家长可设奖励；首页「今日 10 分钟」按三力雷达挑弱项。
- **AI 小老师**：修改台里的本地 AI 提示。需要家里自备模型服务（同源 `/llm` 代理）；在纯静态的 GitHub Pages 上不会调用任何外部服务，只显示离线提示，不影响其余练习。

适合家庭自用，也适合课堂投屏。**不收集个人信息、无统计埋点、无外部资源请求**。

## 快速开始

需要 Python 3（只用标准库）。Node.js 仅用于可选的冒烟测试。

```bash
python build.py
# 生成 dist/sh-writer.html（6.3 MB 单文件，已内联全部数据与 1255 条朗读音频）
# 以及 dist/strokes_all.json / .gz（全量笔顺懒加载包）
```

生字保险箱的**全量笔顺**要按需读取同目录的 `strokes_all.json`，所以不能直接双击 `dist/sh-writer.html`（`file://` 会拦住 fetch）。在 `dist/` 里起一个静态服务器即可：

```bash
cd dist
python -m http.server 8000
# 打开 http://localhost:8000/sh-writer.html
```

手机上用：把这个页面放到局域网 HTTPS 或 GitHub Pages，打开后「添加到主屏幕」。

## 测试

```bash
node tools/smoke_page.js dist/sh-writer.html
# 期望：冒烟OK: 45相位
```

## 目录

```
src/            页面、样式与逻辑（index.html / style.css / app.js，ES5 风格）
assets/data/    词库、标点、今日一句、场景、字表与笔画数据
assets/audio/   1255 条本地合成朗读音频（w_*.mp3，s_*.mp3）
build.py        构建脚本：内联 CSS/JS/数据/音频，输出到 dist/
tools/          vendor/hanzi-writer.min.js 与冒烟测试
dist/           构建产物（sh-writer.html、strokes_all.json、strokes_all.json.gz）
licenses/       第三方许可全文
```

## 朗读音频与许可

- **中文朗读**：`assets/audio/` 中 1255 条（50 个核心词 + 1205 个带调音节）**全部由本机 Windows 中文语音 Microsoft Huihui Desktop（System.Speech）合成**，不含任何第三方录音或在线 TTS 服务。`s_men1.mp3` 因为孤立读「椚」无声，改由同一语音读「闷热」并截取第一个音节校准为第一声。
- **代码**：MIT License（见 `LICENSE`）。
- **汉字笔画数据**：`strokes.json` 与 `strokes_all.json` 来自 [Make Me a Hanzi](https://github.com/skishore/makemeahanzi) 的 `graphics.txt`，由 Arphic PL KaitiM GB / Arphic PL UKai 派生，按 **Arphic Public License** 授权；许可全文在 `licenses/Arphic-Public-License.txt` 与 `licenses/Make-Me-a-Hanzi-COPYING.txt`。
- **拼音**：`chars.json` 的拼音由 [pypinyin](https://github.com/mozillazg/python-pinyin) 生成（MIT，`licenses/pypinyin-LICENSE.txt`）。
- **Hanzi Writer**：笔顺动画库（MIT，Copyright (c) 2014 David Chanin；`licenses/Hanzi-Writer-MIT.txt`）。

完整来源、署名与许可说明见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

## 数据与隐私

- 所有进度保存在 `localStorage`（作品、草稿、星星、家长设置都在本机）；清浏览器数据会清空进度。
- 页面不加载外部字体、脚本、图片或统计；构建产物里没有 `http(s)://` 外链资源。
- 换设备请用「印成我的书」或家长中心导出；本仓库不帮助上传任何内容。
