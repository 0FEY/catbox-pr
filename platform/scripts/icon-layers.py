# 图标分层工具：把一张图标（svg 里嵌的 png，或直接 png）拆成「底层」和「会动的一层」，给左栏悬停动画用（iconMotion 的 layers 写法）。
# 用法：uv run --with pillow python scripts/icon-layers.py <说明.json>
# 说明.json（坐标都按 512×512 算，相对路径从说明文件所在目录算）：
#   src     原图标（.svg 里嵌 base64 png，或 .png）
#   base / part   输出的底层、活动层文件名
#   size    输出边长，默认 128
#   cut     活动层的范围（多边形）：从原图里抠出来放进活动层，底层这块挖空
#   fills   挖空后补色，按顺序画、只画在挖空处：[{ poly | ellipse: [cx, cy, 半宽, 半高], color: [r,g,b] }]，转动时露出来的是这块（箱子、杯子里面）
#   under   活动层底下垫的（脖子、身子），格式同 fills、画在抠出来的那块后面：转起来时头底下露出的是这块，不是空的
#   clip    活动层只在这条线以上显示（多边形），转起来不会压住前沿
#   origin  转动的支点 [x, y]
#   motion  活动层的动法：shake（摇头）/ wobble / bounce / tilt
# 跑完打印一段 iconMotion，贴进 template.json 即可。
import base64, io, json, re, sys, pathlib
from PIL import Image, ImageDraw

# Windows 控制台默认不是 UTF-8：输出统一用 UTF-8，打中文不报错
for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")


spec_path = pathlib.Path(sys.argv[1]).resolve()
spec = json.loads(spec_path.read_text(encoding='utf-8'))
here = spec_path.parent
src = here / spec['src']
if src.suffix == '.svg':
    data = re.search(r'base64,([A-Za-z0-9+/=]+)', src.read_text(encoding='utf-8')).group(1)
    icon = Image.open(io.BytesIO(base64.b64decode(data))).convert('RGBA')
else:
    icon = Image.open(src).convert('RGBA')
icon = icon.resize((512, 512), Image.LANCZOS) if icon.size != (512, 512) else icon
pts = lambda p: [tuple(x) for x in p]

cut = Image.new('L', icon.size, 0); ImageDraw.Draw(cut).polygon(pts(spec['cut']), fill=255)
part = Image.new('RGBA', icon.size, (0, 0, 0, 0)); part.paste(icon, (0, 0), cut)
base = icon.copy(); base.paste(Image.new('RGBA', icon.size, (0, 0, 0, 0)), (0, 0), cut)
def paint(shapes):
    im = Image.new('RGBA', icon.size, (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    for f in shapes:
        c = tuple(f['color']) + (255,)
        if 'ellipse' in f:
            cx, cy, a, b = f['ellipse']; d.ellipse([cx - a, cy - b, cx + a, cy + b], fill=c)
        else:
            d.polygon(pts(f['poly']), fill=c)
    return im
fill = paint(spec.get('fills', []))
base.paste(fill, (0, 0), Image.composite(fill.getchannel('A'), Image.new('L', icon.size, 0), cut))
if spec.get('under'):
    under = paint(spec['under']); under.alpha_composite(part); part = under

size = int(spec.get('size', 128))
for name, im in [(spec['base'], base), (spec['part'], part)]:
    im.resize((size, size), Image.LANCZOS).save(here / name, optimize=True)

pct = lambda v: f"{round(v / 512 * 100, 2):g}%"
clip = 'polygon(' + ', '.join(f'{pct(x)} {pct(y)}' for x, y in spec['clip']) + ')'
ox, oy = spec['origin']
print(json.dumps({'iconMotion': {'layers': [{'src': spec['base']}, {'src': spec['part'], 'motion': spec.get('motion', 'shake'), 'origin': f'{pct(ox)} {pct(oy)}', 'clip': clip}]}}, ensure_ascii=False, indent=2))
