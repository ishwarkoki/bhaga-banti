import { desc, eq, sql } from 'drizzle-orm';
import { expenses } from '@bhaga/db';
import { basisPointsToPercent, fromPaise, hundredthsToShares } from '@bhaga/shared/money';
import { db } from '../db.js';
import { GroupService } from './group.service.js';

const CSV_HEADERS = [
  'Date',
  'Description',
  'Category',
  'Amount (INR)',
  'Paid by',
  'Split type',
  'Splits',
  'Notes',
] as const;

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/** RFC 4180 cell with a CSV-injection guard: text starting like a formula gets a leading '. */
function csvCell(value: string | null | undefined): string {
  const text = value ?? '';
  const safe = FORMULA_PREFIX.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

function csvRow(values: readonly (string | null | undefined)[]): string {
  return values.map(csvCell).join(',');
}

function decimalPaise(paise: number): string {
  return fromPaise(paise).toFixed(2);
}

function splitSummary(split: {
  amountPaise: number;
  percentageBp: number | null;
  sharesHundredths: number | null;
  user: { name: string };
}): string {
  let summary = `${split.user.name}: ${decimalPaise(split.amountPaise)}`;
  if (split.percentageBp !== null) summary += ` (${basisPointsToPercent(split.percentageBp)}%)`;
  if (split.sharesHundredths !== null) {
    const shares = hundredthsToShares(split.sharesHundredths);
    summary += ` (${shares} ${shares === 1 ? 'share' : 'shares'})`;
  }
  return summary;
}

/** ASCII-safe download filename, e.g. "Puri Trip" -> "puri-trip-expenses.csv". */
function exportFilename(groupName: string): string {
  const slug = groupName
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '');
  return `${slug || 'group'}-expenses.csv`;
}

const userColumns = { id: true, name: true, email: true, image: true } as const;
const byInsertion = { orderBy: sql`rowid` };

/**
 * Group expense export. A member (admin or not) can download every expense as a CSV
 * spreadsheet; unknown groups are 404 and non-members 403 through `GroupService.assertAccess`.
 * Amounts are formatted from integer paise as plain rupee numbers with 2 decimals.
 */
export class ExportService {
  static async exportGroupExpenses(groupId: string, userId: string) {
    const { group } = await GroupService.assertAccess(groupId, userId);

    const groupExpenses = await db.query.expenses.findMany({
      where: eq(expenses.groupId, groupId),
      with: {
        payer: { columns: userColumns },
        splits: { ...byInsertion, with: { user: { columns: userColumns } } },
      },
      orderBy: [desc(expenses.expenseDate), sql`rowid desc`],
    });

    const lines = [
      csvRow(CSV_HEADERS),
      ...groupExpenses.map((expense) =>
        csvRow([
          expense.expenseDate.toISOString().slice(0, 10),
          expense.description,
          expense.category ?? 'other',
          decimalPaise(expense.amountPaise),
          expense.payer?.name,
          expense.splitType,
          expense.splits.map(splitSummary).join('; '),
          expense.notes,
        ]),
      ),
    ];

    // UTF-8 BOM so Excel opens Odia names and descriptions correctly; CRLF per RFC 4180.
    return {
      filename: exportFilename(group.name),
      csv: `\uFEFF${lines.join('\r\n')}\r\n`,
    };
  }
}
