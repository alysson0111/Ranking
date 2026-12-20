export function parseSummary(text) {
  const count = Number(text.match(/\b(\d+)\s+eventos?\b/i)?.[1]);
  if (!count || !/m[uú]ltipla/i.test(text) || !/BRL/i.test(text)) return null;
  const amounts = Array.from(text.matchAll(/\bBRL\s*([\d.]+,\d{2})/gi),
    ([, amount]) => Number(amount.replaceAll(".", "").replace(",", ".")));
  const odd = text.match(/(?:m[uú]ltipla[^\d\n]*|^\s*(?:odd\s*)?)(\d+[.,]\d{2,3})\s*$/im)?.[1];
  return {
    count,
    odd: Number(odd?.replace(",", ".")) || null,
    stake: amounts[0] || null,
    winnings: amounts[1] ?? null,
    status: text.match(/\b(perdid[oa]|ganh[oa]|pendente|vencid[oa])\b/i)?.[1] || "",
    id: text.match(/\bID\s*:?\s*(\d+)/i)?.[1] || "",
    date: text.match(/\d{1,2} de \p{L}+ de \d{4} [aà]s \d{1,2}:\d{2}/iu)?.[0] || "",
  };
}

export async function readSummaryOdd(worker, file, text) {
  const summary = parseSummary(text);
  if (!summary || summary.odd) return text;
  // The small odds badge is often omitted by full-page recognition.
  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;
  bitmap.close();
  if (width / height < 4 || width / height > 6) return text;
  const result = await worker.recognize(file, {
    rectangle: {
      left: Math.round(width * 0.9323), top: Math.round(height * 0.274),
      width: Math.round(width * 0.055), height: Math.round(height * 0.116),
    },
    tessedit_pageseg_mode: "7",
    tessedit_char_whitelist: "0123456789.,",
  });
  const odd = result.data.text.trim();
  return /^\d+[.,]\d{2,3}$/.test(odd) ? text + "\nOdd " + odd : text;
}
