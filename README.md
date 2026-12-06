# The Life of a ¥1,000 Note

A Japanese interactive story told from the perspective of a ¥1,000 banknote. A seeded simulation passes the bill from hand to hand, assembling short scenes from what it can see, hear, and feel along the way.

千円札の視点で、持ち主を渡り歩く一生を一行ずつ読むテキスト生成の試作。

![A new banknote changes hands, reaches the reader, and reveals its previous owners](media/demo.gif)

## Read

Open `public/index.html` in a browser, or run the local server from this folder:

```sh
node server.mjs
```

- [Open the demo life](http://127.0.0.1:5181/#s62) with the server running.
- Press **千円札を一枚、受け取る** to take a note. Tap, click, or press Space to reveal the next line. **自動で進む** advances automatically.
- If the bill reaches you, decide whether to spend it, pass it on, or keep it. The ending reveals its previous holders. Reuse a URL fragment such as `#s62` to read the same life again.

## How it works

A dependency-free JavaScript engine simulates circulation and selects from 59 story seeds using the era, handoff, and eligibility rules. After editing the JSON in `seeds/` or the root `engine.js`, run `node build.js` to refresh the browser files.

## License

Code is licensed under the [MIT License](LICENSE). Story text and the demo GIF are all rights reserved by **kenshin9345q**.
