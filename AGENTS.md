# 🤖 AGENTS.md — Guia de Desenvolvimento & Contexto para Agentes de IA

Este documento é a referência canônica para qualquer agente de IA ou desenvolvedor que vá ler, modificar, testar ou estender o código do repositório **cantalice-pdv**.

---

## 📌 1. Visão Geral do Projeto

* **Nome do Projeto:** `cantalice-pdv` (Açaíteria Cantalice — Sistema de Ponto de Venda e Comandas)
* **Objetivo:** Sistema de frente de caixa (PDV) otimizado para operação rápida de balcão em uma açaíteria, incluindo:
  * Venda de **Açaí Self-Service por Peso** com suporte duplo: leitura em tempo real de **balança física de checkout via cabo USB** (Web Serial API, protocolo Toledo P03 / UPX a 9600 baud) e **digitação manual direta** em gramas com fallback transparente caso desconectada.
  * Catálogo de **Produtos de Preço Fixo** (copos montados, milkshakes, picolés, bebidas).
  * **Comanda Lateral em Tempo Real** estilizada como recibo de papel serrilhado (suporta criação de novos pedidos e edição de pedidos existentes).
  * **Quadro de Pedidos** diário com cards estilo *Post-it*, filtros de status (`Todos`, `Pendentes`, `Pagos`) e baixa rápida de pagamento via modal centralizado.
  * **Modal de Detalhes e Ações** para consulta de itens, reversão de pagamentos e atalho para edição completa na comanda.
  * **Modais Customizados do Sistema:** `PaymentModal` para liquidação com cálculo de taxas e `ConfirmModal` para confirmações visuais seguras (substituindo diálogos nativos do navegador).
  * **Painel Administrativo com Senha** (PIN `0805`) para ajuste do preço do quilo e CRUD do cardápio.
  * **Persistência Local** contínua via `localStorage` (Zustand persist).
  * **Scripts de Integração com Google Sheets** para sincronização de vendas via Google Apps Script.

### Histórico Relevante
O projeto nasceu como uma SPA modular em JavaScript Vanilla (ES6 modules nativos) e foi migrado para uma arquitetura moderna e escalável em **React 18 + TypeScript + Vite + Tailwind CSS + Zustand**.

---

## 🛠️ 2. Stack Tecnológica

| Camada / Função | Tecnologia | Versão | Observações |
|---|---|---|---|
| **Core / UI** | React | `^18.3.1` | Hooks modernos, componentes funcionais estritos |
| **Linguagem** | TypeScript | `^5.9.3` | Tipagem estrita (`strict: true`), sem uso de `any` desnecessário |
| **Bundler & Dev Server** | Vite | `^5.4.21` | Rápido HMR, configurado para rodar na porta 3000 |
| **Gerenciamento de Estado** | Zustand | `^4.5.5` | Store única centralizada com middleware `persist` |
| **Estilização** | Tailwind CSS | `^3.4.19` | Paleta customizada (`acai`, `postit`), utilitários em `src/index.css` |
| **Tipografia & Ícones** | Google Fonts + Font Awesome 6 | Web / CDN | *Plus Jakarta Sans* (sans), *JetBrains Mono* (mono), FA 6 Free |

---

## 📁 3. Estrutura de Diretórios

```text
cantalice-pdv/
├── .gitignore
├── index.html                  # HTML base, fontes Google e Font Awesome CDN
├── package.json                # Dependências e scripts npm
├── postcss.config.js           # Configuração do PostCSS (Tailwind + Autoprefixer)
├── tailwind.config.js          # Temas, fontes (Plus Jakarta, JetBrains Mono) e cores customizadas (com acai-950)
├── tsconfig.json               # Configurações TypeScript da aplicação
├── tsconfig.node.json          # Configurações TypeScript para arquivos de tooling Vite
├── vite.config.ts              # Configuração do servidor Vite (porta 3000)
├── README.md                   # Documentação inicial e guia rápido de execução
├── scripts/
│   └── google-apps-script.gs   # Código Apps Script para receber vendas na planilha Google Sheets
└── src/
    ├── main.tsx                # Ponto de entrada React (createRoot)
    ├── App.tsx                 # Layout principal, controle de telas ativas e container de toasts
    ├── index.css               # Estilos globais Tailwind, recibo serrilhado (.receipt-card) e LCD
    ├── types.ts                # Definições completas de tipos e interfaces TypeScript
    ├── store.ts                # Store Zustand com estados e ações de todo o ciclo de vida
    ├── assets/
    │   └── styles.css          # Estilos auxiliares / legados
    ├── config/
    │   ├── catalog.ts          # Produtos pré-cadastrados e constantes de peso/preço padrão
    │   └── paymentMethods.ts   # Formas de pagamento e taxas percentuais da maquininha
    ├── utils/
    │   └── formatters.ts       # Cálculos monetários (roundCurrency), datas BR, códigos (#001)
    ├── views/
    │   ├── OrdersBoardView.tsx # Tela 1: Quadro diário de pedidos e filtros
    │   └── NewOrderView.tsx    # Tela 2: Criação e edição de pedidos (Comanda + Balança + Catálogo)
    └── components/
        ├── ConfirmModal.tsx        # Modal global customizado para confirmações (substitui window.confirm/alert)
        ├── Header.tsx              # Cabeçalho sticky unificado com relógio e atalhos
        ├── OrderCard.tsx           # Card estilo Post-it com resumo do pedido e baixa rápida
        ├── OrderDetailsModal.tsx   # Modal de inspeção detalhada, reversão de pagamento e atalho para edição
        ├── PaymentModal.tsx        # Modal centralizado de seleção de método de pagamento
        ├── ReceiptCart.tsx         # Comanda lateral estilizada como recibo (criação e edição de pedidos)
        ├── ScaleSimulator.tsx      # Simulador visual da balança com visor simplificado e presets
        └── SettingsModal.tsx       # Modal de configurações restrito por PIN de segurança
```

---

## ⚡ 4. Scripts e Comandos de Desenvolvimento

Todos os comandos devem ser executados a partir da raiz do projeto:

```bash
# Instalação das dependências
npm install

# Iniciar ambiente de desenvolvimento (porta 3000 com HMR)
npm run dev

# Checagem de tipos TypeScript + Build de produção
npm run build

# Visualizar build localmente
npm run preview
```

> **Atenção para Agentes:** Sempre rode `npm run build` após realizar alterações em arquivos `.ts` ou `.tsx` para certificar-se de que a checagem do compilador TypeScript (`tsc`) passa com sucesso e nenhum erro de tipo foi introduzido.

---

## 🧩 5. Modelo de Dados & Tipos (`src/types.ts`)

### Itens de Pedido (`OrderItem`)
Os itens podem ser de dois tipos discriminados pela propriedade `type`:
1. **`SelfServiceItem` (`type: 'SELF_SERVICE'`):**
   * Venda a granel calculada por peso.
   * Contém `weightGrams` (peso em gramas) e `pricePerKg` (preço do kg vigente no momento da inclusão).
   * Subtotal: `(weightGrams / 1000) * pricePerKg`.
2. **`FixedItem` (`type: 'FIXED'`):**
   * Produtos pré-embalados ou receitas com preço fixo.
   * Contém `productId`, `quantity` e `unitPrice`.
   * Subtotal: `quantity * unitPrice`.

### Pedido (`Order`)
```typescript
export interface Order {
  id: number;              // ID numérico sequencial (ex: 1, 2, 3...)
  code: string;            // Código formatado legível (ex: '#001', '#002')
  date: string;            // Data no formato DD/MM/AAAA
  time: string;            // Hora no formato HH:mm (24h)
  status: OrderStatus;     // 'PENDING' | 'PAID'
  items: OrderItem[];      // Array de itens (peso ou fixo)
  total: number;           // Valor monetário total somado e arredondado
  paymentMethod?: string;  // Nome da forma de pagamento utilizada (ex: 'Pix', 'Dinheiro')
}
```

### Produto Fixo do Catálogo (`FixedProduct`)
```typescript
export interface FixedProduct {
  id: string;              // Identificador único (ex: 'copo-300', 'prod-m8f3k2')
  name: string;            // Nome exibido no cardápio
  description: string;     // Detalhes dos adicionais / sabor
  price: number;           // Preço unitário em BRL
  icon: string;            // Classe do Font Awesome (ex: 'fa-glass-water')
  badge: string;           // Etiqueta visual (ex: '300 ml', 'Unidade')
  colorClass: string;      // Classes Tailwind de cor de fundo e texto
}
```

---

## 🧠 6. Gerenciamento de Estado (`src/store.ts`)

O estado global é gerenciado pelo **Zustand** com o middleware `persist`.

### Chave de Persistência no LocalStorage
* **Chave:** `cantalice_pdv_storage`
* **Campos persistidos:**
  * `orders`: Lista de pedidos do dia.
  * `nextOrderSequence`: Contador incremental do próximo número de pedido.
  * `currentPricePerKg`: Preço configurado para o quilo do açaí (padrão: `R$ 60,00`).
  * `products`: Lista dinâmica de produtos fixos (permite novos cadastros e edições).

### Seções da Store
1. **Navegação & Feedback:**
   * `activeView`: `'ORDERS_BOARD'` (Quadro de Pedidos) ou `'NEW_ORDER'` (Novo Pedido / Edição).
   * `toasts`: Fila de notificações transitórias com auto-dismiss em 3000ms.
   * `confirmModal`: Configuração do modal global de confirmação (`openConfirmModal`, `closeConfirmModal`), com suporte a variantes (`warning`, `danger`, `info`).
2. **Segurança & Painel Administrativo:**
   * `ADMIN_PIN`: Definido em `SettingsModal.tsx` como `'0805'`.
   * Permite alterar o preço do quilo e gerenciar produtos do cardápio (adicionar, editar preço/descrição, excluir).
3. **Comanda e Ciclo de Vida do Pedido:**
   * `currentComandaItems`: Itens em montagem na comanda atual.
   * `finalizeNewOrder()`: Cria um novo pedido com status `'PENDING'` (ou salva edições via `saveEditingOrder()`), limpa a comanda e redireciona para `'ORDERS_BOARD'`.
   * **Modo de Edição Integrado:**
     * `editingOrderId`: ID do pedido sendo editado (ou `null`).
     * `startEditingOrder(orderId)`: Carrega os itens do pedido diretamente na comanda (`NEW_ORDER`) para permitir adicionar/pesar novos itens ou retificar quantidades.
     * `saveEditingOrder()`: Atualiza os itens e recalcula o total do pedido existente.
     * `cancelEditingOrder()`: Descarta as alterações e retorna ao quadro de pedidos.
4. **Liquidação e Baixa de Pagamentos (`PaymentModal`):**
   * `paymentModalOrderId`: ID do pedido aberto para baixa de pagamento.
   * `openPaymentModal(orderId)` e `closePaymentModal()`.
   * `markOrderAsPaid(orderId, paymentMethod)`: Registra pagamento e aplica status `'PAID'`.
   * `revertOrderPayment(orderId)`: Permite estornar/reverter um pedido pago de volta para `'PENDING'`.
5. **Balança de Balcão e Integração Serial (`ScaleSimulator.tsx` + `scaleSerialService.ts`):**
   * `simulatedWeightGrams`: Peso atual em gramas exibido no visor LCD.
   * `scaleConnectionStatus`: Status da conexão serial (`'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'UNSUPPORTED' | 'ERROR'`).
   * `isPhysicalScaleActive` e `isWeightStable`: Indicadores de hardware; quando a balança está ativa, a adição à comanda é bloqueada se o peso estiver instável/oscilando ou for `0g`.
   * `setSimulatedWeight(grams)`: Digitação manual direta de peso pelo operador (sem botões de preset).
   * `connectPhysicalScale()`, `disconnectPhysicalScale()`, `initPhysicalScaleAutoConnect()`: Ações assíncronas para controle da porta USB.
   * `addSelfServiceToComanda()`: Adiciona a pesagem atual como item na comanda com validações de peso e estabilidade.

---

## 📐 7. Regras de Negócio e Convenções

1. **Arredondamento e Precisão Financeira:**
   * Utilize sempre `roundCurrency(val)` de `src/utils/formatters.ts` para evitar erros de ponto flutuante do JavaScript (`Math.round((value + Number.EPSILON) * 100) / 100`).
   * A formatação em moeda BRL é feita exclusivamente por `formatBRL(val)` (`R$ 0,00`).
2. **Formatação de Códigos e Horários:**
   * Pedidos são numerados com padding de 3 dígitos: `#001`, `#002`, etc.
   * Data e hora seguem o fuso horário local e padrão brasileiro (`pt-BR`).
3. **Formas de Pagamento e Taxas (`src/config/paymentMethods.ts`):**
   * `Pix`: 0,0%
   * `Dinheiro`: 0,0%
   * `Cartão de Débito`: 1,5%
   * `Cartão de Crédito`: 3,2% (taxa unificada da maquininha)
4. **Design e Identidade Visual:**
   * Cores principais baseadas no tom de Açaí: `#1e013a` (`acai-950`), `#3b0764` (`acai-900`) até `#faf5ff` (`acai-50`).
   * Destaques em amarelo dourado / âmbar (`amber-300`, `amber-400`).
   * Cards de pedidos utilizam estilo post-it com fundo amarelo suave (`#FEF9C3` pendente e `#FFFBEB` pago).
   * Comanda lateral usa estilo serrilhado de recibo com classes `.receipt-card` e `.receipt-zig-bottom`.
   * Diálogos de confirmação usam `ConfirmModal` em vez de `window.confirm()` nativo.

---

## 🔌 8. Integrações & Roadmap

### Integração com Google Sheets (`scripts/google-apps-script.gs`)
* O repositório inclui o script Apps Script pronto para implantação como Web App (`doPost`).
* Estrutura de colunas da aba `Vendas`:
  `ID Venda | Data | Produto | Quantidade | Preço Unitário (R$) | Valor Bruto (R$) | Forma de Pagamento | Taxa (%) | Valor Taxa (R$) | Valor Líquido (R$)`.
* Em versões futuras ou extensões, a comunicação com o Webhook pode ser restabelecida como um serviço em `src/services/sheetsService.ts`.

### Balança Serial Física (Web Serial API) — ✅ Implementado
> **Status:** **Implementado e integrado.**
* **Serviço de Comunicação (`src/services/scaleSerialService.ts`):** Singleton com controle de ciclo de vida da porta USB via `navigator.serial`.
* **Configuração e Protocolo:** 9600 baud, 8N1. Parser estrito do protocolo de checkout Toledo P03 / UPX EA-20 com delimitadores `STX` (`\x02`) e `ETX` (`\x03`), capturando peso bruto/líquido e flag de estabilidade.
* **Auto-reconexão:** Na montagem do componente, tenta auto-conectar silenciosamente caso a porta já tenha sido autorizada anteriormente via `navigator.serial.getPorts()`.
* **Fallback e Digitação Manual:** Quando a balança estiver desconectada ou o navegador não suportar a Web Serial API (ex: Firefox/Safari), o sistema opera em modo manual onde o operador digita diretamente o peso em gramas em um campo numérico simples e limpo (sem botões de presets fixos).
* **Segurança na Pesagem:** A adição à comanda é bloqueada caso o peso seja `0g` ou a balança esteja oscilando (`isWeightStable === false`).

---

## 📋 9. Guia de Conduta para Agentes

Ao interagir com este repositório, você deve:

1. **Preservar a integridade da UI:**
   * Respeite os padrões de acessibilidade e o tema visual (Açaí, Post-it, Recibo).
2. **Manter o código tipado e limpo:**
   * Novos componentes devem residir em `src/components/` ou `src/views/`.
   * Novas funções de apoio monetário ou de formatação devem ficar em `src/utils/formatters.ts`.
   * Tipos novos devem ser adicionados explicitamente em `src/types.ts`.
3. **Verificação Obrigatória:**
   * Sempre teste a compilação com `npm run build` antes de finalizar qualquer intervenção.
   * Verifique se as dependências do `package.json` permanecem íntegras.
4. **Boas Práticas com Hardware (Web Serial API):**
   * Respeite a liberação de locks de streams (`reader.releaseLock()`) e fechamento assíncrono de portas no `scaleSerialService.ts` para evitar `InvalidStateError`.
   * Sempre preserve o fallback transparente de digitação manual caso a Web Serial API não esteja disponível.
