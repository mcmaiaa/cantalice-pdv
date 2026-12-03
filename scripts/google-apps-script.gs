/**
 * ============================================================================
 * AÇAÍTERIA CANTALICE — INTEGRAÇÃO PDV <-> GOOGLE PLANILHAS
 * Arquivo: scripts/google-apps-script.gs
 * ============================================================================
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
 * - Se receber `payload.removeOrderId`: apaga as linhas daquele pedido na aba "Vendas" (reversão de pagamento)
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

    const sheet = getOrCreateVendasSheet();

    // 2. Reversão de Pagamento: remove o pedido da aba "Vendas"
    if (payload.removeOrderId) {
      const removed = removeOrderFromVendasSheet(
        sheet,
        payload.removeOrderId,
        payload.removeOrderDate
      );
      return createJsonResponse({
        status: 'success',
        removedRows: removed
      });
    }

    // 3. Registro de Vendas (aba "Vendas")
    const rows = payload.rows || [];

    if (rows.length === 0) {
      return createJsonResponse({ status: 'empty', message: 'Nenhuma linha recebida.' });
    }

    // Garante que não existam linhas antigas do mesmo pedido antes de inserir
    if (rows[0] && rows[0].idVenda) {
      removeOrderFromVendasSheet(sheet, rows[0].idVenda, rows[0].data);
    }

    // Procura a primeira linha com a Coluna A (ID Venda) vazia a partir da linha 2
    const startRow = getNextAvailableRow(sheet);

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
    targetRange.clearDataValidations();
    targetRange.setValues(values);

    // Aplica formatação numérica e mantém o zebrado/bordas da planilha
    formatDataRows(sheet, startRow, values.length);

    return createJsonResponse({
      status: 'success',
      insertedRows: values.length,
      startRow: startRow
    });
  } catch (error) {
    return createJsonResponse({
      status: 'error',
      message: error.toString()
    });
  }
}

/**
 * Normaliza o valor da célula de data (Coluna B) para DD/MM/AAAA
 */
function normalizeDateCell(value, displayValue) {
  if (value instanceof Date) {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), 'dd/MM/yyyy');
  }
  return String(displayValue || value || '').trim();
}

/**
 * Remove todas as linhas de um pedido (pelo ID Venda na Coluna A) e reorganiza as linhas restantes sem buracos.
 * Para IDs legados curtos (ex: "#001"), também exige correspondência da data quando informada,
 * evitando apagar vendas de dias anteriores.
 */
function removeOrderFromVendasSheet(sheet, orderId, orderDate) {
  const maxRow = Math.max(sheet.getLastRow(), 1);
  if (maxRow <= 1) return 0;

  const targetId = String(orderId).trim();
  const targetDate = orderDate ? String(orderDate).trim() : '';
  const isLegacyShortId = /^#\d+$/.test(targetId);

  const dataRange = sheet.getRange(2, 1, maxRow - 1, HEADERS.length);
  const allValues = dataRange.getValues();
  const allDisplayValues = dataRange.getDisplayValues();

  const keptRows = [];
  var removedCount = 0;

  for (var i = 0; i < allValues.length; i++) {
    var rowId = String(allDisplayValues[i][0] || allValues[i][0] || '').trim();
    if (rowId === '') continue;

    var matchesId = rowId === targetId;
    var matchesDate = true;
    if (isLegacyShortId && targetDate !== '') {
      matchesDate = normalizeDateCell(allValues[i][1], allDisplayValues[i][1]) === targetDate;
    }

    if (matchesId && matchesDate) {
      removedCount++;
    } else {
      keptRows.push(allValues[i]);
    }
  }

  if (removedCount > 0) {
    dataRange.clearContent();
    if (keptRows.length > 0) {
      const writeRange = sheet.getRange(2, 1, keptRows.length, HEADERS.length);
      writeRange.clearDataValidations();
      writeRange.setValues(keptRows);
      formatDataRows(sheet, 2, keptRows.length);
    }
  }

  return removedCount;
}

/**
 * Retorna a primeira linha onde a Coluna A (ID Venda) está vazia (a partir da linha 2)
 */
function getNextAvailableRow(sheet) {
  const maxCheck = Math.max(sheet.getLastRow(), 100);
  const colA = sheet.getRange(2, 1, maxCheck, 1).getValues();
  for (var i = 0; i < colA.length; i++) {
    if (String(colA[i][0]).trim() === '') {
      return i + 2;
    }
  }
  return maxCheck + 2;
}

/**
 * Cria ou atualiza a aba "Produtos" mantendo os preços e o design zebrado sincronizados
 */
function syncProdutosSheet(catalog) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(PRODUTOS_SHEET_NAME);

  if (!sheet) {
    sheet = ss.insertSheet(PRODUTOS_SHEET_NAME);
  }

  sheet.clearContents();

  const headerRange = sheet.getRange(1, 1, 1, PRODUTOS_HEADERS.length);
  headerRange.clearDataValidations();
  headerRange.setValues([PRODUTOS_HEADERS]);
  headerRange
    .setBackground('#3b0764')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontSize(10)
    .setFontFamily('Inter, Arial, sans-serif')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  sheet.setRowHeight(1, 38);
  sheet.setFrozenRows(1);

  const widths = [110, 230, 140, 280, 150, 160];
  widths.forEach(function (w, i) {
    sheet.setColumnWidth(i + 1, w);
  });

  const rawDate = catalog.updatedAt;
  const updatedAt =
    typeof rawDate === 'object' && rawDate !== null
      ? (rawDate.date || '') + ' ' + (rawDate.time || '')
      : String(rawDate || '');

  const rows = [
    [
      'PROD-001',
      'Self-service de açaí',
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
  dataRange.clearDataValidations();
  dataRange.setValues(rows);
  dataRange
    .setFontFamily('Inter, Arial, sans-serif')
    .setFontSize(10)
    .setFontColor('#1f2937')
    .setVerticalAlignment('middle')
    .setBorder(true, true, true, true, true, true, '#e5e7eb', SpreadsheetApp.BorderStyle.SOLID);

  for (var i = 0; i < rows.length; i++) {
    var rowNum = i + 2;
    sheet.setRowHeight(rowNum, 30);
    sheet
      .getRange(rowNum, 1, 1, PRODUTOS_HEADERS.length)
      .setBackground(rowNum % 2 === 0 ? '#faf5ff' : '#ffffff');
  }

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
    .setBackground('#3b0764')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontSize(10)
    .setFontFamily('Inter, Arial, sans-serif')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  sheet.setRowHeight(1, 38);
  sheet.setFrozenRows(1);

  const widths = [155, 110, 230, 110, 150, 140, 180, 95, 130, 145];
  widths.forEach(function (w, i) {
    sheet.setColumnWidth(i + 1, w);
  });
}

/**
 * Aplica formatação de moeda, porcentagem, peso/quantidade, zebrado e bordas nas linhas inseridas
 */
function formatDataRows(sheet, startRow, numRows) {
  const fullRange = sheet.getRange(startRow, 1, numRows, HEADERS.length);
  fullRange
    .setFontFamily('Inter, Arial, sans-serif')
    .setFontSize(10)
    .setFontColor('#1f2937')
    .setVerticalAlignment('middle')
    .setBorder(true, true, true, true, true, true, '#e5e7eb', SpreadsheetApp.BorderStyle.SOLID);

  for (var i = 0; i < numRows; i++) {
    var r = startRow + i;
    sheet.setRowHeight(r, 30);
    sheet
      .getRange(r, 1, 1, HEADERS.length)
      .setBackground(r % 2 === 0 ? '#faf5ff' : '#ffffff');
  }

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
