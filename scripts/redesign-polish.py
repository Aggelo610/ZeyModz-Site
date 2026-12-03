from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
p=ROOT/'dashboard.js';s=p.read_text(encoding='utf-8')
s=s.replace("window.addEventListener('resize',()=>{if(window.innerWidth>700)setMobileSidebar(false);});", "window.addEventListener('resize',()=>{setMobileSidebar(window.innerWidth<=700&&document.body.classList.contains('sidebar-mobile-open'));});")
old="message('Produto salvo e atualizado na loja pública.');await renderStoreAdmin(content);"
new="const row=f.closest('.store-product-editor');if(row){row.dataset.published=String(f.elements.published.checked);row.querySelector('header small').textContent=f.elements.published.checked?'Exibido na loja':'Oculto na loja';}message('Produto salvo e atualizado na loja pública.');"
assert old in s;s=s.replace(old,new,1)
s=s.replace("content.querySelectorAll('[data-store-pane]').forEach(pane=>pane.hidden=pane.dataset.storePane!==id);", "content.querySelectorAll('[data-store-pane]').forEach(pane=>{pane.hidden=pane.dataset.storePane!==id;pane.id='store-pane-'+pane.dataset.storePane;pane.setAttribute('role','tabpanel');pane.setAttribute('aria-labelledby','store-tab-'+pane.dataset.storePane);});")
s=s.replace("button.setAttribute('aria-selected',String(button.dataset.storeTab===id));", "button.id='store-tab-'+button.dataset.storeTab;button.setAttribute('aria-controls','store-pane-'+button.dataset.storeTab);button.setAttribute('aria-selected',String(button.dataset.storeTab===id));")
p.write_text(s,encoding='utf-8')
print('Polished mobile focus and per-product save behavior.')
