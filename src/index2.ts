import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { TextItem } from "pdfjs-dist/types/src/display/api.js";
import { Cell, Transaction } from "../types/table.js";
import {
  buildColumnMap,
  findHeaderRow,
  groupRows,
  groupTransactionRows,
  parseTransactionRow,
  trimFooterRows,
  type PageBounds,
} from "../lib/utils.js";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

const pdfPath = join(__dirname, "../lib/test1.pdf");
// const pdfPath = join(__dirname, "../lib/zf.pdf");
async function main() {
  const data = new Uint8Array(readFileSync(pdfPath));

  const pdf = await getDocument({ data }).promise;

  const allTransactions: Transaction[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();

    const items = textContent.items.filter(
      (item): item is TextItem => "str" in item,
    );

    const cells: Cell[] = items
      .map((item) => ({
        text: item.str.trim(),
        x: item.transform[4],
        y: item.transform[5],
      }))
      .filter((cell) => cell.text.length > 0);

    const rows = groupRows(cells);

    const headerIndex = findHeaderRow(rows);

    if (headerIndex === -1) {
      console.warn(`${pageNum}페이지에서 거래 헤더를 찾지 못했습니다.`);
      continue;
    }
    const headerRow = rows[headerIndex];

    const columnMap = buildColumnMap(headerRow);

    const pageBounds: PageBounds | undefined =
      cells.length > 0
        ? {
            minY: Math.min(...cells.map((cell) => cell.y)),
            maxY: Math.max(...cells.map((cell) => cell.y)),
          }
        : undefined;

    const transactionRows = trimFooterRows(
      rows.slice(headerIndex + 1),
      columnMap,
      pageBounds,
    );
    const groupedRows = groupTransactionRows(
      transactionRows,
      columnMap,
      pageBounds,
    );

    const transactions = groupedRows
      .map((row) => parseTransactionRow(row, columnMap))
      .filter((tx) => tx.transactionDate);

    allTransactions.push(...transactions);
  }

  console.log(JSON.stringify(allTransactions, null, 2));
}

main().catch(console.error);
