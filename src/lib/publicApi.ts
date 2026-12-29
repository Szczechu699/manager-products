/** Wywołanie API bez tokenu – dla osób z linkiem (formularze publiczne); adres API jest w linku. */
export async function publicApi(url: string, akcja: string, dane: unknown) {
  const res = await fetch(url, {
    method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ akcja, dane }), redirect: "follow",
  });
  if (!res.ok) throw new Error(`Błąd sieci ${res.status}`);
  const out = await res.json();
  if (!out.ok) throw new Error(out.blad || "Błąd");
  return out.dane;
}
