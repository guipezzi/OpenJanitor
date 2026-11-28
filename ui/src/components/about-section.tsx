import { ExternalLink, FileText, FlaskConical, Info, Scale, TriangleAlert } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { aboutInfo, openAbout, type AboutInfo, type AboutLink } from '@/lib/about'

/** Settings > About (D36): version, license, and where to read more. */
export function AboutSection({ active }: { active: boolean }) {
  const { t } = useTranslation()
  const titleId = useId()
  const [about, setAbout] = useState<AboutInfo | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!active) return
    let current = true
    aboutInfo().then(
      (info) => current && setAbout(info),
      () => {},
    )
    return () => {
      current = false
    }
  }, [active])

  if (!about) return null

  const open = (link: AboutLink) => {
    setError(null)
    openAbout(link).catch((cause) => setError(String(cause)))
  }

  return (
    <section aria-labelledby={titleId} className="space-y-4 rounded-xl border bg-card p-5">
      <h3 id={titleId} className="flex items-center gap-2 font-medium">
        <Info className="size-4 text-primary" />
        {t('settings.about.title')}
      </h3>
      <div className="space-y-1 text-sm">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          {t('settings.about.version', { version: about.version })}
          {about.mode === 'dry_run' && (
            <span className="flex items-center gap-1 rounded-sm bg-muted px-1.5 text-xs font-normal text-muted-foreground">
              <FlaskConical className="size-3" />
              {t('settings.about.testMode')}
            </span>
          )}
        </p>
        <p className="text-muted-foreground">{t('settings.about.license')}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => open('repository')}>
          <ExternalLink />
          {t('settings.about.source')}
        </Button>
        <Button variant="outline" size="sm" onClick={() => open('license')}>
          <Scale />
          {t('settings.about.readLicense')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => open('notices')}
          disabled={!about.notices}
          title={about.notices ? undefined : t('settings.about.noticesInstalled')}
        >
          <FileText />
          {t('settings.about.notices')}
        </Button>
      </div>
      {!about.notices && (
        <p className="text-xs text-muted-foreground">{t('settings.about.noticesInstalled')}</p>
      )}
      {error && (
        <p className="flex gap-2 text-sm text-destructive" role="alert">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
    </section>
  )
}
