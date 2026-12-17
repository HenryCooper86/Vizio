# Glossary for the Chinese interface

The same English term always gets the same Chinese term.

| English | 中文 |
|---|---|
| pin | 引脚 |
| wire (noun) | 导线 |
| wire (verb), connect | 连接 |
| wire (measure word) | 条 (这条导线, 每条导线, 两条导线) |
| remove (a wire) | 删除 |
| reset (a board) | 复位 |
| cable | 线缆 |
| port | 接口 |
| board | 主板 |
| part | 元件 |
| warning | 警告 |
| problem | 问题 |
| to do / to finish | 待完成 |
| ground / GND | GND (地) |
| power / supply | 电源 |
| signal | 信号 |
| voltage | 电压 |
| current | 电流 |
| battery | 电池 |
| motor | 电机 |
| driver | 驱动板 |
| sensor | 传感器 |
| level shifter | 电平转换器 |
| pull-up / pull-down (a pin's, or a resistor's role) | 上拉 / 下拉 (上拉电阻, 内部上拉) |
| floating (a pin with nothing to hold its level) | 悬空 |
| pin table | 引脚表 |
| parts list | 元件清单 |
| power budget | 电源预算 |
| design | 设计 |
| share link | 分享链接 |
| export | 导出 |
| tutorial | 教程 |
| undo / redo | 撤销 / 重做 |
| estimate | 估算 |
| diagram / wiring diagram | 接线图 |
| parts library | 元件库 |
| tap (touch) | 点按 |
| press (a button) | 按下 |
| relay contacts COM / NO / NC | 公共端 / 常开端 / 常闭端 (公共端 COM, 常开端 NO, 常闭端 NC: the printed label after the term) |
| (a relay) switches on / is off | 吸合 / 未吸合 |
| printable summary | 可打印摘要 |
| SPI MOSI / SPI MISO / SPI SCK (a pin's capability) | kept as printed: SPI MOSI, SPI MISO, SPI SCK (SPI 引脚) |
| chip select (SPI) | 片选 |
| wire type in the pin table: power / ground / signal | 电源 / GND（地） / 信号 |
| your own part (a part the maker made, R151) | 自制元件 |
| Your parts (the parts library's group of them) | 我的元件 |
| power in / power out (a pin's kind) | 电源输入 / 电源输出 |
| signal in / signal out (a pin's kind) | 信号输入 / 信号输出 |
| motor terminal | 电机接线端 |

Part text (`parts.zh.ts`) also keeps these:

| English | 中文 |
|---|---|
| servo / bus servo | 舵机 / 总线舵机 |
| header (pin header) | 排针 |
| jumper, jumper cap; fitted / removed | 跳线帽；插上 / 拔掉 |
| socket (a port) | 接口 |
| connector (the part on a cable's end) | 连接器 |
| ribbon | 排线 |
| DC jack / DC plug | DC 插座 / DC 插头 |
| adapter (power) | 电源适配器 |
| regulator | 稳压器 |
| logic, logic level | 逻辑电平 |
| 5 V tolerant | 耐受 5 V |
| stalled (motor) | 堵转 |
| camera | 摄像头 |
| N-megapixel | N MP (the figure as in the English) |
| bench (the 3D tab's desk of parts) | 工作台 |
| printable case / base / lid | 可打印外壳 / 底壳 / 上盖 |
| light pipe | 导光柱 |
| standoff | 支柱 |
| high / low (a pin's level) | 高电平 / 低电平 |
| draft (the assistant's changes before they reach the design) | 草稿 |
| preview (a draft, before applying) / apply / discard | 预览 / 应用 / 放弃 |
| thread, conversation (the assistant's) | 对话 |
| single-shot (a model that answers in one plan, no tool calls) | 单次模式 |
| sources (attached documents' text sent with a message) / document | 资料 / 文档 |
| skill (the assistant's) | 技能 |
| effort (a model's thinking) | 思考力度 |

## Wording rules

- UI ellipsis: … (a single character, as in 正在保存…), not ……. Message text elsewhere uses normal Chinese punctuation.
- FAKRA connector codes are written C 型 (FAKRA（C 型）), the same in part text and port labels.
- Tutorial names inside a sentence are quoted with “ ”.
- Plain, short, and friendly to beginners, like the English.
- Warnings keep the three parts: what's wrong, why, and how to fix it.
- Use full-width punctuation in Chinese sentences (，。：（）), and put spaces around Latin part names and units as the English does.
- Part names and pin labels stay as printed in both languages. Port type labels ("15-pin CSI camera connector") are descriptions: Chinese has its own (`portTypeLabel`), keeping the technical names and figures ("15 针 CSI 摄像头接口"). Cable type names ("22-pin camera ribbon") are descriptions too (`cableTypeName`): "22 针摄像头排线".
- A connector or socket on a part is 接口; the part on a cable's end is 连接器.
- Numbers, part names and pin labels are passed in as parameters, never retyped.
- Chinese never goes through the English grammar helpers (`article`, `joinList`, plurals, possessive). Lists use 、 and 和 (`listZh`); a possessive is "X 的 Y".
- The Chinese was written without native review, so corrections are welcome.
