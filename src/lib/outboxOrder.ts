/** uid rekordów, których dotyczy wysyłka (zakup, paczka i zakupy w paczce). */
function uids(dane: unknown): string[] {
  const d = (dane || {}) as { uid?: string; items?: string[] };
  return [d.uid, ...(d.items || [])].filter((x): x is string => !!x);
}

/**
 * Czy wpis musi poczekać na wcześniejszy, odrzucony wpis o tym samym rekordzie
 * (inaczej późniejsze ponowienie starego wpisu nadpisałoby nowsze dane).
 */
export function mustWait(dane: unknown, held: Set<string>) {
  return uids(dane).some((u) => held.has(u));
}

export function hold(dane: unknown, held: Set<string>) {
  uids(dane).forEach((u) => held.add(u));
}
