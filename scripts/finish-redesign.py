from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
def edit(name,changes):
    path=ROOT/name;text=path.read_text(encoding='utf-8-sig')
    for old,new in changes:
        if old not in text:print('Pattern not found:',name,old[:60])
        else:text=text.replace(old,new)
    path.write_text(text,encoding='utf-8')
edit('chat.js',[("field.style.height=Math.min(field.scrollHeight,140)+'px';","field.style.overflowY=field.scrollHeight>140?'auto':'hidden';field.style.height=Math.min(field.scrollHeight,140)+'px';")])
edit('tests/new-features.mjs',[("&code=authorization-code`","&code=authorization-code${provider==='discord'?'&iss=https%3A%2F%2Fdiscord.com':''}`")])
edit('dashboard.js',[
    ("if(backdrop)backdrop.hidden=!open;}","if(backdrop)backdrop.hidden=!open;const main=document.querySelector('.app-main');if(main)main.inert=open&&window.innerWidth<=700;if(open)$('#sidebarSearchOpen')?.focus();else if(window.innerWidth<=700)trigger?.focus();}"),
    ("f.querySelector('[type=submit]')||f.querySelector('button')","f.querySelector('[type=submit],button:not([type=button])')||f.querySelector('button')"),
    ("applySiteTheme(data.designerConfig||{}); $('#username')","applySiteTheme(data.designerConfig||{});window.SmokeUI?.applyPreferences(); $('#username')"),
    ("message('Preferências salvas neste navegador.');","window.SmokeUI?.applyPreferences();message('Preferências salvas neste navegador.');"),
    ("<div class=\"split\"><div class=\"panel\"><h3>Aparência</h3>","<div class=\"split settings-categories\"><div class=\"panel\"><h3>Aparência</h3>")
])
edit('support.js',[
    ("s.root.onsubmit=null;","s.root.onsubmit=null;s.root.onkeydown=null;"),
    ("const old=s.root.querySelector('[data-support-body]')?.value||'',detail=", "const oldField=s.root.querySelector('[data-support-body]'),old=oldField?.value||'',hadFocus=document.activeElement===oldField,selection=oldField?.selectionStart,oldLog=s.root.querySelector('.support-messages'),scrollTop=oldLog?.scrollTop||0,nearBottom=!oldLog||oldLog.scrollHeight-oldLog.scrollTop-oldLog.clientHeight<90,detail="),
    ("log.scrollTop=log.scrollHeight;", "log.scrollTop=nearBottom?log.scrollHeight:scrollTop;if(hadFocus){const field=detail.querySelector('[data-support-body]');field?.focus({preventScroll:true});if(field&&selection!=null)field.setSelectionRange(selection,selection);}"),
    ("if(e.target.closest('[data-support-close]')){", "if(e.target.closest('[data-support-close]')&&confirm('Encerrar este atendimento? O histórico continuará disponível.')){"),
    (" root.onsubmit=async e=>", " root.onkeydown=e=>{if(e.target.matches('[data-support-body]')&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();e.target.closest('form').requestSubmit();}};\n root.onsubmit=async e=>")
])
print('Finished navigation, input and support behavior.')
