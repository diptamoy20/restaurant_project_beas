export function Table({ columns, data, emptyMessage = 'No records found.', onRowClick }) {
  if (!data.length) {
    return <div className="rounded-2xl bg-slate-50 px-4 py-6 text-sm text-slate-500 dark:bg-slate-900 dark:text-slate-400">{emptyMessage}</div>;
  }

  return (
    <div className="overflow-hidden rounded-[24px] border border-slate-200 dark:border-slate-700">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-700">
          <thead className="bg-slate-50 dark:bg-slate-950">
            <tr>
              {columns.map((column) => (
                <th
                  className="px-4 py-3 text-left font-semibold text-slate-600 dark:text-slate-300"
                  key={column.key}
                  scope="col"
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-700 dark:bg-slate-900/50">
            {data.map((row, rowIndex) => (
              <tr
                className={[
                  'align-top',
                  typeof onRowClick === 'function' ? 'cursor-pointer hover:bg-slate-50/80 dark:hover:bg-slate-800/50' : '',
                ].join(' ')}
                key={row.id ?? rowIndex}
                onClick={() => onRowClick?.(row)}
              >
                {columns.map((column) => (
                  <td className="px-4 py-4 text-slate-700 dark:text-slate-200" key={column.key}>
                    {column.render ? column.render(row) : row[column.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

