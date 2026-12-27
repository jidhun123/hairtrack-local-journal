from pathlib import Path
root=Path(__file__).parent
s=(root/'template.html').read_text()
for marker,file in [('STYLE','style.css'),('CORE','core.cjs'),('UI','ui.js')]:
    assert f'/* {marker} */' in s
    s=s.replace(f'/* {marker} */',(root/file).read_text())
(root/'HairTrack.html').write_text(s)
print('Built HairTrack.html')
