# Project state

## Decisions

| ID | Decision | Rationale | Status | Date |
| --- | --- | --- | --- | --- |
| AD-001 | Transporte de impressão exclusivamente via Spooler do Windows (`winspool.drv` RAW via PowerShell + fallback `BrowserWindow.webContents.print({ silent: true, deviceName })`) | Garante convivência simultânea com o iFood Gestor de Pedidos sem travar porta USB/COM e mantém zero dependências nativas C++ compatíveis com `!node_modules/**/*` em `electron-builder.yml` | active | 2026-12-13 |
| AD-002 | Persistência de `printerSettings` dentro de `cantalice_pdv_storage` com normalização na reidratação (`onRehydrateStorage`) | Inclui automaticamente as configurações no backup/restore `.json` do PDV e mantém retrocompatibilidade com estados/backups antigos sem `printerSettings` | active | 2026-12-13 |
| AD-003 | Sanitização ASCII 7-bit nos comandos ESC/POS brutos e UTF-8 completo no fallback HTML | Evita caracteres corrompidos por variações de code page/DIP switch entre modelos Epson mantendo acentuação legível no modo HTML | active | 2026-12-13 |
