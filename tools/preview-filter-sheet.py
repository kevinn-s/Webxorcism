"""Builds a 2x2 comparison sheet from the four filter previews and measures grain in a flat region."""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

folder = Path('docs/previews/filter-43')
names = ['off', 'light', 'medium', 'heavy']
images = {n: Image.open(folder / f'{n}.png').convert('RGB') for n in names}

# Flat region: the empty white area inside the Explorer window (no text or icons).
box = (900, 700, 1500, 800)
print('grain (standard deviation of brightness in a flat area; higher means more grain)')
for n in names:
    patch = np.asarray(images[n].crop(box).convert('L'), dtype=float)
    print(f'  {n:7s} {patch.std():5.2f}')

# Crop to the 4:3 box (1440x1080 centred), shrink, and label.
cell_w, cell_h = 720, 540
sheet = Image.new('RGB', (cell_w * 2, cell_h * 2), (30, 30, 30))
for i, n in enumerate(names):
    img = images[n].crop((240, 0, 1680, 1080)).resize((cell_w, cell_h), Image.LANCZOS)
    draw = ImageDraw.Draw(img)
    draw.rectangle((0, 0, 110, 24), fill=(0, 0, 0))
    draw.text((8, 6), n.upper(), fill=(255, 255, 255))
    sheet.paste(img, ((i % 2) * cell_w, (i // 2) * cell_h))
out = folder / 'comparison.png'
sheet.save(out)
print('saved', out, sheet.size)

# A 1:1 crop of the heavy preset so grain and text softness can be judged at real pixels.
images['heavy'].crop((460, 330, 1180, 690)).save(folder / 'heavy-closeup.png')
images['off'].crop((460, 330, 1180, 690)).save(folder / 'off-closeup.png')
print('saved closeups')
