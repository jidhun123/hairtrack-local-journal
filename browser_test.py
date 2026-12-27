"""Real Chromium smoke tests. Only synthetic pattern cards used."""
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import os
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parent
APP=ROOT/'HairTrack.html'

def data(offset=0,dark=False):
    image=Image.new('RGB',(720,720),(196,175,156) if not dark else (0,0,0))
    if not dark:
        draw=ImageDraw.Draw(image)
        for i in range(0,720,15):
            draw.line((i,0,(i+70)%720,720),fill=(48+offset,48,45),width=5)
    buffer=BytesIO()
    image.save(buffer,format='PNG')
    return buffer.getvalue()

def tab(page,name):
    page.locator(f'nav button[data-tab="{name}"]').click()

def capture(page,date,note,offset=0,dark=False,consent=True,region='crown'):
    tab(page,'capture')
    page.locator('#region').select_option(region)
    page.locator('#entry-date').fill(date)
    page.locator('#photo-file').set_input_files({'name':'synthetic.png','mimeType':'image/png','buffer':data(offset,dark)})
    expect(page.locator('#capture-quality')).to_contain_text('Brightness')
    for check in ('angle','lighting','hair','distance'):
        page.locator('#check-'+check).check()
    page.locator('#notes').fill(note)
    if consent:
        page.locator('#photo-consent').check()
    page.get_by_role('button',name='Save entry',exact=True).click()

def save_download(page,button,path):
    with page.expect_download() as info:
        page.get_by_role('button',name=button,exact=True).click()
    info.value.save_as(path)

def main():
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('HAIRTRACK_CHROMIUM'))
        context=browser.new_context(viewport={'width':390,'height':844},accept_downloads=True,offline=True)
        page=context.new_page();errors=[];requests=[]
        page.on('pageerror',lambda err: errors.append(str(err)))
        page.on('request',lambda r:requests.append(r.url))
        page.goto(APP.as_uri())
        expect(page.locator('#storage-status')).to_contain_text('Local vault ready')
        expect(page.locator('#record-count')).to_have_text('0')
        assert page.evaluate('document.body.scrollWidth <= window.innerWidth')
        page.screenshot(path=ROOT/'hairtrack-mobile.png',full_page=True)
        page.get_by_role('button',name='Explore synthetic demo').click()
        expect(page.locator('#mode-label')).to_contain_text('Synthetic demo')
        expect(page.locator('#record-count')).to_have_text('3')
        expect(page.locator('#comparison-result')).to_contain_text('No major capture mismatch')
        page.screenshot(path=ROOT/'hairtrack-demo.png',full_page=True)
        tab(page,'privacy')
        expect(page.locator('#download-data')).to_be_disabled()
        page.get_by_role('button',name='Exit demo').click()
        expect(page.locator('#record-count')).to_have_text('0')

        capture(page,'2026-01-01','synthetic test A',consent=False)
        expect(page.locator('#status')).to_contain_text('Confirm local photo storage')
        expect(page.locator('#record-count')).to_have_text('0')
        page.locator('#photo-consent').check()
        page.get_by_role('button',name='Save entry',exact=True).click()
        expect(page.locator('#status')).to_contain_text('Saved locally')
        capture(page,'2026-01-08','<img src=x onerror=alert(1)>',2)
        expect(page.locator('#status')).to_contain_text('Saved locally')
        expect(page.locator('#record-count')).to_have_text('2')
        page.get_by_role('button',name='Explore synthetic demo').click()
        tab(page,'capture')
        expect(page.locator('#capture-form')).to_be_hidden()
        page.get_by_role('button',name='Exit demo').click()
        expect(page.locator('#record-count')).to_have_text('2')
        tab(page,'compare')
        expect(page.locator('#comparison-result')).to_contain_text('No major capture mismatch')
        expect(page.locator('#photo-before')).to_be_visible()
        expect(page.locator('#photo-after')).to_be_visible()
        capture(page,'2026-01-15','dark synthetic',dark=True)
        expect(page.locator('#status')).to_contain_text('Saved locally')
        tab(page,'compare')
        expect(page.locator('#comparison-result')).to_contain_text('Compare cautiously')
        expect(page.locator('#comparison-result')).to_contain_text('capture-quality warning')
        page.reload()
        expect(page.locator('#record-count')).to_have_text('3')
        tab(page,'journal')
        expect(page.locator('#journal-list')).to_contain_text('<img src=x onerror=alert(1)>')
        assert page.locator('#journal-list img[src=x]').count()==0
        tab(page,'privacy')
        expect(page.locator('#include-photos')).not_to_be_checked()
        with TemporaryDirectory() as tmp:
            path=Path(tmp)/'without.json';save_download(page,'Download data file',path);out=json.loads(path.read_text())
            assert len(out['records'])==3 and not out['containsPhotos'] and all('image' not in r for r in out['records'])
            page.locator('#include-photos').check()
            expect(page.locator('#export-warning')).to_contain_text('sensitive')
            path=Path(tmp)/'with.json';save_download(page,'Download data file',path);out=json.loads(path.read_text())
            assert out['containsPhotos'] and all(r['image'].startswith('data:image/jpeg;base64,') for r in out['records'])
            path=Path(tmp)/'summary.txt';save_download(page,'Download clinician summary',path);text=path.read_text()
            assert 'Not diagnostic' in text and 'data:image' not in text
        tab(page,'capture');page.locator('#region').select_option('diary');page.locator('#entry-date').fill('2026-01-22');page.locator('#shedding').select_option('More than usual')
        page.get_by_role('button',name='Save entry',exact=True).click();expect(page.locator('#record-count')).to_have_text('4')
        tab(page,'journal');page.get_by_role('button',name='Delete entry',exact=True).first.click()
        expect(page.locator('#delete-dialog')).to_be_visible();page.get_by_role('button',name='Cancel',exact=True).click();expect(page.locator('#record-count')).to_have_text('4')
        page.get_by_role('button',name='Delete entry',exact=True).first.click();page.get_by_role('button',name='Delete this entry',exact=True).click();expect(page.locator('#record-count')).to_have_text('3')
        tab(page,'privacy');page.get_by_role('button',name='Delete all local records').click();page.get_by_role('button',name='Delete everything').click();expect(page.locator('#record-count')).to_have_text('0')
        page.reload();expect(page.locator('#record-count')).to_have_text('0')
        assert not errors,errors
        assert all(not u.startswith(('http://','https://')) for u in requests),requests
        page.set_viewport_size({'width':320,'height':720});assert page.evaluate('document.body.scrollWidth <= window.innerWidth')
        page.set_viewport_size({'width':1366,'height':900});page.screenshot(path=ROOT/'hairtrack-desktop.png',full_page=True)
        browser.close()
    print('PASS: Chromium file entry point, 320/390px responsive layout, synthetic demo isolation, synthetic file selection, explicit consent, persistent IndexedDB, matched/mismatched comparison, safe notes, opt-in photo exports, clinician summary, diary, deletion cancel/confirm, no external HTTP(S) requests.')

if __name__=='__main__':main()
