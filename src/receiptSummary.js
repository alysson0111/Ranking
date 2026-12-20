const months = "janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro".split(" ");

export function receiptDate(text = "") {
  const match = text.match(/\b(\d{1,2})(?:\s+de\s+(\p{L}+)\s+de\s+|\/(\d{1,2})\/)(\d{4})\s*(?:[aà]s|[-–,])?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\b/iu);
  if (!match) return null;
  const [, day, name, numericMonth, year, hour, minute, second = "00"] = match;
  const month = name ? months.indexOf(name.toLowerCase().replace("marco", "março")) + 1 : Number(numericMonth);
  if (!month || month > 12 || +day < 1 || +day > new Date(Date.UTC(+year, month, 0)).getUTCDate()
      || +hour > 23 || +minute > 59 || +second > 59) return null;
  // Os comprovantes em BRL usam o horário de Brasília.
  return new Date(Date.UTC(+year, month - 1, +day, +hour + 3, +minute, +second)).toISOString();
}

export function withReceiptDate(tip) {
  const placedAt = receiptDate(tip.receiptSummary?.date || "") || receiptDate(tip.receiptText || "");
  return placedAt ? { ...tip, placedAt } : tip;
}

export function parseSummary(text) {
  const count = Number(text.match(/\b(\d+)\s*event[o0]s?\b/i)?.[1]);
  if (!count || !/BRL/i.test(text)) return null;
  const amounts = Array.from(text.matchAll(/\bBRL\s*([\d.]+[,.]\d{2})\b/gi),
    ([, amount]) => Number(amount.replace(/\D/g, "")) / 100);
  if (amounts.length < 2 && !/m[uú]ltipla|aposta\s*[/|]\s*ganhos/i.test(text)) return null;
  const odd = text.match(/(?:m[uú]ltipla[^\d\n]*|^\s*(?:odd\s*)?)(\d+[.,]\d{2,3})\s*$/im)?.[1];
  return {
    count,
    odd: Number(odd?.replace(",", ".")) || null,
    stake: amounts.length >= 2 ? amounts[0] : null,
    winnings: amounts[1] ?? null,
    status: text.match(/\b(perdid[oa]|ganh[oa]|pendente|vencid[oa])\b/i)?.[1] || "",
    id: text.match(/\bID\s*:?\s*(\d+)/i)?.[1] || "",
    date: text.match(/\d{1,2} de \p{L}+ de \d{4} [aà]s \d{1,2}:\d{2}/iu)?.[0] || "",
  };
}

export async function readSummaryOdd(worker, file, text) {
  let summary = parseSummary(text);
  if (summary?.odd || (!summary && !/BRL.*BRL/i.test(text))) return text;
  // The small odds badge is often omitted by full-page recognition.
  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;
  try {
    if (width / height < 4 || width / height > 6) return text;
    if (!summary || !summary.stake) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.min(width * 3, 2400);
      canvas.height = Math.round(height * canvas.width / width);
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const retry = (await worker.recognize(canvas)).data.text.trim();
      const recovered = parseSummary(retry);
      if (recovered?.stake) {
        text = retry;
        summary = recovered;
      }
    }
  } finally {
    bitmap.close?.();
  }
  if (!summary || summary.odd) return text;
  const result = await worker.recognize(file, {
    rectangle: {
      left: Math.round(width * 0.9323), top: Math.round(height * 0.274),
      width: Math.round(width * 0.055), height: Math.round(height * 0.116),
    },
    tessedit_pageseg_mode: "7",
    tessedit_char_whitelist: "0123456789.,",
  }).catch(() => null);
  const odd = result?.data.text.trim() || "";
  return /^\d+[.,]\d{2,3}$/.test(odd) ? text + "\nOdd " + odd : text;
}
