import {execSync} from 'child_process';import fs from 'fs';
const src=fs.readFileSync('art.js','utf8');const ids=new Function(src+';return Object.keys(A)')();const svg=new Function(src+';return svg')();
const only=process.argv.slice(2);const f='google-chrome --headless=new --no-sandbox --disable-gpu --hide-scrollbars --force-device-scale-factor=1';
for(const id of ids){if(only.length&&!only.includes(id))continue;fs.writeFileSync(id+'.html','<body style="margin:0">'+svg(id));execSync(`${f} --window-size=600,600 --screenshot=${id}.png file://${process.cwd()}/${id}.html 2>/dev/null`)}
