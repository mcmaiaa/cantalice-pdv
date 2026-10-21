# 🍧 Açaíteria Cantalice — Sistema de Caixa (PDV)

Sistema de Ponto de Venda (PDV) e controle de pedidos desenvolvido sob medida para a **Açaíteria Cantalice**. Construído com **JavaScript Moderno (ES6 Modules nativos)** e **Tailwind CSS**, o sistema oferece uma experiência ágil para atendimento de balcão, simulação de balança digital para Açaí no Peso (kg) e integração direta com o **Google Planilhas (Google Sheets)**.

---

## ✨ Funcionalidades por Tela

### 1. 📋 Tela 1 — Quadro de Pedidos (`OrdersBoardView`)
- **Cards estilo Post-it (`postit`)**: Visualização rápida dos pedidos em andamento (`Pendente`) e finalizados (`✓ Pago`), com horário, itens resumidos e valor total.
- **Recebimento Rápido (`QuickPayModal`)**: Botão **"Marcar como pago"** diretamente no card (com `event.stopPropagation()`) que permite selecionar a forma de pagamento e confirmar o recebimento em 1 clique.
- **Exportação para Planilha**:
  - **Envio Automático (Webhook)**: Sempre que um pedido é marcado como pago, suas linhas são enviadas automaticamente para a aba `Vendas` do Google Sheets.
  - **Cópia Rápida em TSV (`📋 Copiar p/ Planilha`)**: Gera todas as linhas de pedidos pagos formatadas com tabulação para colagem direta (`Ctrl+V`) na planilha.

### 2. ⚖️ Tela 2 — Adicionar Novo Pedido (`NewOrderView`)
- **Balança Digital Interativa (`ScaleSimulator`)**:
  - Produto `PROD-001` (**Açaí no Peso (kg)** a **R$ 50,00/kg**).
  - Ajuste rápido de `-50g` / `+50g` ou digitação direta em gramas com cálculo instantâneo do subtotal no visor digital.
- **Catálogo de Produtos Fixos (`PROD-002` a `PROD-010`)**:
  - Copos de Açaí (300ml, 500ml, 700ml), Tigela Especial, Barca 1L, Milkshake, Picolé Artesanal, Adicional de Nutella e Água Mineral.
- **Comanda Lateral em Tempo Real (`ReceiptCart`)**:
  - Controle de quantidades (`+` / `-`), exclusão de itens individuais, botão de limpar comanda e finalização de pedido com numeração sequencial automática (`#001`, `#002`, ...).

### 3. 🔍 Tela 3 — Modal de Detalhes e Edição (`OrderDetailsModal`)
- **Modo Visualização**: Exibe todos os itens detalhados (peso em gramas ou quantidade unitária), status atual, seletor de forma de pagamento (sincronizado com a aba `Taxas_Metas`) e botão de confirmação de pagamento.
- **Modo Edição com Rascunho Seguro**: Permite alterar o peso em gramas de itens existentes, incrementar/decrementar quantidades, remover itens ou incluir novos produtos antes de salvar (ou descartar as alterações sem afetar o pedido original).

---

## 📂 Arquitetura de Pastas

```text
📦 acaiteria-cantalice-pdv
 ┣ 📂 src
 ┃ ┣ 📂 assets
 ┃ ┃ ┗ 📜 styles.css             # Estilos customizados (scrollbars, cores base, animações)
 ┃ ┣ 📂 config
 ┃ ┃ ┣ 📜 catalog.js             # Catálogo de produtos (PROD-001 a PROD-010) e preço por kg (R$ 50,00)
 ┃ ┃ ┗ 📜 paymentMethods.js      # Formas de pagamento e taxas da planilha (Pix, Cartão, iFood, etc.)
 ┃ ┣ 📂 state
 ┃ ┃ ┗ 📜 store.js               # Estado central da aplicação (pedidos, carrinho atual, ID sequencial, rascunho de edição) e métodos de mutação
 ┃ ┣ 📂 services
 ┃ ┃ ┗ 📜 sheetsService.js       # Lógica de integração com Google Sheets (buildSheetRows, envio via fetch/Webhook para o Apps Script e exportação TSV para área de transferência)
 ┃ ┣ 📂 utils
 ┃ ┃ ┗ 📜 formatters.js          # Funções puras: formatCurrency (R$), padOrderNumber (#001), getNowBR (data/hora), cálculos de subtotal e total
 ┃ ┣ 📂 components
 ┃ ┃ ┣ 📜 Header.js              # Cabeçalhos das telas e barra de ações
 ┃ ┃ ┣ 📜 OrderCard.js           # Componente do Card estilo Post-it da Tela 1
 ┃ ┃ ┣ 📜 ScaleSimulator.js      # Componente da Balança Digital (Açaí no Peso) da Tela 2
 ┃ ┃ ┣ 📜 ReceiptCart.js         # Componente da Comanda/Nota à esquerda na Tela 2
 ┃ ┃ ┣ 📜 OrderDetailsModal.js   # Modal de detalhes e edição de pedidos (Tela 3)
 ┃ ┃ ┗ 📜 QuickPayModal.js       # Modal rápido de confirmação de pagamento e modal de configuração do Webhook
 ┃ ┣ 📂 views
 ┃ ┃ ┣ 📜 OrdersBoardView.js     # Controlador da Tela 1 (Quadro de Pedidos)
 ┃ ┃ ┗ 📜 NewOrderView.js        # Controlador da Tela 2 (Adicionar Novo Pedido)
 ┃ ┗ 📜 main.js                  # Ponto de entrada que inicializa a aplicação, conecta eventos globais e gerencia a navegação entre as views
 ┣ 📂 scripts
 ┃ ┗ 📜 google-apps-script.gs    # Código do Google Apps Script (doPost + estilização da planilha) separado para documentação
 ┣ 📜 index.html                 # HTML limpo, contendo apenas a estrutura base/containers e importando <script type="module" src="./src/main.js"></script>
 ┣ 📜 .gitignore                 # Padrão para projetos web/Node
 ┗ 📜 README.md                  # Documentação completa do projeto para o GitHub
```

---

## 🚀 Como Executar Localmente

Como o projeto utiliza **ES6 Modules nativos** (`<script type="module">`), os navegadores exigem que os arquivos sejam servidos via protocolo `http://` ou `https://` (por políticas de CORS, módulos ES6 não carregam via `file://`).

Escolha qualquer uma das opções abaixo na raiz do projeto:

1. **VS Code (Extensão Live Server)**:
   - Clique com o botão direito no arquivo `index.html` e selecione **"Open with Live Server"**.
2. **Node.js (`npx`)**:
   ```bash
   npx serve .
   ```
3. **Python 3**:
   ```bash
   python -m http.server 8080
   ```
   Em seguida, acesse `http://localhost:8080` no navegador.

---

## 📊 Passo a Passo: Integração com o Google Planilhas

O PDV gera e envia registros exatamente na estrutura de 10 colunas da aba **`Vendas`**:

| ID Venda | Data | Produto | Quantidade | Preço Unitário (R$) | Valor Bruto (R$) | Forma de Pagamento | Taxa (%) | Valor Taxa (R$) | Valor Líquido (R$) |
| :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |

### Configurando o envio automático via Google Apps Script:

1. Abra a sua Planilha Google da **Açaíteria Cantalice**.
2. No menu superior, clique em **Extensões** → **Apps Script**.
3. Apague qualquer código padrão existente no editor e cole todo o conteúdo do arquivo [`scripts/google-apps-script.gs`](./scripts/google-apps-script.gs).
4. Salve o projeto (`Ctrl + S`).
5. *(Opcional)* Selecione a função `setupVendasSheet` na barra superior do Apps Script e clique em **Executar** para criar e formatar automaticamente o cabeçalho roxo da aba `Vendas`.
6. No canto superior direito, clique em **Implantar** → **Nova implantação**:
   - Em **Selecionar tipo** (ícone de engrenagem), escolha **App da Web**.
   - **Descrição**: `Webhook PDV Açaíteria Cantalice`
   - **Executar como**: `Eu` (sua conta Google)
   - **Quem pode acessar**: `Qualquer pessoa`
7. Clique em **Implantar**, autorize as permissões solicitadas pela sua conta Google e **copie a URL do App da Web** gerada (terminada em `/exec`).
8. No sistema de Caixa (Tela 1), clique no botão **⚙️** no topo direito, cole a URL copiada e clique em **Salvar**.

Pronto! A partir desse momento, todo pedido confirmado como pago será registrado automaticamente na aba `Vendas` da sua planilha.
