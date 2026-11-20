# 🍧 Açaíteria Cantalice — Sistema de Caixa (PDV)

Sistema de Ponto de Venda (PDV) e controle de comandas para a **Açaíteria Cantalice**, desenvolvido com **React**, **TypeScript**, **Vite**, **Tailwind CSS**, **Zustand** e empacotado como aplicativo **Desktop Windows (Electron)**.

---

## 🖥️ Aplicativo Desktop Windows (Uso na Açaíteria)

O sistema possui um instalador nativo para Windows (`.exe`) que funciona **100% offline**, sem terminal visível, sem servidor local em portas e sem necessidade de ferramentas de desenvolvimento na máquina do caixa.

### Instalação no computador do caixa
1. Execute o instalador `Acaiteria-Cantalice-PDV-Setup-<versão>.exe` gerado na pasta `release/`.
2. O instalador cria automaticamente o atalho **Acaiteria Cantalice PDV** na **Área de Trabalho** e no Menu Iniciar.
3. Os funcionários só precisam clicar duas vezes no atalho da Área de Trabalho para abrir o sistema.

### Onde os dados ficam salvos?
Todos os dados (cardápio, preço do quilo, pedidos, configurações e fila de sincronização) ficam salvos em disco fora da pasta do programa, em:

```text
%APPDATA%\Cantalice PDV\data\
```

- `cantalice_pdv_storage.json` (arquivo principal gravado de forma atômica)
- `cantalice_pdv_storage.json.bak` (cópia de segurança automática da gravação anterior)
- `backups/` (snapshots diários dos últimos 30 dias)

> Os dados **não são apagados** ao atualizar a versão do sistema ou ao reinstalar o aplicativo.

### Migração de dados (Navegador -> App Desktop) e Backup manual
1. Na tela **Configurações** (ícone de engrenagem no topo), role até **Backup e Armazenamento Local**.
2. Clique em **Exportar Backup (`.json`)** na versão atual para salvar um arquivo com cardápio, preços, configurações e pedidos.
3. No App Desktop instalado, abra **Configurações → Backup e Armazenamento Local → Restaurar Backup (`.json`)** e selecione o arquivo exportado.

### Atualizações Automáticas (Branch `prod` -> App da Açaíteria)
O aplicativo desktop possui atualização automática integrada via **GitHub Releases (`electron-updater`)** e **GitHub Actions** ([release-desktop.yml](.github/workflows/release-desktop.yml)):

1. Altere o campo `"version"` em `package.json` (ex.: de `"1.0.0"` para `"1.0.1"`).
2. Envie (push/merge) as alterações para a branch **`prod`**.
3. O GitHub Actions compila o instalador na nuvem e publica automaticamente a Release no GitHub (`mcmaiaa/cantalice-pdv`).
4. No computador do caixa:
   - **Com internet:** o app verifica em segundo plano, baixa a nova versão silenciosamente e exibe um aviso discreto para reiniciar (ou instala automaticamente ao fechar o programa).
   - **Sem internet:** ignora a verificação sem exibir erros e continua operando 100% offline.
   - Os dados em `%APPDATA%\Cantalice PDV\data\` são preservados integralmente.

> **Importante:** Para que o aplicativo na açaíteria consiga baixar atualizações automaticamente sem necessidade de autenticação/token, o repositório `mcmaiaa/cantalice-pdv` no GitHub deve estar configurado como **público**.

---

## ⚡ Comandos para Desenvolvimento e Distribuição

```bash
# Instalar dependências
npm install

# Executar testes unitários existentes (fila Google Sheets e balança)
npm test

# Rodar em modo desenvolvimento Web (http://localhost:3000)
npm run dev

# Rodar em modo desenvolvimento Desktop (Vite + Electron com DevTools via F12)
npm run desktop:dev

# Compilar frontend + processo principal/preload do Electron
npm run desktop:build

# Rodar build compilado no Electron
npm run desktop:start

# Rodar suíte automatizada de persistência e smoke test no Electron
npm run test:desktop

# Gerar nova versão do instalador Windows (.exe) em release/
npm run desktop:dist
```

> **Gerando novas versões:** antes de rodar `npm run desktop:dist`, atualize o campo `"version"` em `package.json` (ex.: `"1.0.1"`). O instalador será gerado em `release/Acaiteria-Cantalice-PDV-Setup-1.0.1.exe`.

---

## 📱 Principais Funcionalidades

* **📋 Quadro de Pedidos:** Acompanhamento dos pedidos do dia em cards estilo *Post-it*, com filtros rápidos (Todos, Pendentes e Pagos) e confirmação de pagamento em 1 clique.
* **⚖️ Novo Pedido & Balança USB:** Comanda lateral em tempo real, visor digital com leitura direta da balança via Web Serial API (ou digitação manual em gramas) e catálogo de produtos com preço fixo.
* **🔍 Detalhes e Edição:** Modal para conferir os itens da comanda, alterar peso/quantidades antes de fechar a conta e selecionar a forma de pagamento.
* **💾 Backup e Persistência Segura:** Gravação atômica em disco com restauração automática de `.bak` e exportação/importação manual em JSON.
* **📊 Google Planilhas (Opcional):** Sincronização automática de vendas quando conectado à internet, com fila offline persistente.
