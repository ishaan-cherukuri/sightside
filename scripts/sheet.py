"""Contact sheet: python3 scripts/sheet.py out.png a b c ..."""
import sys
from PIL import Image
im = [Image.open(f'shots/{n}.png').convert('RGB') for n in sys.argv[2:]]
im = [i.resize((int(i.width * 620 / i.height), 620)) for i in im]
rows, w = [[]], 0
for i in im:
    if w + i.width > 2000 and rows[-1]: rows.append([]); w = 0
    rows[-1].append(i); w += i.width + 8
o = Image.new('RGB', (max(sum(i.width + 8 for i in r) for r in rows), 628 * len(rows)))
for y, r in enumerate(rows):
    x = 0
    for i in r: o.paste(i, (x, y * 628)); x += i.width + 8
o.save(sys.argv[1])
