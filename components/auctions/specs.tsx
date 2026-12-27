// Lines written as "Label: value" become a table; other lines stay as text.
export function Specs({ text, title }: { text: string; title: string }) {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return null;
  const rows: [string, string][] = [];
  const notes: string[] = [];
  for (const line of lines) {
    const match = /^([^:：]{1,60})[:：]\s*(.+)$/.exec(line);
    if (match) rows.push([match[1], match[2]]);
    else notes.push(line);
  }

  return (
    <section className="mt-8">
      <h2 className="font-display text-2xl">{title}</h2>
      {rows.length > 0 && (
        <table className="mt-3 w-full overflow-hidden rounded-xl border border-border text-left text-sm">
          <tbody className="divide-y divide-border">
            {rows.map(([label, value], index) => (
              <tr key={index}>
                <th scope="row" className="w-2/5 break-words bg-surface px-4 py-3 align-top font-semibold">{label}</th>
                <td className="break-words px-4 py-3">{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {notes.length > 0 && (
        <ul className="mt-3 space-y-1">
          {notes.map((note, index) => <li key={index} className="break-words">{note}</li>)}
        </ul>
      )}
    </section>
  );
}
