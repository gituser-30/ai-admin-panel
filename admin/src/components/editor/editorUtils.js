import { getErrorMessage } from '@/api/client';

/** Plain-language message for a failed request. Covers permission, conflict and network problems. */
export function describeError(err, fallback = 'Something went wrong. Please try again.') {
  const status = err?.response?.status;
  if (!err?.response) {
    return 'We could not reach the website server. Check your internet connection and try again.';
  }
  if (status === 401) return 'Your sign-in has expired. Please sign in again; your unsaved changes are still on this screen.';
  if (status === 403) return 'You do not have permission to do this. Ask an administrator if you need access.';
  if (status === 404) return 'This page or section no longer exists. It may have been deleted by someone else.';
  if (status === 409) return 'Someone else changed this at the same time. Reload the editor to see their changes, then make your change again.';
  if (status === 429) return 'Too many requests. Please wait a moment and try again.';
  return getErrorMessage(err, fallback);
}

export function contentJson(block) {
  return JSON.stringify(block?.content ?? {});
}

/** Reads the background colour set on the root element of a section, if any. */
export function sectionBackground(template) {
  if (typeof template !== 'string') return '';
  const tag = template.match(/^\s*<[a-zA-Z][^>]*>/);
  if (!tag) return '';
  const style = tag[0].match(/\sstyle\s*=\s*"([^"]*)"/i) || tag[0].match(/\sstyle\s*=\s*'([^']*)'/i);
  if (!style) return '';
  const bg = style[1].match(/(?:^|;)\s*background(?:-color)?\s*:\s*(#[0-9a-fA-F]{6})\b/);
  return bg ? bg[1].toLowerCase() : '';
}

export const VIEWPORT_WIDTH = { desktop: 1440, tablet: 768, mobile: 390 };
