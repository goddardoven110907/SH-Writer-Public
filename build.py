# -*- coding: utf-8 -*-
"""构建 dist/sh-writer.html：内联 CSS/JS/数据/音频(base64)，输出验证报告。"""
import base64, json, os, re, shutil, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
def read(p): return open(p, 'r', encoding='utf-8').read()
def b64(p): return 'data:audio/mpeg;base64,' + base64.b64encode(open(p, 'rb').read()).decode()

html = read(ROOT + r'\src\index.html')
css  = read(ROOT + r'\src\style.css')
js   = read(ROOT + r'\src\app.js')

data = {}
for name in ('words', 'punct', 'daily', 'pipeline', 'chars', 'stages', 'strokes'):
    data[name] = json.load(open(os.path.join(ROOT, 'assets', 'data', name + '.json'), encoding='utf-8'))

AUDIO = {}
ad = os.path.join(ROOT, 'assets', 'audio')
for f in sorted(os.listdir(ad)):
    if not f.lower().endswith('.mp3'): continue
    if f.startswith('w_'):
        AUDIO['w:' + f[2:-4]] = b64(os.path.join(ad, f))
    elif f.startswith('s_'):
        AUDIO['s:' + f[2:-4]] = b64(os.path.join(ad, f))

data_js = 'const DATA=' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n'
data_js += 'const AUDIO=' + json.dumps(AUDIO, separators=(',', ':')) + ';'

lib = read(ROOT + r'\tools\vendor\hanzi-writer.min.js')

out = (html.replace('/*__CSS__*/', css)
           .replace('/*__LIB__*/', lib)
           .replace('const DATA=/*__DATA__*/;', data_js)
           .replace('/*__JS__*/', js))
dst = ROOT + r'\dist\sh-writer.html'
os.makedirs(os.path.dirname(dst), exist_ok=True)
open(dst, 'w', encoding='utf-8').write(out)
# 5000+ 字笔顺懒加载包（不打进主 HTML），另出 gzip 版供服务器透明压缩传输
sa = os.path.join(ROOT, 'assets', 'data', 'strokes_all.json')
if os.path.exists(sa):
    shutil.copyfile(sa, os.path.join(ROOT, 'dist', 'strokes_all.json'))
    import gzip
    with open(sa, 'rb') as fi, gzip.open(os.path.join(ROOT, 'dist', 'strokes_all.json.gz'), 'wb', compresslevel=9) as fo:
        shutil.copyfileobj(fi, fo)

# ---- 验证报告 ----
words = data['words']['words']
need_audio = {w['w'] for w in words}
missing = sorted(need_audio - {k[2:] for k in AUDIO})
pq = data['punct']['q']
fills = [q for q in pq if q['type'] == 'fill']
slot_errs = []
for q in fills:
    want = len(q['parts']) - 1 + (1 if q.get('end') else 0)
    if want != len(q['slots']):
        slot_errs.append(q['id'] + ': slots %d != expect %d' % (len(q['slots']), want))
    for s in q['slots']:
        for a in s['accept']:
            if a not in q['pal']:
                slot_errs.append(q['id'] + ': accept ' + a + ' not in pal')
nchars = len(data['chars']['chars'])
dup = len(data['chars']['chars']) - len({c['c'] + c['py'] for c in data['chars']['chars']})

size_mb = os.path.getsize(dst) / 1048576
ext = re.findall(r'(?:src|href)\s*=\s*["\'](http[^"\']+)', out)

print('=== sh-writer.html 构建报告 ===')
print('总大小: %.2f MB | 音频 %d 首(缺 %d %s)' % (size_mb, len(AUDIO), len(missing), missing[:8] if missing else ''))
print('词库 %d | 体检 %d 题 | 标点 %d 题(judge %d fill %d choose %d) | 今日一句 %d | 场景 %d | 字表 %d(重复 %d)'
      % (len(words), len(data['words']['diag']), len(pq),
         len([q for q in pq if q['type'] == 'judge']), len(fills),
         len([q for q in pq if q['type'] == 'choose']),
         len(data['daily']['prompts']), len(data['pipeline']['scenes']), nchars, dup))
print('fill 槽位/调色盘校验:', slot_errs or '通过')
print('外部资源引用:', ext or '无(完全离线)')
sys.exit(0 if not missing and not ext and not slot_errs else 1)
