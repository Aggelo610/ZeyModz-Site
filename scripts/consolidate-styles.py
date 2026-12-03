"""One-time source migration; generated files become the maintained stylesheets."""
from pathlib import Path
import re
ROOT=Path(__file__).resolve().parent.parent

def normalize_color(match):
    raw=match.group(0); value=raw[1:]
    if len(value) in (3,4): value=''.join(c*2 for c in value)
    r,g,b=[int(value[i:i+2],16) for i in (0,2,4)]
    # Remove the legacy green-tinted neutrals as well as the competing accents.
    if g>r*1.035 and g>b*1.035 and g-r>3 and g-b>3:
        alpha=int(value[6:8],16)/255 if len(value)==8 else None
        if alpha is not None: return f'rgba(34,197,94,{alpha:.3f})'
        if g-max(r,b)>45 and g>120: return 'var(--accent)'
        light=.2126*r+.7152*g+.0722*b
        return 'var(--text)' if light>210 else 'var(--muted)' if light>95 else 'var(--line)' if light>36 else 'var(--panel)' if light>15 else 'var(--bg)'
    return raw

def normalize_rgba(m):
    parts=[float(x.strip()) for x in m.group(1).split(',')]
    if len(parts) not in (3,4): return m.group(0)
    r,g,b=parts[:3]
    if g>max(r,b)*1.035 and g-max(r,b)>3:
        return f'rgba(34,197,94,{parts[3]:g})' if len(parts)==4 else 'var(--accent)'
    return m.group(0)

def blocks(css):
    result=[];start=0;quote=None;escape=False;depth=0;open_at=None
    for i,c in enumerate(css):
        if escape: escape=False;continue
        if c=='\\': escape=True;continue
        if quote:
            if c==quote:quote=None
            continue
        if c in ('"',"'"):quote=c;continue
        if c=='{':
            if depth==0: open_at=i
            depth+=1
        elif c=='}':
            depth-=1
            if depth==0 and open_at is not None:
                result.append((css[start:open_at].strip(),css[open_at+1:i].strip()));start=i+1
    return result

def consolidate(css):
    css=re.sub(r'/\*.*?\*/','',css,flags=re.S)
    css=re.sub(r'#[0-9a-fA-F]{3,8}\b',normalize_color,css)
    css=re.sub(r'rgba?\(\s*([\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+(?:\s*,\s*[\d.]+)?)\s*\)',normalize_rgba,css)
    css=css.replace('!important','')
    rules=blocks(css); seen=set(); result=[]
    for head,body in reversed(rules):
        if head==':root':continue
        if head.startswith('@') and not head.startswith('@font-face'):
            body=consolidate(body)
        signature=(head,body)
        if signature in seen:continue
        seen.add(signature);result.append(head+'{'+body+'}')
    return '\n'.join(reversed(result))+'\n'

def read(name):return (ROOT/name).read_text(encoding='utf-8-sig')
foundation=read('site.css')+'\n'+read('clean.css')+'\n'+read('premium.css')
workspace=read('sidebar.css').split('/* Smoke Digital premium sidebar:')[0]+'\n'+read('designer.css')+'\n'+read('internal-ui.css')
(ROOT/'foundation.css').write_text('/* Consolidated structural styles for public pages and application components. */\n'+consolidate(foundation),encoding='utf-8')
(ROOT/'workspace.css').write_text('/* Dashboard structure and specialized administrative components. */\n'+consolidate(workspace),encoding='utf-8')
for name in ['store.css','streams.css','stream-picker.css','discord-admin.css','discord-verification.css','exe-editor.css']:
    source=read(name)
    if name=='store.css':source=source.split('/* Store hero: clean, spacious showcase')[0]
    (ROOT/name).write_text(consolidate(source),encoding='utf-8')
print('Consolidated foundation.css and workspace.css; normalized component colors.')
