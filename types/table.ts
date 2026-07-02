export interface Cell {
  text: string;
  x: number;
  y: number;
}

export interface Row {
  y: number;
  cells: Cell[];
}

export interface Transaction {
  transactionDate?: string;
  transactionTime?: string;
  amount?: string;
  transactionType?: string;
  description?: string;
  note?: string;
}

interface ColumnPosition {
  x: number;
  header: string;
}

export interface ColumnRange {
  key: string;
  header: string;
  left: number;
  right: number;
  centerX: number;
}

export type ColumnMap = Record<string, ColumnRange>;
