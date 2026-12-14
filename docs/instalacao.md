# Instalação, requisitos e atualização

## Requisitos

**Para usar o app**

- **Windows 10 ou 11** (x64) — instalador NSIS ou executável **portable** (sem
  instalação).
- **Linux x64** — AppImage, `.rpm` (Fedora/openSUSE) ou `.deb` (Debian/Ubuntu).
  O `.deb` no Fedora exige `libxcrypt-compat`; `.rpm` e AppImage não. O pacote
  nativo integra entrada no menu e se atualiza pelo próprio app (com a senha do
  sistema via `pkexec`).
- **Servidor MySQL 5.1 ou superior** (ou MariaDB 5.5+). O app negocia `utf8` em
  servidores antigos e `utf8mb4` quando disponível; o debugger evita sintaxe
  posterior ao 5.1.
- **Windows 7, 8 e 8.1 não são suportados**: o Electron 45 exige Windows 10 ou
  superior. Também não há build para macOS.

**Para desenvolver**

- Node.js 22.12 ou superior (versão usada no CI)
- npm 10 ou superior

## Como rodar

```bash
npm install
npm run dev
```

O `npm install` baixa o binário do Electron. Se o ambiente bloquear scripts de
instalação, rode `node node_modules/electron/install.js` uma vez.

## Gerar instaladores

```bash
npm run dist:linux   # AppImage + .deb  → dist/
npm run dist:rpm     # .rpm (Fedora/openSUSE) → dist/
npm run dist:win     # instalador NSIS + portable → dist/
```

O Windows gera dois artefatos:

- `oh-my-SQL-<versão>-setup-x64.exe` — instalador one-click;
- `oh-my-SQL-<versão>-portable-x64.exe` — executável único, sem instalação,
  útil para testes ou máquinas sem permissão de instalar.

Em distribuições com glibc recente (Fedora 41+), a geração do `.deb` pelo
electron-builder precisa de `libxcrypt-compat`, porque o `fpm` embutido depende
de `libcrypt.so.1`. O AppImage não tem essa dependência. Para gerar `.rpm` no
Fedora são necessários `rpmbuild` e a mesma `libxcrypt-compat`
(`sudo dnf install rpm-build libxcrypt-compat`); no Ubuntu, `sudo apt install
rpm`. No CI o workflow instala `rpm` e `libcrypt1` antes de empacotar.
O `.rpm` sai como `oh-my-SQL-<versão>-x86_64.rpm` e é instalado com
`sudo dnf install ./dist/oh-my-SQL-*.rpm`.

O instalador do Windows é gerado em máquina Windows ou via CI. O workflow em
`.github/workflows/release.yml` compila os alvos em runners nativos e publica os
artefatos.

## Atualizações

<p align="center">
  <a href="prints/tela-atualizacao.png"><img src="prints/tela-atualizacao.png" width="70%" alt="Diálogo de atualização com notas e opção de baixar"></a>
</p>
<p align="center"><sub>Diálogo de atualização: versão, notas, baixar/instalar, adiar ou pular.</sub></p>

No app empacotado, **Settings → Updates → Check for updates** (engrenagem da
barra superior) ou **Help → Check for updates…** consulta a última release do
GitHub (`elethryck/oh-my-SQL`) pelo `electron-updater` e também faz uma verificação
silenciosa no arranque e a cada 24 h. No Windows/Linux a barra de menus fica
oculta por padrão: pressione `Alt` para acessar **Help**. Builds **beta** (versão
com `-`, como `0.70.0-beta.1`) consideram releases prerelease; builds estáveis
continuam apenas no canal stable.

- Se houver versão nova, aparece um diálogo com a versão e as notas da release.
- **Download and install** baixa em segundo plano e, ao concluir, instala e
  reinicia automaticamente — não há um segundo pedido de confirmação. No
  Windows, o instalador oneClick mostra a janela de progresso da instalação.
- **Skip this version** grava a versão em `config.json` e não avisa novamente
  sobre ela (uma verificação manual ainda mostra).
- Ao instalar, o comportamento depende do pacote:
  - **Windows (NSIS)**: o instalador oneClick mostra o progresso, sem páginas
    de Next/Next, e reabre o app na versão nova;
  - **AppImage**: o arquivo é substituído no mesmo caminho e o app reabre;
  - **`.rpm` / `.deb`**: o `electron-updater` instala com `dnf`/`apt` via
    `pkexec`/`sudo` (pede a senha do sistema) e reabre o app.
- Instalações fora desses formatos (por exemplo, cópia manual da pasta) abrem a
  página da release para download manual.
- **O que há de novo?** (menu **Help → What's new…** ou **Settings → Updates**)
  mostra as notas da versão em execução, com títulos e bullets, lidas do
  `CHANGELOG.md` empacotado — funciona offline e depois de atualizar.
- Em desenvolvimento (`npm run dev`) as atualizações ficam desligadas.

### Como testar

1. Instale o AppImage/NSIS da versão **anterior** (por exemplo `0.75.0`) e
   guarde uma cópia do instalador.
2. Publique a versão seguinte (por exemplo `0.75.1`) com a tag `v0.75.1`;
   aguarde o workflow
   terminar e confirme a release publicada.
3. Abra a versão antiga empacotada (não `npm run dev`) e aguarde a checagem
   automática; para forçar, use **Settings → Updates → Check for updates** ou
   `Alt → Help → Check for updates…`.
4. Confira versão, notas e os botões; clique em **Download and install**,
   aguarde o progresso e reinicie. O título deve mostrar a nova versão.
5. Teste **Skip this version**: instale de novo a versão antiga, pule a nova,
   reinicie o app — a checagem automática não deve avisar; a manual ainda mostra.
6. Teste `.rpm`: em Fedora, instale o pacote e use **Download and install**; o
   `pkexec` deve pedir a senha e o app deve reabrir na versão nova. O `.deb` em
   Debian/Ubuntu segue o mesmo caminho com `apt`.
7. Teste a falha de rede: sem internet, a checagem automática é silenciosa e a
   manual mostra o erro.

Para testar o workflow sem publicar para usuários, use um fork/privado ou
altere temporariamente `draft: true` no `softprops/action-gh-release`; releases
em rascunho não são vistas pelo `electron-updater`.

A publicação usa `publish: github` no `electron-builder.yml`; os assets
(`latest.yml`, `latest-linux.yml`, instaladores) precisam estar numa release
publicada. O Windows ainda não tem assinatura de código; o instalador pode
mostrar avisos do SmartScreen até isso ser configurado.
