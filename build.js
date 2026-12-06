// 画面用のファイルを public/ に用意する（種を足したら、もう一度これを実行する）
//   node build.js
const fs = require('fs');
const path = require('path');
const seeds = fs.readdirSync(path.join(__dirname, 'seeds'))
  .filter(f => f.endsWith('.json')).sort()
  .map(f => JSON.parse(fs.readFileSync(path.join(__dirname, 'seeds', f), 'utf8')));
fs.mkdirSync(path.join(__dirname, 'public'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'public', 'seeds.js'), 'window.SEN_SEEDS = ' + JSON.stringify(seeds) + ';\n');
fs.copyFileSync(path.join(__dirname, 'engine.js'), path.join(__dirname, 'public', 'engine.js'));
console.log(`Built browser files for ${seeds.length} story seeds.`);
