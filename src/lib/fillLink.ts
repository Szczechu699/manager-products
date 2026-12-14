import { getSettings } from "@/lib/api";

/** Link do formularza „uzupełnij dane” – z adresem API, żeby działał bez ustawień na cudzym telefonie. */
export const fillLink = (code: string) =>
  `${location.origin}${location.pathname}#/uzupelnij/${code}?api=${encodeURIComponent(getSettings().url)}`;
