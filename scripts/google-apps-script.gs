/**
 * ============================================================================
 * AÇAÍTERIA CANTALICE — INTEGRAÇÃO PDV <-> GOOGLE PLANILHAS
 * Arquivo: scripts/google-apps-script.gs
 * ============================================================================
 *
 * INSTRUÇÕES DE USO:
 * 1. Abra sua planilha do Google Sheets.
 * 2. No menu superior, clique em "Extensões" > "Apps Script".
 * 3. Apague qualquer código existente, cole todo o conteúdo deste arquivo e salve (Ctrl+S).
 * 4. (Opcional) Execute a função `setupVendasSheet` uma vez pelo botão "Executar" para
 *    criar/formatar automaticamente a aba "Vendas" com cabeçalho estilizado.
 * 5. Clique em "Implantar" > "Nova implantação" > Tipo: "App da Web".
 *    - Executar como: "Eu" (seu e-mail)
 *    - Quem pode acessar: "Qualquer pessoa"
 * 6. Copie a URL gerada (terminada em /exec) e cole no botão ⚙️ do PDV.
 */

const SHEET_NAME = 'Vendas';
const PRODUTOS_SHEET_NAME = 'Produtos';

const HEADERS = [
  'ID Venda',
  'Data',
  'Produto',
  'Quantidade',
  'Preço Unitário (R$)',
  'Valor Bruto (R$)',
  'Forma de Pagamento',
  'Taxa (%)',
  'Valor Taxa (R$)',
  'Valor Líquido (R$)'
];

const PRODUTOS_HEADERS = [
  'Código',
  'Produto',
  'Categoria',
  'Descrição',
  'Preço Atual (R$)',
  'Última Atualização'
];

/**
 * Recebe requisições POST enviadas pelo PDV (sheetsService.ts)
 * - Se receber `payload.catalog`: sincroniza a aba "Produtos" com o cardápio e preço do quilo atuais
 * - Se receber `payload.rows`: registra os itens vendidos na aba "Vendas"
 * @param {GoogleAppsScript.Events.DoPost} e
 */
function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);

    // 1. Sincronização de Preços e Cardápio (aba "Produtos")
    if (payload.catalog) {
      const totalProdutos = syncProdutosSheet(payload.catalog);
      return createJsonResponse({
        status: 'success',
        syncedProducts: totalProdutos
      });
    }

    // 2. Registro de Vendas (aba "Vendas")
    const sheet = getOrCreateVendasSheet();
    const rows = payload.rows || [];

    if (rows.length === 0) {
      return createJsonResponse({ status: 'empty', message: 'Nenhuma linha recebida.' });
    }

    const startRow = sheet.getLastRow() + 1;

    const values = rows.map(function (r) {
      return [
        r.idVenda,
        r.data,
        r.produto,
        Number(r.quantidade),
        Number(r.precoUnitario),
        Number(r.valorBruto),
        r.formaPagamento,
        Number(r.taxaPct),
        Number(r.valorTaxa),
        Number(r.valorLiquido)
      ];
    });

    const targetRange = sheet.getRange(startRow, 1, values.length, HEADERS.length);
    targetRange.setValues(values);

    // Formatação numérica e visual das linhas inseridas
    formatDataRows(sheet, startRow, values.length);

    return createJsonResponse({
      status: 'success',
      insertedRows: values.length
    });
  } catch (error) {
    return createJsonResponse({
      status: 'error',
      message: error.toString()
    });
  }
}

/**
 * Cria ou atualiza a aba "Produtos" mantendo os preços sincronizados com o PDV
 */
function syncProdutosSheet(catalog) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(PRODUTOS_SHEET_NAME);

  if (!sheet) {
    sheet = ss.insertSheet(PRODUTOS_SHEET_NAME);
  }

  sheet.clearContents();

  // Cabeçalho estilizado
  const headerRange = sheet.getRange(1, 1, 1, PRODUTOS_HEADERS.length);
  headerRange.setValues([PRODUTOS_HEADERS]);
  headerRange
    .setBackground('#3b0764')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontFamily('Inter, Arial, sans-serif')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  sheet.setRowHeight(1, 34);
  sheet.setFrozenRows(1);

  const widths = [110, 230, 140, 280, 150, 160];
  widths.forEach(function (w, i) {
    sheet.setColumnWidth(i + 1, w);
  });

  const updatedAt = catalog.updatedAt || '';
  const rows = [
    [
      'SELF-KG',
      'Self-service de açaí (Quilo)',
      'Por Peso (kg)',
      'Valor configurado para a balança de atendimento',
      Number(catalog.pricePerKg || 0),
      updatedAt
    ]
  ];

  const products = catalog.products || [];
  products.forEach(function (p) {
    rows.push([
      p.id,
      p.name,
      p.badge || 'Unidade',
      p.description || '',
      Number(p.price || 0),
      updatedAt
    ]);
  });

  const dataRange = sheet.getRange(2, 1, rows.length, PRODUTOS_HEADERS.length);
  dataRange.setValues(rows);
  dataRange.setFontFamily('Inter, Arial, sans-serif').setVerticalAlignment('middle');

  sheet.getRange(2, 1, rows.length, 1).setHorizontalAlignment('center');
  sheet.getRange(2, 3, rows.length, 1).setHorizontalAlignment('center');
  sheet.getRange(2, 5, rows.length, 1).setNumberFormat('R$ #,##0.00');
  sheet.getRange(2, 6, rows.length, 1).setHorizontalAlignment('center');

  return rows.length;
}

/**
 * Obtém a aba "Vendas" ou a cria com cabeçalho estilizado caso não exista
 */
function getOrCreateVendasSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);

  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }

  if (sheet.getLastRow() === 0) {
    setupVendasSheet();
  }

  return sheet;
}

/**
 * Configura e estiliza o cabeçalho da aba "Vendas" na paleta Açaíteria Cantalice
 */
function setupVendasSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);

  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }

  const headerRange = sheet.getRange(1, 1, 1, HEADERS.length);
  headerRange.setValues([HEADERS]);
  headerRange
    .setBackground('#3b0764') // acai-900
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontFamily('Inter, Arial, sans-serif')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  sheet.setRowHeight(1, 34);
  sheet.setFrozenRows(1);

  // Larguras ideais para leitura
  const widths = [90, 110, 230, 110, 150, 140, 180, 95, 130, 145];
  widths.forEach(function (w, i) {
    sheet.setColumnWidth(i + 1, w);
  });
}

/**
 * Aplica formatação de moeda, porcentagem, peso/quantidade e alinhamento nas linhas inseridas
 */
function formatDataRows(sheet, startRow, numRows) {
  const fullRange = sheet.getRange(startRow, 1, numRows, HEADERS.length);
  fullRange.setFontFamily('Inter, Arial, sans-serif').setVerticalAlignment('middle');

  // Coluna 1 (ID Venda) e Coluna 2 (Data): centralizadas
  sheet.getRange(startRow, 1, numRows, 2).setHorizontalAlignment('center');

  // Coluna 4 (Quantidade - suporta decimais para kg e inteiros para un)
  sheet.getRange(startRow, 4, numRows, 1).setNumberFormat('0.000');

  // Colunas 5 e 6 (Preço Unitário e Valor Bruto): Moeda R$
  sheet.getRange(startRow, 5, numRows, 2).setNumberFormat('R$ #,##0.00');

  // Coluna 7 (Forma de Pagamento): centralizada
  sheet.getRange(startRow, 7, numRows, 1).setHorizontalAlignment('center');

  // Coluna 8 (Taxa %): Porcentagem
  sheet.getRange(startRow, 8, numRows, 1).setNumberFormat('0.0%');

  // Colunas 9 e 10 (Valor Taxa e Valor Líquido): Moeda R$
  sheet.getRange(startRow, 9, numRows, 2).setNumberFormat('R$ #,##0.00');
}

/**
 * Helper para retornar resposta JSON no Apps Script
 */
function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(
    ContentService.MimeType.JSON
  );
}
