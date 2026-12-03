from pathlib import Path
import re
ROOT=Path(__file__).resolve().parent.parent
for file in ROOT.glob('*.html'):
    text=file.read_text(encoding='utf-8-sig')
    text=re.sub(r'<link\b[^>]*href=["\']/?(?:site|clean|premium|sidebar|designer|internal-ui)\.css[^"\']*["\'][^>]*>','',text)
    links='<link rel="stylesheet" href="/design-tokens.css"><link rel="stylesheet" href="/foundation.css">'
    if file.name=='dashboard.html':links+='<link rel="stylesheet" href="/workspace.css">'
    text=text.replace('</head>','<link rel="stylesheet" href="/interface.css"><script src="/interface.js" defer></script></head>')
    text=text.replace('<head>','<head>'+links)
    if file.name=='dashboard.html':text=text.replace('<script src="chat.js','<script src="/chat-format.js" defer></script><script src="chat.js')
    text=re.sub(r'<meta name="theme-color" content="[^"]*">','<meta name="theme-color" content="#0B0D10">',text)
    file.write_text(text,encoding='utf-8')

file=ROOT/'dashboard.js';text=file.read_text(encoding='utf-8-sig')
text=text.replace("function message(text, error = false) {", "function message(text, error = false) { window.SmokeUI?.actionResult(error);")
text=text.replace("const rows=[...$('#sidebarSearchResults').querySelectorAll('[data-nav-search-result]')];", "const rows=[...$('#sidebarSearchResults').querySelectorAll('[data-nav-search-result],[data-search-product]')];")
text=text.replace("if (render) await renderView();", "if (render && !window.SmokeUI?.hasUnsaved()) await renderView();")
text=text.replace("if(!streamRoute)$('#content').innerHTML", "if(!streamRoute&&!$('#content form')&&!document.querySelector('.chat-shell,.support-desk,.stream-stage'))$('#content').innerHTML")
text=text.replace("setInterval(()=>{if(token)load(!$('#modal').open", "setInterval(()=>{if(token)load(!window.SmokeUI?.hasUnsaved()&&!document.querySelector('.chat-shell,.support-desk,.stream-stage')&&!$('#modal').open")
text=text.replace("['chat','community','Comunidade']", "['chat','community','Chat da comunidade']")
text=text.replace("['support','support','Suporte ao vivo']", "['support','support','Central de suporte']")
text=text.replace("accentColor:'#70ff35',pageColor:'#0b0d10',surfaceColor:'#15181d'", "accentColor:'#22C55E',pageColor:'#0B0D10',surfaceColor:'#14171B'")
# Make success feedback transient; errors stay until the next action.
text=text.replace("$('#message').className = `message ${error ? 'error' : ''}`;", "$('#message').className = `message ${error ? 'error' : ''}`; clearTimeout(window.smokeMessageTimer); if(!error)window.smokeMessageTimer=setTimeout(()=>{$('#message').hidden=true;},6000);")
file.write_text(text,encoding='utf-8')
print('Updated source page dependencies, navigation and refresh behavior.')
