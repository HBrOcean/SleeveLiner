<p align="center">
  <img src="assets/social_preview.png" width="100%" alt="SleeveLiner">
</p>

<h1 align="center">SleeveLiner</h1>

<p align="center">
  <b>为没有封面、没有歌词的本地音乐文件，联网自动补齐封面与歌词</b>
</p>

<p align="center">
  <a href="README.en.md">English</a> · <b>简体中文</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.8%2B-3776AB?logo=python&logoColor=white" alt="Python">
  <img src="https://img.shields.io/badge/License-MIT-3DA639" alt="License">
  <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey" alt="Platform">
  <img src="https://img.shields.io/badge/Formats-MP3%20%7C%20FLAC%20%7C%20M4A%20%7C%20OPUS%20%7C%20OGG-orange" alt="Formats">
</p>

---

从网上下载的音乐，经常**没有封面、没有内嵌歌词、也没有 `.lrc` 文件**。
**SleeveLiner** 会联网搜索，把封面、歌词、元数据自动补全，并统一输出到 `output/` 文件夹——
**原始文件始终不动**。

> 名字取自黑胶唱片：**sleeve**（唱片封套）+ **liner notes**（唱片内页文案）——
> 正好对应它做的两件事：**补封面**、**补歌词**。

## ✨ 特性

| | |
|---|---|
| 🎵 **多格式** | MP3 / FLAC / M4A / OPUS / OGG |
| 🌐 **多数据源** | 酷狗（真实封面 + 歌词）+ 网易云（高清封面、年份/音轨）+ LRCLIB（同步歌词）+ 酷我（歌词兜底） |
| 🖼️ **封面** | 自动取高清图（酷狗 400/800 择清晰者、网易云 800×800），内嵌进文件 |
| 📝 **歌词** | 四源联网匹配（酷狗 / 网易云 / [LRCLIB](https://lrclib.net) / 酷我）→ 内嵌 + 另存同名 `.lrc`（编码可选 UTF-8 / GBK） |
| 🏷️ **元数据** | 缺标题 / 歌手 / 专辑 / 年份 / 音轨号时自动补齐 |
| 🛡️ **防错配** | 歌名 + 歌手 + 时长三重校验；简体繁体、歌手别名自动归一 |
| 🔁 **宽松二次匹配** | 严格匹配失败时，用纯歌名重搜 + 「歌名/时长」硬约束再试一次 |
| 📂 **无损原文件** | 结果输出到 `output/`，原文件保持不动 |
| ⚡ **批量并发** | 多线程处理 + 本地缓存，大批量也快 |
| 🧩 **零配置** | 一条命令即可，无需手动指定封面/歌词地址 |

## 📦 安装

```bash
pip install mutagen          # 必需
pip install zhconv           # 可选但强烈建议：简体/繁体匹配
pip install PySide6-Essentials  # 可选：图形界面（gui.py）
```

## 🚀 快速开始

**图形界面（推荐）：**

```bash
python gui.py
```

拖入文件或文件夹 → 点「开始处理」即可。支持进度动画、实时彩色日志、随时停止、一键打开输出文件夹。

- **高级选项**（默认折叠）：手动指定歌手 / 歌名，适合文件名不规范的情况
- **查看待处理文件**：处理前先确认到底会处理哪些文件
- **记住设置**：线程数、编码、选项、窗口位置下次自动恢复
- **快捷键**：`Ctrl+O` 选文件 · `Ctrl+Shift+O` 选文件夹 · `F5` 开始 · `Esc` 停止

**命令行：**

```bash
# 处理单个文件
python sleeve_liner.py 周杰伦-晴天.mp3
# 处理整个文件夹（递归子目录）
python sleeve_liner.py "D:/Music/" -r

# 递归 + 6 线程 + 顺便把文件名规范成「歌名 - 歌手」
python sleeve_liner.py "D:/Music/" -r --jobs 6 --rename

# 只预览会搜到什么，不写入
python sleeve_liner.py x.mp3 --dry-run

# 歌词输出 GBK 编码（兼容车载音响 / 老播放器）
python sleeve_liner.py "D:/Music/" -r --lrc-encoding gbk

# 文件没有名字，手动指定歌手/歌名
python sleeve_liner.py 无名.flac --artist 陈奕迅 --title 十年
```

## 🌐 网页版（免安装）

不想装 Python，可以直接用浏览器打开：

**在线使用：<https://sleeveliner.traesite.cn>**

- 前端仍是单文件页面，解析、校验与写回全部在浏览器内存中完成，**音频不会上传**
- 同源 Node 查询代理（`web/server.js`，零依赖）负责访问浏览器直连不了的中文音源；只转发歌名 / 歌手 / 时长等查询参数，拒绝任何音频上传
- 歌词：LRCLIB → 酷狗 / 网易云 / 酷我；封面：iTunes / 酷狗 / 网易云 / MusicBrainz
- 拖拽或一次多选 MP3 / FLAC / M4A / OGG / OPUS；支持**选择整个文件夹**批量导入
- 「补全全部」批量处理，「全部导出」把已补全的 MP3 / FLAC 逐首下载为副本
- 写回：MP3 → ID3v2.4，FLAC → VorbisComment + Picture；M4A / OGG 网页版只读
- 页面内置自检：地址后加 `?selftest=1` 可查看全部本地校验结果
- 源码：[web/index.html](web/index.html)（单文件前端）+ [web/server.js](web/server.js)（查询代理）；本地运行：`cd web && npm start`

浏览器限制：网页只能通过文件选择框或拖拽获得本地文件授权，不能扫描磁盘；导出文件进入浏览器下载目录，不会覆盖原文件。没有 Node 代理时页面仍可打开，但只能使用 LRCLIB 与 iTunes。

## 🖥️ 桌面版（Electron + TypeScript）

`desktop/` 是新的桌面应用：界面用 **TypeScript** 编写，**Electron** 打包成真正的安装包；内置对应平台的 `sleeve_liner` 引擎，用户不需要安装 Python。

- 原生「选择文件 / 文件夹」对话框，也支持拖拽
- 批量补全、实时进度、彩色日志、随时停止
- 一键打开输出目录；原文件始终不动
- 安装包：Windows NSIS、macOS DMG、Linux AppImage（发布时附在 Release 中）

本地开发：

```bash
cd desktop
npm install
npm start
```

打包安装包：

```bash
npm run dist:win    # Windows 安装包
npm run dist:mac    # macOS DMG
npm run dist:linux  # Linux AppImage
```

如果 `desktop/bin/` 里没有内置引擎，开发模式会自动回退到本机的 `python3 sleeve_liner.py`。

## 📂 输出说明

- **原始文件保持不动**，绝不修改
- 处理结果（**补全后的音频副本 + `.lrc`**）统一放进各输入根目录下的 **`output/`**
- 递归处理时，`output/` 内**保留原有子目录结构**
- 输出文件夹名可用 `--outdir 名字` 自定义

```
D:/Music/                      ← 你的原始文件，不动
├─ 周杰伦-晴天.mp3
└─ output/                     ← 处理结果都在这里
    ├─ 周杰伦-晴天.mp3          （已内嵌封面 + 歌词 + 元数据）
    └─ 周杰伦-晴天.lrc
```

## ⚙️ 命令行参数

| 参数 | 作用 | 默认 |
|---|---|---|
| `paths` | 一个或多个文件 / 目录 | 必填 |
| `-r, --recursive` | 递归处理目录 | 关 |
| `--artist` / `--title` | 手动指定歌手 / 歌名 | 自动解析 |
| `--tol` | 时长匹配容差（秒） | 5 |
| `--jobs` | 并发线程数 | 4 |
| `--rename` | 成功后将文件名规范成「歌名 - 歌手」 | 关 |
| `--outdir` | 输出文件夹名 | `output` |
| `--lrc-encoding` | `.lrc` 编码（车载可用 `gbk`） | `utf-8` |
| `--no-cover` / `--no-lyric` | 只做其中一项 | 都做 |
| `--no-meta` | 不补齐年份 / 音轨号 | 补齐 |
| `--no-lrc-file` | 歌词只内嵌、不输出 `.lrc` | 输出 |
| `--no-cache` | 禁用本地搜索 / 封面缓存 | 启用 |
| `--force` | 已有封面 / 歌词也覆盖 | 跳过已有的 |
| `--dry-run` | 只预览，不写入 | 关 |

## 🛡️ 匹配逻辑：宁可不写，也不写错

同名歌曲、不同版本极多，程序用**三重校验**防止张冠李戴：

1. **歌名匹配** —— 归一化后一致或包含（自动忽略大小写、标点、简繁，以及 `(Live)` / `伴奏` / `remix` / `HQ` 等版本噪声）
2. **歌手匹配** —— 主链路严格比对，并做**简繁统一 + 别名归一**
   （如 `陳奕迅=陈奕迅`、`G.E.M.邓紫棋=邓紫棋`、`Jay Chou=周杰伦`）
3. **时长匹配** —— 实际时长与候选相差 ≤ 5 秒（`--tol` 可调）

**任何一关不过 → 拒绝写入。**

严格匹配失败后，还有一层**宽松二次匹配**：用纯歌名重搜，改以「歌名 + 时长」为硬约束、
歌手作为加分项再试一次（命中会标注「宽松匹配」），用于解决"歌手写法不同 / 字段有误"的情况。

## 🔧 工作原理

```
[文件] ──(标签/文件名)──> (歌手, 歌名) ──(实际时长)──> 多源联网搜索
                                                          │
        ┌─────────── 酷狗搜歌曲 ───────────┐
        │                                   │
        网易云搜歌曲 ── 交叉印证 ──> 选定曲目（严格 → 宽松重搜）
                                                          │
        封面：酷狗 union_cover / 网易云 ──> 内嵌
        歌词：酷狗 / 网易云 / LRCLIB / 酷我 ──> 清洗 + 头部规范化 ──> 内嵌 + .lrc
```

- 写入字段：MP3 用 ID3v2.4（`APIC`/`USLT`/`TDRC`/`TRCK`…）；
  FLAC、OGG/OPUS 用 VorbisComment（`PICTURE` + `LYRICS`/`UNSYNCEDLYRICS` 双写）；
  M4A 用 `covr`/`©lyr`/`©day`/`trkn`
- 歌词语言标签按内容自动判断（中/日/韩 → `chi`/`jpn`/`kor`）
- 歌词会清洗掉酷狗私有标签行（`[id:]` `[hash:]` …），播放器显示更干净
- 歌词头部 `[ti:]` `[ar:]` `[al:]` 会用已核对的歌手 / 歌名 / 专辑覆盖，自动修正音源侧的脏数据
  （如酷狗合辑把歌手写成「日韩群星」、专辑写成「269444」）

## 🩺 音源健康检测

音乐平台接口会不定期变动（历史上出现过酷狗默认占位封面、酷我限流等情况）。项目内置检测脚本，
可随时确认各源是否仍然可用：

```bash
python tools/health_check.py                 # 用内置样例歌检测（中/英/日）
python tools/health_check.py "歌手" "歌名"    # 自定义歌曲，可多组
```

它会逐项输出各源的**搜索 / 封面 / 歌词**状态并给出汇总；退出码 `0` = 核心源正常、`1` = 存在异常，
方便定期自查或接入监控。

## ❓ 常见问题

**Q：会识别 `01 - 周杰伦 - 晴天.mp3` 这种带音轨号的文件名吗？**
会。程序会自动去掉开头的音轨号与 `[FLAC]` 一类标签，也支持 `晴天(周杰伦).mp3` 的括号写法。
若文件名实在不规范，可用 `--artist` / `--title`（CLI）或 GUI 的「高级选项」手动指定。

**Q：运行时提示「网易云接口触发风控/限流」怎么办？**
这是网易云对**单个 IP 的高频访问**触发的保护（要求人机验证），家用网络一般不会遇到，
批量处理大量文件时偶尔出现。程序会**自动熔断该源**并改用酷狗 / LRCLIB / 酷我，
不影响封面与歌词结果（只可能少部分歌曲补不到年份/音轨号）。

**Q：搜不到怎么办？**
冷门歌、网易云无版权的歌可能搜不到。程序会明确提示"搜索匹配失败"，此时该文件**不会输出**，避免写错。

**Q：为什么有的歌没补上年份？**
年份来自网易云，且只在**能可靠匹配**时才写。若该曲在网易云无版权或存在多个版本，宁可留空也不乱填。

**Q：会不会改坏我的原文件？**
不会。所有结果都输出到 `output/`，原文件一个字节都不动。

**Q：歌词在车载上乱码？**
加 `--lrc-encoding gbk`，多数车载/老播放器只认 GBK。

## 🧪 测试

纯函数单元测试（不联网，约 0.03 秒）：

```bash
python -m unittest discover -s tests -v
```

CI 会在 **Python 3.8 + 3.12 双版本**运行测试与 pyflakes 静态检查，**不通过就不会打包**——
每次发版都有回归保障。

## 📄 更新日志

见 [CHANGELOG.md](CHANGELOG.md)。

## 🚀 发布指南

如何用 Git 把项目发布到 GitHub（含自动构建 / 发版步骤），见 **[PUBLISH.md](PUBLISH.md)**。

## 📜 License

[MIT](LICENSE) © 2026 Oceaniat
