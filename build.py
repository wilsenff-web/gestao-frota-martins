from pathlib import Path
import shutil
root=Path(__file__).parent
# docs/ contains publication-only routing, PWA and release changes. The legacy
# source tree is not yet in parity; never overwrite a working deployment shell.
deployed=(root/"docs/index.html").read_text(encoding="utf-8")
source=(root/"src/index.html").read_text(encoding="utf-8")
required=("automotivo/integracao.mjs", "app-version-label", "app-refresh-control", "km-historico.js")
if any(marker in deployed and marker not in source for marker in required):
    raise SystemExit("Build interrompido sem alterar arquivos: src/index.html está atrás de docs/index.html (shell administrativo, PWA ou módulo automotivo). Sincronize a origem antes de executar o build.")
shutil.copytree(root/"src",root/"docs",dirs_exist_ok=True)
(root/"docs/app.js").write_text((root/"src/legacy.js").read_text()+"\n"+(root/"src/km-chart.js").read_text()+"\n"+(root/"src/compact-charts.js").read_text()+"\n"+(root/"src/online.js").read_text().replace("authScreen();openSession().catch(e=>authScreen('login',friendly(e)));",(root/"src/driver-ui.js").read_text()+"\nauthScreen();openSession().catch(e=>authScreen('login',friendly(e)));"))
print("Build pronto")
