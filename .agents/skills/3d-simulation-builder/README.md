# 3D Simulation Builder · 室外自由探索建模

Give a compatible coding assistant a place name or a boundary and an empty folder or an existing game. The skill guides it from public geodata to an outdoor browser world, including mobile graphics, continuous walking and streaming. The ZIP contains instructions, public source catalogs, editable presets and an optional frame-report utility. The location and the game are chosen at use time.

给支持 Agent Skills 的助手一个地名或边界，就可以从空目录制作游戏，也可以只优化一个已有场景。技能本身装在助手里，游戏和地图写入使用者指定的工作目录。可以把完整 ZIP 原样转发给其他人下载安装。数据源和第三方素材分别遵循其使用及署名条件。

## Install · 安装

| Client | Install | Invoke |
|---|---|---|
| Codex | Extract the `3d-simulation-builder` folder into your personal `~/.agents/skills/` directory. For a project installation use `.agents/skills/` inside that project. | Type `$3d-simulation-builder` followed by the request. [Codex skills](https://developers.openai.com/codex/skills/) |
| Claude Code | Extract the same folder into `~/.claude/skills/` for personal use or `.claude/skills/` in one project. | Type `/3d-simulation-builder` followed by the request. [Claude Code skills](https://code.claude.com/docs/en/skills) |
| Claude with custom skill upload enabled | In **Customize → Skills**, select the option to upload a skill, upload the original ZIP, and enable it. | Describe the place or the optimization you want. [Claude upload instructions](https://support.claude.com/en/articles/12512180-use-skills-in-claude) |
| Another Agent Skills client | Import the ZIP or copy the complete folder to the skills location documented by that client. | Use the client's skill selector. [Agent Skills format](https://agentskills.io/specification) |

安装后目录应为 `3d-simulation-builder/SKILL.md`。表中的 `~` 指当前使用者的个人目录，Windows 上对应“用户配置文件”目录。更新时在原安装位置替换同名文件夹，再打开一个新会话。安装技能只需要复制文件或导入 ZIP。生成游戏时，助手还需要能读写工作区并运行所选游戏工具。取数可使用公开来源或使用者提供的文件。

## First request · 第一次使用

> Build a freely walkable outdoor game of [place, region, country]. Start in an empty folder, support phones and desktops, and give me a local preview.

> 用这个技能把［地点、城市、国家或地区］做成室外自由探索游戏。手机和电脑都能玩，先给我本地试玩版。

For an existing game, try “Keep landmarks recognizable, diagnose the slow frames on mobile, and tune the graphics for that device.” The rendering guide and frame-report utility work independently of the place. [画质与帧率指南](references/visual-performance.md)
