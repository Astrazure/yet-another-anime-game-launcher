#!/usr/bin/env python3
"""把一张方图做成符合 macOS Big Sur+ 网格的 .icns。

网格规范（1024 画布）：
  - 内容区 824×824，四周留 100px 安全边距
  - 圆角半径 185（Apple 模板的近似值）
  - 自带一层很淡的投影（Dock 不会替你加）

用法：python3 tools/make-icon.py 输入图.png 输出.icns [底部裁切比例]
"""

import sys
import os
import subprocess
import tempfile
from PIL import Image, ImageDraw, ImageFilter

CANVAS = 1024
MARGIN = 100
CONTENT = CANVAS - MARGIN * 2      # 824
RADIUS = 185
SS = 4                             # 超采样倍数


def squircle_mask(size: int, radius: int) -> Image.Image:
    mask = Image.new("L", (size * SS, size * SS), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle(
        (0, 0, size * SS - 1, size * SS - 1),
        radius=radius * SS,
        fill=255,
    )
    return mask.resize((size, size), Image.LANCZOS)


def build(src: str, crop_bottom_ratio: float) -> Image.Image:
    im = Image.open(src).convert("RGB")
    w, h = im.size

    if crop_bottom_ratio > 0:
        im = im.crop((0, 0, w, int(h * (1 - crop_bottom_ratio))))
        w, h = im.size

    # 居中方形裁切
    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    im = im.crop((left, top, left + side, top + side))
    im = im.resize((CONTENT, CONTENT), Image.LANCZOS)

    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    mask = squircle_mask(CONTENT, RADIUS)

    # 投影：向下偏 8px，模糊 18px，25% 黑
    shadow = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    shadow.paste(Image.new("RGBA", (CONTENT, CONTENT), (0, 0, 0, 64)),
                 (MARGIN, MARGIN + 8), mask)
    shadow = shadow.filter(ImageFilter.GaussianBlur(18))
    canvas = Image.alpha_composite(canvas, shadow)

    art = im.convert("RGBA")
    layer = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    layer.paste(art, (MARGIN, MARGIN), mask)
    return Image.alpha_composite(canvas, layer)


def write_icns(image: Image.Image, out_path: str):
    sizes = [16, 32, 64, 128, 256, 512, 1024]
    with tempfile.TemporaryDirectory() as tmp:
        iconset = os.path.join(tmp, "icon.iconset")
        os.makedirs(iconset)
        for s in sizes:
            img = image.resize((s, s), Image.LANCZOS)
            if s <= 512:
                img.save(os.path.join(iconset, f"icon_{s}x{s}.png"))
            if s >= 32:
                img2x = image.resize((s, s), Image.LANCZOS)
                img2x.save(os.path.join(iconset, f"icon_{s // 2}x{s // 2}@2x.png"))
        subprocess.run(["iconutil", "-c", "icns", iconset, "-o", out_path], check=True)


if __name__ == "__main__":
    src = sys.argv[1]
    out = sys.argv[2]
    crop = float(sys.argv[3]) if len(sys.argv) > 3 else 0.0
    icon = build(src, crop)
    icon.save(os.path.splitext(out)[0] + "-preview.png")
    write_icns(icon, out)

    # Neutralino 运行时会用 modes.window.icon 这张 PNG 覆盖 Dock 图标，
    # 所以它也必须是套好圆角的版本，否则运行时又变回方块。
    png_512 = os.path.join(os.path.dirname(out), "Paimon.cr.png")
    icon.resize((512, 512), Image.LANCZOS).save(png_512)
    icon.resize((1024, 1024), Image.LANCZOS).save(
        os.path.join(os.path.dirname(out), "Paimon.cr@2x.png")
    )
    print(f"wrote {out} and window icon PNGs")
