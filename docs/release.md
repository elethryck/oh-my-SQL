# Release

O processo de publicação e o funcionamento das atualizações automáticas.

## Publicando uma versão

1. Atualize `package.json`/`package-lock.json` (`version`). O app lê a versão
   pelo `app.getVersion()`; não há cópia em `marca.ts`.
2. Renomeie `## Não lançado` no `CHANGELOG.md` para `## X.Y.Z — data` e revise
   as notas que irão para a release.
3. Sincronize a versão e o status em `README.md` e `docs/recursos.md`; revise o
   guia, a ajuda e as limitações dos recursos alterados.
4. Recapture os prints afetados em `docs/prints/` (inclusive o diálogo de
   atualização com a versão nova) e confira os links.
5. Rode `npm run typecheck`, `npm test`, `npm run build` e, quando aplicável,
   `test:debug-engine` e `test:debug-ui`.
6. Commit, envie a `main`, crie a tag e envie (substitua pela versão do
   `package.json`):
   ```bash
   git push origin main
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```
7. O workflow `.github/workflows/release.yml` roda em `windows-latest` e
   `ubuntu-latest`, executa `typecheck`, `npm test` e a suíte do engine de
   debug (MariaDB e MySQL, jobs dos quais o build depende) antes de empacotar,
   e publica uma release no GitHub
   com NSIS (setup `.exe`), portable `.exe`, AppImage, `.deb`, `.rpm`,
   `latest.yml`, `latest-linux.yml`, `.blockmap`s, `SHA256SUMS.txt` (SHA-256
   dos binários e `latest*.yml`) e atestações de proveniência dos artefatos e
   do próprio `SHA256SUMS.txt`.
   O workflow mensal `limpar-releases.yml` mantém só as 3 releases mais
   recentes (apaga antigas e tags).
8. Confira a release publicada (não rascunho) e os assets antes de anunciar.

O workflow usa `GITHUB_TOKEN` com `contents: write`; não é preciso configurar
nenhum segredo extra. O funcionamento das atualizações no app e o roteiro de
teste estão em [Instalação e atualização](instalacao.md).
