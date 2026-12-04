import { useMemo, useState, type ReactNode } from 'react';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  sortValue?: (row: T) => string | number;
  render: (row: T) => ReactNode;
  numeric?: boolean;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  initialSortKey?: string;
  initialSortDir?: 'asc' | 'desc';
  selectedKey?: string | number | null;
  onRowClick?: (row: T) => void;
  caption: string;
  testId?: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  initialSortKey,
  initialSortDir = 'asc',
  selectedKey = null,
  onRowClick,
  caption,
  testId,
}: DataTableProps<T>) {
  const [sortKey, setSortKey] = useState<string | undefined>(initialSortKey);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(initialSortDir);

  const sortedRows = useMemo(() => {
    if (!sortKey) return rows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return rows;
    const getter = col.sortValue;
    return [...rows].sort((a, b) => {
      const va = getter(a);
      const vb = getter(b);
      let cmp = 0;
      if (typeof va === 'number' && typeof vb === 'number') {
        cmp = va - vb;
      } else {
        cmp = String(va).localeCompare(String(vb));
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [rows, columns, sortKey, sortDir]);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  return (
    <div className="table-scroll" role="region" aria-label={caption} data-testid={testId}>
      <table className="editorial-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            {columns.map((col) => {
              const isSorted = sortKey === col.key;
              const alignClass = col.align ? `align-${col.align}` : '';
              const ariaSort = col.sortValue
                ? isSorted
                  ? sortDir === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : 'none'
                : undefined;

              return (
                <th key={col.key} scope="col" className={alignClass} aria-sort={ariaSort}>
                  {col.sortValue ? (
                    <button
                      type="button"
                      className="table-sort-btn"
                      onClick={() => handleSort(col.key)}
                    >
                      <span>{col.header}</span>
                      <span aria-hidden="true">
                        {isSorted ? (sortDir === 'asc' ? '▲' : '▼') : '↕'}
                      </span>
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sortedRows.map((row) => {
            const key = rowKey(row);
            const isSelected = selectedKey !== null && selectedKey === key;
            return (
              <tr
                key={key}
                className={onRowClick ? 'is-clickable' : undefined}
                aria-selected={onRowClick ? isSelected : undefined}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
              >
                {columns.map((col) => {
                  const alignClass = col.align ? `align-${col.align}` : '';
                  const numClass = col.numeric ? ' tabular-nums' : '';
                  return (
                    <td key={col.key} className={`${alignClass}${numClass}`.trim()}>
                      {col.render(row)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
