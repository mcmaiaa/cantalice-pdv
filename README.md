# 🍧 Açaíteria Cantalice — Sistema de Caixa (PDV)

Sistema de Ponto de Venda (PDV) e controle de comandas para a **Açaíteria Cantalice**, desenvolvido com **React**, **TypeScript**, **Vite**, **Tailwind CSS** e **Zustand**.

---

## 🚀 Como Executar

1. **Instale as dependências:**
   ```bash
   npm install
   ```

2. **Inicie o sistema:**
   ```bash
   npm run dev
   ```

3. Acesse `http://localhost:3000` no navegador.

---

## 📱 Principais Funcionalidades

* **📋 Quadro de Pedidos:** Acompanhamento dos pedidos do dia em cards estilo *Post-it*, com filtros rápidos (Todos, Pendentes e Pagos) e confirmação de pagamento em 1 clique.
* **⚖️ Novo Pedido & Balança:** Comanda lateral em tempo real, visor digital para venda de açaí no peso (R$/kg) e catálogo de produtos com preço fixo.
* **🔍 Detalhes e Edição:** Modal para conferir os itens da comanda, alterar peso/quantidades antes de fechar a conta e selecionar a forma de pagamento.

---

## 🛠️ Tecnologias

* **React 18** & **TypeScript**
* **Vite** (ambiente leve e rápido)
* **Tailwind CSS** (design personalizado com tema Açaí)
* **Zustand** (gerenciamento de estado centralizado)
* **Font Awesome 6** (ícones)

---

## 🔌 Próximas Integrações

* **Balança UBX:** Leitura automática do peso no visor via porta Serial/USB (Web Serial API).
* **Google Planilhas:** Sincronização automática de vendas com o Google Sheets via Apps Script.
