# 🐸 奶蛙接奶瓶 · Milk Frog Catch

一只胖乎乎的黄色小奶蛙，肚子饿了！天上掉下来好多奶瓶，快帮它接住；千万别碰过期牛奶和炸弹。

在线玩：https://finnrin-newa.github.io/milk-frog-catch/

## 怎么玩

- **移动奶蛙**：← → 或 A / D 键，也可以鼠标移动、手指拖动
- 🥛 接住**奶瓶**：+10 分
- ✨ 接住**金奶瓶**：+30 分（很少出现）
- 🤢 碰到**过期牛奶**或**炸弹**：扣 1 条命
- 🔥 连续接住有连击加分（最高 x5），漏接奶瓶会断连击
- ❤️ 一共 3 条命，速度会越来越快
- P / Esc 暂停，M 静音

分数和最高分会保存在浏览器里（localStorage），下次打开还在。

## 技术说明

纯前端小游戏，不用服务器：`index.html` + `game.js` + `styles.css`，直接打开 `index.html` 就能玩。
奶蛙形象来自原图（assets/frog.png 为正面、assets/frog-side.png 为侧面，已做透明处理）。
音效用 WebAudio 合成，没有音频文件。

## License

MIT
