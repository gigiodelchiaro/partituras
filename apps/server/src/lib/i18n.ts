/**
 * Backend message localisation. API errors/messages are returned as stable
 * *codes* (e.g. "errors.unauthorized") plus a message localised from the
 * request's `Accept-Language`. pt-BR is the default and fallback.
 */
export const SUPPORTED_LOCALES = ["pt-BR", "en"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "pt-BR";

type Catalog = Record<string, string>;

const messages: Record<Locale, Catalog> = {
  "pt-BR": {
    "errors.generic": "Algo deu errado. Tente novamente.",
    "errors.validation": "Dados inválidos.",
    "errors.notFound": "Não encontrado.",
    "errors.unauthorized": "Você precisa entrar para continuar.",
    "errors.forbidden": "Você não tem permissão para isso.",
    "errors.invalidCredentials": "E-mail ou senha inválidos.",
    "errors.emailTaken": "Este e-mail já está cadastrado.",
    "errors.invalidInvite": "Convite inválido ou expirado.",
    "errors.fileTooLarge": "Arquivo muito grande.",
    "errors.invalidFileType": "Tipo de arquivo não suportado.",
    "errors.invalidBackup": "Arquivo de backup inválido.",
    "errors.notationFailed": "Não foi possível processar a partitura MusicXML.",
    "errors.wrongPassword": "Senha incorreta.",
    "ok.loggedOut": "Você saiu da sua conta.",
  },
  en: {
    "errors.generic": "Something went wrong. Please try again.",
    "errors.validation": "Invalid data.",
    "errors.notFound": "Not found.",
    "errors.unauthorized": "You need to log in to continue.",
    "errors.forbidden": "You don't have permission for this.",
    "errors.invalidCredentials": "Invalid email or password.",
    "errors.emailTaken": "This email is already registered.",
    "errors.invalidInvite": "Invalid or expired invite.",
    "errors.fileTooLarge": "File too large.",
    "errors.invalidFileType": "Unsupported file type.",
    "errors.invalidBackup": "Invalid backup file.",
    "errors.notationFailed": "Couldn't process the MusicXML score.",
    "errors.wrongPassword": "Wrong password.",
    "ok.loggedOut": "You have been logged out.",
  },
};

/** Pick the best supported locale from an `Accept-Language` header value. */
export function pickLocale(header?: string | null): Locale {
  if (!header) return DEFAULT_LOCALE;
  for (const part of header.split(",")) {
    const tag = part.split(";")[0]?.trim().toLowerCase() ?? "";
    if (tag.startsWith("pt")) return "pt-BR";
    if (tag.startsWith("en")) return "en";
  }
  return DEFAULT_LOCALE;
}

export function t(locale: Locale, code: string): string {
  return messages[locale][code] ?? messages[DEFAULT_LOCALE][code] ?? code;
}
