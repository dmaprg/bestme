import type { BrowseMode, BrowserLabels } from '../../../../shared/api'

export function browserLabels(t: (english: string) => string, mode: BrowseMode): BrowserLabels {
  return {
    hint: t(mode === 'signin' ? 'Sign in here once, then click Done. BestMe keeps the sign-in on this device.'
      : mode === 'choose' ? 'Open the job you want, then click Import this page.'
      : 'Sign in or complete checks yourself if asked. The job is imported when it is readable.'),
    import: t(mode === 'signin' ? 'Done' : 'Import this page'), back: t('Back'), clear: t('Clear sign-in data'),
    failed: t('This page could not be loaded.')
  }
}
