// DataTable.jsx
// Simple table matching the card style — pink header row, white body.
//
// Usage:
//   <DataTable
//     columns={['Model', 'Calls', 'Latency']}
//     rows={[
//       ['gemini-3.6-flash', 84, '710ms'],
//       ['openai/gpt-oss-120b', 77, '640ms'],
//     ]}
//   />

export default function DataTable({ columns, rows }) {
  return (
    <div className="bg-white rounded-2xl overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-[#FBE4E6]">
            {columns.map((col) => (
              <th key={col} className="text-left px-5 py-3 text-xs font-semibold text-[#8B2A3D] uppercase tracking-wide">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t border-[#FBE4E6]">
              {row.map((cell, j) => (
                <td key={j} className="px-5 py-3 text-[#2B1316]">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}