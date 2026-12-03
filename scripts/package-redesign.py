from pathlib import Path
import zipfile
ROOT=Path(__file__).resolve().parent.parent
previous=ROOT/'Smoke-Digital-Loja-Discloud.zip'
output=ROOT/'Smoke-Digital-Redesign-Discloud.zip'
obsolete={'site.css','clean.css','premium.css','sidebar.css','designer.css','internal-ui.css'}
files=set()
with zipfile.ZipFile(previous) as archive:
    for name in archive.namelist():
        if name.startswith('public/') or name in obsolete or name.endswith('/'):continue
        if (ROOT/name).is_file():files.add(name)
for directory in ['public','server','tests','netlify/functions','assets/avatars']:
    for file in (ROOT/directory).rglob('*'):
        if file.is_file() and not any(part in {'node_modules','__pycache__'} for part in file.parts):files.add(file.relative_to(ROOT).as_posix())
for name in ['design-tokens.css','foundation.css','workspace.css','interface.css','interface.js','chat-format.js','REDESIGN-ENTREGA.md','package.json','package-lock.json','pnpm-lock.yaml','scripts/build-site.mjs','scripts/dev.mjs','scripts/preview.mjs','scripts/migrate-postgres.mjs']:
    files.add(name)
files={name for name in files if '.env' not in Path(name).parts and not name.startswith(('data/','.preview-data/','.local-data/','test-artifacts/','.cache/'))}
with zipfile.ZipFile(output,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as archive:
    for name in sorted(files):archive.write(ROOT/name,name)
with zipfile.ZipFile(output) as archive:
    assert archive.testzip() is None
    names=set(archive.namelist())
    assert '.env' not in names
    for name in ['public/interface.css','public/interface.js','public/chat-format.js','server/chat.mjs','server/auth.mjs','scripts/build-site.mjs','discloud.config','REDESIGN-ENTREGA.md']:assert name in names,name
print(f'{output.name}: {output.stat().st_size:,} bytes, {len(files)} files, CRC verified, no .env.')
