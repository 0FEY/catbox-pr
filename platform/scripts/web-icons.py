# 把 web/logo.svg 里的猫窝图画成网页 / 主屏幕图标（web/icons/）：蜂蜜黄上浅下深渐变底，图裁掉留白后按比例放正中。
# 底色和 Mac（scripts/icon.swift tile）、安卓（android/res/drawable/icon_back.xml）用同一对颜色：上 #F8F1DC，下 #F0E4BE。
# iOS 会自己切圆角，图占 86% 不会被切到；安卓 maskable 要裁成圆，单独一张小一点的。
# 用法：uv run --with pillow python scripts/web-icons.py
import base64, io, re, pathlib
from PIL import Image

web = pathlib.Path(__file__).resolve().parent.parent / 'web'
src = re.search(r'base64,([A-Za-z0-9+/=]+)', (web / 'logo.svg').read_text(encoding='utf-8')).group(1)
logo = Image.open(io.BytesIO(base64.b64decode(src))).convert('RGBA')
logo = logo.crop(logo.getchannel('A').getbbox())
TOP, BOTTOM = (248, 241, 220), (240, 228, 190)

def honey(size):
    g = Image.new('RGBA', (size, size)); px = g.load()
    for y in range(size):
        t = y / (size - 1); c = tuple(round(TOP[i] + (BOTTOM[i] - TOP[i]) * t) for i in range(3)) + (255,)
        for x in range(size): px[x, y] = c
    return g

def make(size, ratio, name):
    k = ratio * size / max(logo.size)
    art = logo.resize((round(logo.width * k), round(logo.height * k)), Image.LANCZOS)
    out = honey(size)
    out.alpha_composite(art, ((size - art.width) // 2, (size - art.height) // 2))
    out.convert('RGB').save(web / 'icons' / name, optimize=True)

make(180, 0.86, 'apple-touch-icon.png')
make(192, 0.86, 'icon-192.png')
make(512, 0.86, 'icon-512.png')
make(512, 0.66, 'icon-maskable-512.png')
