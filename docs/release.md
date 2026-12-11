# Release

O processo de publicação e o funcionamento das atualizações automáticas.

## Publicando uma versão

1. Atualize `package.json` (`version`). O app lê a versão pelo
   `app.getVersion()`; não há cópia em `marca.ts`.
2. Registre a mudança no `CHANGELOG.md`.
3. Commit, crie a tag e envie (substitua pela versão do `package.json`):
   ```bash
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```
4. O workflow `.github/workflows/release.yml` roda em `windows-latest` e
   `ubuntu-latest`, executa `typecheck`/build e publica uma release no GitHub
   com NSIS, AppImage, `.deb`, `.rpm`, `latest.yml` e `latest-linux.yml`.
5. Confira a release publicada (não rascunho) e os assets antes de anunciar.

O workflow usa `GITHUB_TOKEN` com `contents: write`; não é preciso configurar
nenhum segredo extra. O funcionamento das atualizações no app e o roteiro de
teste estão em [Instalação e atualização](instalacao.md).
