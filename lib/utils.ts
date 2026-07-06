import { Cell, ColumnMap, Transaction } from "../types/table.js";

export interface PageBounds {
  minY: number;
  maxY: number;
}

export function groupRows(cells: Cell[], tolerance = 2): Cell[][] {
  // 위에서 아래 순으로 정렬
  const sorted = [...cells].sort((a, b) => b.y - a.y);

  const rows: Cell[][] = [];

  for (const cell of sorted) {
    // 같은 y값의 Row 찾기
    let row = rows.find((r) => Math.abs(r[0].y - cell.y) <= tolerance);

    if (!row) {
      row = [];
      rows.push(row);
    }

    row.push(cell);
  }

  // 각 Row를 x 순으로 정렬
  rows.forEach((row) => row.sort((a, b) => a.x - b.x));

  // text만 반환
  return rows;
}

function normalize(text: string): string {
  return text.replace(/\s+/g, "");
}

export const COLUMN_DEFINITIONS = [
  {
    key: "transactionDate",
    keywords: ["거래일시", "거래일자", "거래일", "일자", "날짜"],
  },
  {
    key: "transactionTime",
    keywords: ["거래시각", "거래시간", "시간", "시각"],
  },
  {
    key: "amount",
    keywords: ["거래금액", "금액", "찾으신금액", "맡기신금액"],
  },
  {
    key: "transactionType",
    keywords: ["거래구분", "구분", "입출금", "거래종류"],
  },
  {
    key: "description",
    keywords: ["거래내용", "통장적요", "적요", "사용처", "상호"],
  },
  {
    key: "withdraw",
    keywords: ["출금", "출금(원)", "출금액", "찾으신금액"],
  },
  {
    key: "deposit",
    keywords: ["입금", "입금(원)", "입금액", "맡기신금액"],
  },
  {
    key: "note",
    keywords: [
      "거래기록사항",
      "기록사항",
      "적요내용",
      "비고",
      "메모",
      "참고",
      "내용",
    ],
  },
] as const;

const EXCLUDED_HEADER_KEYWORDS = ["거래후잔액"];

const FOOTER_KEYWORDS = [
  "페이지",
  "page",
  "조회일",
  "조회시",
  "조회기간",
  "안내사항",
  "안내문",
  "문의전화",
  "고객센터",
  "금융거래",
  "명세서",
  "전자금융",
  "책임",
  "법률",
  "copyright",
  "총건수",
  "합계금액",
  "이하여백",
  "끝.",
];

const FOOTER_PATTERNS = [
  /^\d+\s*\/\s*\d+$/,
  /^-\s*\d+\s*-$/,
  /페이지\s*\d+/i,
  /^\d+\s*페이지$/,
];

const HEADER_KEYWORDS = [
  ...COLUMN_DEFINITIONS.flatMap((column) => column.keywords),
  ...EXCLUDED_HEADER_KEYWORDS,
];

function resolveColumnKey(normalized: string): string | undefined {
  if (EXCLUDED_HEADER_KEYWORDS.includes(normalized)) {
    return undefined;
  }

  let matchedKey: string | undefined;
  let matchedLength = 0;

  for (const column of COLUMN_DEFINITIONS) {
    for (const keyword of column.keywords) {
      if (normalized === keyword && keyword.length > matchedLength) {
        matchedKey = column.key;
        matchedLength = keyword.length;
      }
    }
  }

  return matchedKey;
}

export function findHeaderRow(rows: Cell[][]): number {
  let bestIndex = -1;
  let bestScore = 0;

  for (let i = 0; i < rows.length; i++) {
    const normalizedRow = rows[i].map((cell) => normalize(cell.text));
    const score = HEADER_KEYWORDS.filter((keyword) =>
      normalizedRow.includes(keyword),
    ).length;

    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  }

  return bestIndex;
}

function rowText(row: Cell[]): string {
  return normalize(row.map((cell) => cell.text).join(""));
}

function isInFooterZone(row: Cell[], pageBounds: PageBounds): boolean {
  const rowY = Math.min(...row.map((cell) => cell.y));
  const threshold =
    pageBounds.minY + (pageBounds.maxY - pageBounds.minY) * 0.12;
  return rowY <= threshold;
}

export function isFooterRow(
  row: Cell[],
  columnMap: ColumnMap,
  pageBounds?: PageBounds,
): boolean {
  if (row.length === 0) {
    return false;
  }

  if (isNewTransactionRow(row, columnMap)) {
    return false;
  }

  const combined = rowText(row);

  if (FOOTER_KEYWORDS.some((keyword) => combined.includes(keyword))) {
    return true;
  }

  if (
    row.some((cell) =>
      FOOTER_PATTERNS.some((pattern) => pattern.test(cell.text.trim())),
    )
  ) {
    return true;
  }

  const hasMappedCell = row.some(
    (cell) => findColumnByRange(cell.x, columnMap) !== undefined,
  );

  if (!hasMappedCell) {
    return true;
  }

  if (pageBounds && isInFooterZone(row, pageBounds) && combined.length > 40) {
    return true;
  }

  return false;
}

export function trimFooterRows(
  rows: Cell[][],
  columnMap: ColumnMap,
  pageBounds?: PageBounds,
): Cell[][] {
  const endIndex = rows.findIndex((row) =>
    isFooterRow(row, columnMap, pageBounds),
  );
  return endIndex === -1 ? rows : rows.slice(0, endIndex);
}

export function chunkPages<T>(pages: T[], size: number): T[][] {
  const chunks: T[][] = [];

  for (let i = 0; i < pages.length; i += size) {
    chunks.push(pages.slice(i, i + size));
  }

  return chunks;
}

export function buildColumnMap(headerRow: Cell[]): ColumnMap {
  const allHeaders = [...headerRow]
    .map((cell) => ({
      cell,
      normalized: normalize(cell.text),
      x: cell.x,
    }))
    .sort((a, b) => a.x - b.x);

  const mappedHeaders = allHeaders
    .map(({ cell, normalized, x }) => {
      const key = resolveColumnKey(normalized);
      if (!key) return undefined;

      return {
        key,
        header: cell.text,
        x,
      };
    })
    .filter(Boolean) as {
    key: string;
    header: string;
    x: number;
  }[];

  const map: ColumnMap = {};

  for (const current of mappedHeaders) {
    const currentIndex = allHeaders.findIndex(
      (header) => header.x === current.x,
    );
    const previous = allHeaders[currentIndex - 1];
    const next = allHeaders[currentIndex + 1];

    const left = previous ? (previous.x + current.x) / 2 : -Infinity;
    const right = next ? (current.x + next.x) / 2 : Infinity;

    map[current.key] = {
      key: current.key,
      header: current.header,
      left,
      right,
      centerX: current.x,
    };
  }

  return map;
}

const TRANSACTION_DATE_PATTERN =
  /^(?:\d{6}|\d{8}|\d{2,4}[./-]\d{1,2}[./-]\d{1,2})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/;

const TRANSACTION_DATE_PREFIX =
  /^(?:\d{6}|\d{8}|\d{2,4}[./-]\d{1,2}[./-]\d{1,2})/;

export function isTransactionDate(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || HEADER_KEYWORDS.includes(normalize(trimmed))) {
    return false;
  }
  return (
    TRANSACTION_DATE_PATTERN.test(trimmed) ||
    TRANSACTION_DATE_PREFIX.test(trimmed)
  );
}

export function isNewTransactionRow(
  row: Cell[],
  columnMap: ColumnMap,
): boolean {
  return row.some(
    (cell) =>
      findColumnByRange(cell.x, columnMap) === "transactionDate" &&
      isTransactionDate(cell.text),
  );
}

export function groupTransactionRows(
  rows: Cell[][],
  columnMap: ColumnMap,
  pageBounds?: PageBounds,
): Cell[][] {
  if (!columnMap.transactionDate) {
    return rows;
  }

  const transactions: Cell[][] = [];
  let current: Cell[] = [];

  for (const row of rows) {
    if (isFooterRow(row, columnMap, pageBounds)) {
      break;
    }

    if (isNewTransactionRow(row, columnMap)) {
      if (current.length > 0) {
        transactions.push(current);
      }
      current = [...row];
      continue;
    }

    if (current.length > 0) {
      current.push(...row);
    }
  }

  if (current.length > 0) {
    transactions.push(current);
  }

  return transactions;
}

function joinColumnCells(cells: Cell[]): string {
  return [...cells]
    .sort((a, b) => b.y - a.y)
    .map((cell) => cell.text)
    .join(" ")
    .trim();
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function parseDateParts(
  text: string,
): { year: number; month: number; day: number } | null {
  const trimmed = text.trim();

  if (/^\d{8}$/.test(trimmed)) {
    return {
      year: Number.parseInt(trimmed.slice(0, 4), 10),
      month: Number.parseInt(trimmed.slice(4, 6), 10),
      day: Number.parseInt(trimmed.slice(6, 8), 10),
    };
  }

  if (/^\d{6}$/.test(trimmed)) {
    const year = 2000 + Number.parseInt(trimmed.slice(0, 2), 10);
    return {
      year,
      month: Number.parseInt(trimmed.slice(2, 4), 10),
      day: Number.parseInt(trimmed.slice(4, 6), 10),
    };
  }

  const separated = trimmed.match(/^(\d{2,4})[./-](\d{1,2})[./-](\d{1,2})/);
  if (!separated) {
    return null;
  }

  let year = Number.parseInt(separated[1], 10);
  if (year < 100) {
    year += 2000;
  }

  return {
    year,
    month: Number.parseInt(separated[2], 10),
    day: Number.parseInt(separated[3], 10),
  };
}

function formatDatePart(text: string): string {
  const dateOnly = text.trim().split(/\s+/)[0];
  const parts = parseDateParts(dateOnly);

  if (!parts) {
    return text.trim();
  }

  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

function formatTimePart(text: string): string | undefined {
  const trimmed = text.trim();
  if (!trimmed) {
    return undefined;
  }

  const timeMatch = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!timeMatch) {
    return undefined;
  }

  return `${pad2(Number.parseInt(timeMatch[1], 10))}:${timeMatch[2]}:${timeMatch[3] ?? "00"}`;
}

function extractEmbeddedTime(dateText: string): string | undefined {
  const parts = dateText.trim().split(/\s+/);
  if (parts.length < 2) {
    return undefined;
  }

  return formatTimePart(parts.slice(1).join(" "));
}

function combineTransactionDateTime(
  dateText?: string,
  timeText?: string,
): Pick<Transaction, "transactionDate" | "transactionTime"> {
  if (!dateText?.trim()) {
    return {};
  }

  const formattedDate = formatDatePart(dateText);
  const formattedTime =
    formatTimePart(timeText ?? "") ?? extractEmbeddedTime(dateText);

  if (formattedTime) {
    return {
      transactionDate: `${formattedDate} ${formattedTime}`,
      transactionTime: formattedTime,
    };
  }

  return {
    transactionDate: formattedDate,
  };
}

export function findColumnByRange(
  x: number,
  columnMap: ColumnMap,
): string | undefined {
  return Object.values(columnMap).find(
    (column) => x >= column.left && x < column.right,
  )?.key;
}

export function parseTransactionRow(
  row: Cell[],
  columnMap: ColumnMap,
): Transaction {
  const transaction: Transaction = {};
  const byColumn: Record<string, Cell[]> = {};

  for (const cell of row) {
    const column = findColumnByRange(cell.x, columnMap);
    if (!column) continue;

    (byColumn[column] ??= []).push(cell);
  }

  for (const [column, cells] of Object.entries(byColumn)) {
    const text = joinColumnCells(cells);

    switch (column) {
      case "transactionDate":
        transaction.transactionDate = text;
        break;

      case "transactionTime":
        transaction.transactionTime = text;
        break;

      case "description":
        transaction.description = text;
        break;

      case "note":
        transaction.note = text;
        break;

      case "transactionType":
        transaction.transactionType = text;
        break;

      case "amount":
        transaction.amount = text;
        break;

      case "withdraw":
        transaction.amount = text;
        transaction.transactionType = "출금";
        break;

      case "deposit":
        transaction.amount = text;
        transaction.transactionType = "입금";
        break;
    }
  }

  const { transactionDate, transactionTime } = combineTransactionDateTime(
    transaction.transactionDate,
    transaction.transactionTime,
  );
  transaction.transactionDate = transactionDate;
  transaction.transactionTime = transactionTime;

  return transaction;
}
