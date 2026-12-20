"""Deterministic crop/resizing of supplied art; requires Python 3 and Pillow."""
from pathlib import Path
from PIL import Image
import base64,re
root=Path(__file__).resolve().parents[1]
assets=root/'assets'
banner=Image.open(assets/'banner-original.png')
assert banner.size==(2172,724)
banner.crop((0,255,2172,471)).save(assets/'banner.png')
icon=Image.open(assets/'icon-original.png').convert('RGBA')
assert icon.size==(1254,1254)
for size in [16,32,64,128,180,192,256,512,1024]:
    icon.resize((size,size),Image.Resampling.LANCZOS).save(assets/f'icon-{size}.png')
icon.save(assets/'favicon.ico',sizes=[(16,16),(32,32),(48,48),(64,64),(128,128),(256,256)])
icon.save(assets/'AppIcon.icns',format='ICNS')
iconset=assets/'AppIcon.iconset'
iconset.mkdir(exist_ok=True)
for size in [16,32,128,256,512]:
    for scale in [1,2]:
        suffix='@2x' if scale==2 else ''
        icon.resize((size*scale,size*scale),Image.Resampling.LANCZOS).save(iconset/f'icon_{size}x{size}{suffix}.png')
# Keep the standalone HTML banner in sync, without changing any other code.
source=root/'source/original.html'
text=source.read_text()
text,count=re.subn(r'const HEADER_BANNER_B64 = "[^"]+";',
    'const HEADER_BANNER_B64 = "'+base64.b64encode((assets/'banner.png').read_bytes()).decode()+'";',text)
assert count==1
source.write_text(text)
print('Prepared supplied banner, PNG/ICO/ICNS icons and embedded HTML banner.')
