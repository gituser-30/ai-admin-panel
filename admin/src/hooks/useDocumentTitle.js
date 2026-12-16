import { useEffect } from 'react';
import { pageTitle } from '@/config/brand';

export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = pageTitle(title);
  }, [title]);
}
