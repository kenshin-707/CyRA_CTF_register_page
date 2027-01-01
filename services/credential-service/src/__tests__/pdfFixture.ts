export function pdf(n: number, extra = '', padding = 0) {
  let data = '%PDF-1.4\n%' + '.'.repeat(padding) + '\n';
  const offsets: number[] = [];
  function object(body: string) {
    offsets.push(data.length);
    data += offsets.length + ' 0 obj\n' + body + '\nendobj\n';
  }
  object('<< /Type /Catalog /Pages 2 0 R ' + extra + ' >>');
  object(
    '<< /Type /Pages /Count ' +
      n +
      ' /Kids [' +
      Array.from({ length: n }, (_, i) => i + 3 + ' 0 R').join(' ') +
      '] >>',
  );
  for (let i = 0; i < n; i++)
    object(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Resources << >> /Contents ' +
        (n + 3) +
        ' 0 R >>',
    );
  object('<< /Length 4 >>\nstream\nq Q\nendstream');
  const start = data.length;
  data +=
    'xref\n0 ' +
    (offsets.length + 1) +
    '\n0000000000 65535 f \n' +
    offsets.map((v) => String(v).padStart(10, '0') + ' 00000 n \n').join('');
  return Buffer.from(
    data +
      'trailer\n<< /Root 1 0 R /Size ' +
      (offsets.length + 1) +
      ' >>\nstartxref\n' +
      start +
      '\n%%EOF\n',
  );
}
