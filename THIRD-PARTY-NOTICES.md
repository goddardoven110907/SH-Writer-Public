# 第三方声明（SH-Writer）

本仓库的作品代码与文档（除下列第三方部分外）按 MIT License 授权，见 `LICENSE`。

## 1. Make Me a Hanzi 笔顺数据（Arphic Public License）

- 数据：`assets/data/strokes.json`、`assets/data/strokes_all.json`（以及 `dist/strokes_all.json`），由 Make Me a Hanzi 的 `graphics.txt` 派生。
- 上游：<https://github.com/skishore/makemeahanzi>（`graphics.txt` 与 `COPYING`）。
- 来源字体：Arphic PL KaitiM GB、Arphic PL UKai。
- 许可：**Arphic Public License**（Copyright (C) 1999 Arphic Technology Co., Ltd.）。
- 全文：`licenses/Arphic-Public-License.txt`；上游 COPYING：`licenses/Make-Me-a-Hanzi-COPYING.txt`。

## 2. Hanzi Writer（MIT）

- 文件：`tools/vendor/hanzi-writer.min.js`（构建时内联进 `dist/sh-writer.html`）。
- 上游：<https://github.com/chanind/hanzi-writer>
- Copyright (c) 2014 David Chanin，MIT License；全文：`licenses/Hanzi-Writer-MIT.txt`。

## 3. pypinyin（MIT）

- 用途：生成 `assets/data/chars.json` 中的拼音。
- 上游：<https://github.com/mozillazg/python-pinyin>
- Copyright (c) 2016 mozillazg, 闲耘；MIT License；全文：`licenses/pypinyin-LICENSE.txt`。

## 4. 中文朗读音频

- 文件：`assets/audio/` 下 1255 个 mp3（`w_*.mp3` 50 个、`s_*.mp3` 1205 个），构建时内联进 `dist/sh-writer.html`。
- 来源：**全部由本机 Windows System.Speech 的中文语音 `Microsoft Huihui Desktop` 合成**（Rate=-1，22050Hz 单声道 MP3），不是任何第三方录音，也未使用在线 TTS 服务。
- `s_men1.mp3` 例外说明：SAPI 读「椚」无声，改用同一语音（Rate=-8）读「闷热」并截取第一个音节（f0≈232–237Hz 平调，第一声），裁切与淡入淡出后保存。
- 语音合成输出随作品一并提供；不包含 Windows 语音引擎、语音包或任何需要单独授权的录音文件。

## 5. 未包含的历史内容

早期开发曾试验 digmandarin、gTTS、edge-tts 等音频与相关脚本；它们**没有**进入本公开仓库，也未进入 `dist/sh-writer.html` 或 `assets/audio/`。本仓库的音频目录只含上述本地合成的新音频。
