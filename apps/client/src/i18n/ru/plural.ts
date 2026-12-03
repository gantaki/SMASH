/** Which of three forms a Russian noun takes after the number n: 1 убийство, 2 убийства, 5 убийств. */
export function ruPlural(n: number, forms: readonly string[]): string {
  const abs = Math.abs(n);
  if (forms.length !== 3) return forms[0] ?? "";
  if (!Number.isInteger(abs)) return forms[1]!;
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0]!;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1]!;
  return forms[2]!;
}
