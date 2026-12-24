import { moduleConfig } from '@fsdev/pluginapi';
import cz from '@/assets/user-guide/EMT-User-Guide.cz.pdf?url';
import de from '@/assets/user-guide/EMT-User-Guide.de.pdf?url';
import en from '@/assets/user-guide/EMT-User-Guide.en.pdf?url';
import fr from '@/assets/user-guide/EMT-User-Guide.fr.pdf?url';
import it from '@/assets/user-guide/EMT-User-Guide.it.pdf?url';
import pl from '@/assets/user-guide/EMT-User-Guide.pl.pdf?url';
import ru from '@/assets/user-guide/EMT-User-Guide.ru.pdf?url';

/** The guides that come with the module (folder assets next to index.js). Russian has a guide although EMT has no Russian texts: the shell offers the language. */
const BUILT_IN: Record<string, string> = { cz, de, en, fr, it, pl, ru };
/** The language of a guide when there is none in the language of the user (the fallback language of the shell). */
const FALLBACK_LANGUAGE = 'de';

/** The key of the file for the languages without an own one. */
const DEFAULT_KEY = 'default';

/** The absolute address of a configured path; null for anything that is not a file of this server (the check below could not read another one). */
function toUrl(entry: unknown): string | null {
  if (typeof entry !== 'string' || entry.trim() === '') {
    return null;
  }
  try {
    const url = new URL(entry.trim(), window.location.origin);
    return url.origin === window.location.origin ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * The files to try for a language, in this order: the ones of the site (config ReportPage.UserGuide: the language, then the default), then the guide of the
 * module in the language, then the German one.
 */
export function userGuideCandidates(language: string): string[] {
  const config = (Object.values(moduleConfig)[0] as { ReportPage?: { UserGuide?: unknown } } | undefined)?.ReportPage?.UserGuide;
  const files = config !== null && typeof config === 'object' ? (config as Record<string, unknown>) : {};
  const urls = [files[language], files[DEFAULT_KEY], BUILT_IN[language], BUILT_IN[FALLBACK_LANGUAGE]].map(toUrl).filter((url): url is string => url !== null);
  return [...new Set(urls)];
}

/**
 * True when the server has the file. FES answers a missing file with the start page of Horizon and 200, only with this header it answers 404; the content
 * type is checked as well for a server that does not know the header.
 */
async function fileExists(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { method: 'HEAD', headers: { 'Is-File-Download': 'true' } });
    return response.ok && !(response.headers.get('Content-Type') ?? '').startsWith('text/html');
  } catch {
    return false;
  }
}

/** The address of the user guide in a language; null when no file is there. */
export async function findUserGuide(language: string): Promise<string | null> {
  for (const url of userGuideCandidates(language)) {
    if (await fileExists(url)) {
      return url;
    }
  }
  return null;
}
