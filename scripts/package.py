"""Build the native directory, npm-compatible tarball and portable skill offline."""
from pathlib import Path
import io, json, zipfile, tarfile

root = Path(__file__).resolve().parents[1]
out = root / 'dist'
bundle = out / 'HappyPlay-DSH'
manifest = json.loads((root/'dsh/manifest.json').read_text(encoding='utf8'))
art=['scripts/art.cjs','references/assets.json','scripts/live-build.cjs','sdk/live.js','sdk/pilot.cjs','references/live.md']
for name in json.loads((root/'references/assets.json').read_text(encoding='utf8')):
    if Path(name).name!=name or Path(name).suffix not in {'.png','.webp'}:
        raise ValueError(name)
    art.append('references/assets/'+name)
import subprocess
subprocess.run(['node',root/'scripts/examples.js','--check'],check=True)
native=json.loads(subprocess.check_output(['node',root/'scripts/native.cjs']))
out.mkdir(exist_ok=True)
with tarfile.open(out/'happy-play-dsh.tgz','w:gz') as tar:
    for name, src in native.items():
        data=(bundle/name).read_bytes()
        info=tarfile.TarInfo('package/'+name)
        info.size=len(data)
        tar.addfile(info,io.BytesIO(data))
assert sorted(p.relative_to(bundle).as_posix() for p in bundle.rglob('*') if p.is_file())==sorted(native)
assert (bundle/manifest['exports']['.']).exists()
assert (bundle/manifest['dsh']['bundle']['patch']).exists()
skill=[*art,'references/gallery.html','references/assets/README.md','SKILL.md','agents/openai.yaml','scripts/build.js','scripts/play.js','scripts/bridge.js',
       'examples/collector.html','examples/collector.pilot.json','collector.html',
       'examples/poop-brawl.html','examples/poop-brawl.pilot.json','poop-brawl.html',
       'examples/star-duel.html','star-duel.html',
       'examples/word-duel.html','word-duel.html','references/art-guide.md','references/recipes.md',
       'sdk/game.js','references/protocol.md','examples/orbit.html','game.html']
commonjs = b'{"private":true,"type":"commonjs"}\n'
with zipfile.ZipFile(out/'happy-play-skill.zip','w',zipfile.ZIP_DEFLATED) as z:
    z.writestr('happy-play/package.json', commonjs)
    for src in skill:
        z.write(root/src,'happy-play/'+src)

# WorkBuddy counts folders from the archive root. Keep one folder at most.
workbuddy = out/'happy-play-workbuddy.zip'
workbuddy_fields = {
    'display_name': 'HappyPlay 游戏创作与 AI 陪玩',
    'display_name_en': 'HappyPlay Game Creator and AI Companion',
    'description_zh': '用自然语言创建浏览器游戏，让 AI 作为对手或队友参与对局。支持回合制、实时行动、游戏内聊天和离线试玩。',
    'description_en': 'Create browser games from prompts and play with AI as a teammate or opponent. Supports turn-based and real-time play, in-game chat and offline games.',
}
edits = {
    'scripts/art.cjs': ('../references/assets\'', '../assets\''),
    'references/gallery.html': ('assets/', '../assets/'),
    'references/art-guide.md': ('(assets/README.md)', '(../assets/README.md)'),
    'references/assets/README.md': ('(../gallery.html)', '(../references/gallery.html)'),
    'SKILL.md': ('# HappyPlay', '''# HappyPlay

## WorkBuddy 快速启动

用户说“用 HappyPlay 陪我玩”时，默认打开星环四连。猜词用 word-duel.html，实时队友用 collector.html。直接使用此包，无需克隆仓库、安装其他插件或执行 npm install。

以此 SKILL.md 所在目录为技能根目录。先检查 node -v（需要 20.3+）。用带引号的绝对路径调用脚本和示例，工作目录用同一个可写的用户项目目录。示例命令中的 ROOT 替换为真实技能目录。

1. 后台启动 node "ROOT/scripts/play.js" start "ROOT/game.html" --open（按用户选择替换为 word-duel.html 或 collector.html），保持进程运行并提供输出的本机链接。
2. 在同一工作目录另行调用 node "ROOT/scripts/play.js" turn --budget 15000，收到 waiting 继续调用，提交时用 turn --budget 15000 REV MOVE。按下文处理暂停和终局。
3. 若无法使用本机 Node、后台进程或回环连接，说明限制，提供对应的离线 HTML，明确此时由本地规则陪玩。不要在未接入时声称已经加入。''')
}
with zipfile.ZipFile(workbuddy,'w',zipfile.ZIP_DEFLATED) as z:
    z.writestr('package.json', commonjs)
    for src in skill:
        name=src.removeprefix('references/') if src.startswith('references/assets/') else src
        if name.count('/')>1 or name in z.namelist():
            raise ValueError(name)
        data=(root/src).read_bytes()
        if src in edits:
            old,new=edits[src]
            if old.encode() not in data:
                raise ValueError('Missing WorkBuddy path marker in '+src)
            data=data.replace(old.encode(),new.encode())
        if src=='SKILL.md':
            header,body=data.decode('utf8').replace('\r\n','\n').split('\n---\n',1)
            for key,value in workbuddy_fields.items():
                if not value or f'\n{key}:' in header:
                    raise ValueError('Missing or duplicate WorkBuddy field: '+key)
                header+=f'\n{key}: '+json.dumps(value,ensure_ascii=False)
            data=(header+'\n---\n'+body).encode('utf8')
        z.writestr(name,data)
print(workbuddy)
print(bundle)
desktop=out/'HappyPlay-ChatGPT'
entries={
    **{name:bundle/name for name in art},
    'plugin.json':root/'plugin.json',
    'mcp.json':root/'mcp.json',
    'skills/happy-play/SKILL.md':root/'skills/happy-play/SKILL.md',
    'chatgpt/server.mjs':root/'chatgpt/server.mjs',
    **{name:bundle/name for name in ['dsh/index.mjs','dsh/guide.md','sdk/game.js','scripts/bridge.cjs']}
}
with zipfile.ZipFile(out/'happy-play-chatgpt.zip','w',zipfile.ZIP_DEFLATED) as z:
    for name,src in entries.items():
        dest=desktop/name
        dest.parent.mkdir(parents=True,exist_ok=True)
        dest.write_bytes(src.read_bytes())
        z.write(dest,name)
print(desktop)
