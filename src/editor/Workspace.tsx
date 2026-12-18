import { codePreview } from '../lib/code-preview'
import { PublishingPanel } from './PublishingPanel'
import { ReleaseHistory } from './ReleaseHistory'
import { BuildGuide } from './BuildGuide'
import { SiteHealth } from './SiteHealth'
import { Measurements } from './Measurements'
import { ServerErrors } from './ServerErrors'
import { SearchPerformance } from './SearchPerformance'
import { Optimise } from './Optimise'
import { Dashboard } from './Dashboard'
import { AIEditing } from './AIEditing'

export function WorkspaceIcon() {
  return (
    <svg className="dos-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="28" height="28" rx="9" fill="currentColor" />
      <path
        d="M10 10h5a6 6 0 0 1 0 12h-5V10Z"
        stroke="var(--dos-on-accent, white)"
        strokeWidth="2.5"
      />
      <path d="M10 16h9" stroke="var(--dos-on-accent, white)" strokeWidth="2.5" />
    </svg>
  )
}

export function WorkspaceLogo() {
  return (
    <div className="dos-brand">
      <WorkspaceIcon />
      <div>
        <strong>Design OS</strong>
        <span>Your website workspace</span>
      </div>
    </div>
  )
}

function environment() {
  if (codePreview()) return 'Code preview'
  return process.env.SITE_ENV === 'production'
    ? 'Production'
    : process.env.SITE_ENV === 'preview'
      ? 'Preview'
      : 'Local'
}

export function EnvironmentBadge() {
  const label = environment()
  return (
    <span
      className={`dos-environment dos-environment--${label.toLowerCase().replace(' ', '-')}`}
      title={
        label === 'Production'
          ? 'Live website. Publishing content makes it public.'
          : label === 'Code preview'
            ? 'Test copy for checking code changes. Read-only: nothing can be saved here.'
            : 'Test workspace. Content here is separate from the live website.'
      }
    >
      <span aria-hidden="true" />
      <span className="dos-environment__label">
        {label === 'Code preview'
          ? 'Code preview · read-only'
          : label === 'Production'
            ? 'Live site'
            : `${label} workspace`}
      </span>
    </span>
  )
}

export function WorkspaceNav() {
  return (
    <div className="dos-nav-home">
      <a href="/admin">
        Overview <span aria-hidden="true">↗</span>
      </a>
      <p>Manage your website</p>
    </div>
  )
}

export function WorkspaceHome() {
  return (
    <div className="dos-home">
      <Dashboard />
      {!codePreview() && (
        <div className="dos-reveal" style={{ ['--i' as string]: 4 }}>
          <AIEditing />
        </div>
      )}
      {!codePreview() && (
        <div id="publishing" className="dos-reveal" style={{ ['--i' as string]: 4 }}>
          <PublishingPanel />
          <ReleaseHistory />
        </div>
      )}
      <div className="dos-reveal" style={{ ['--i' as string]: 5 }}>
        <SiteHealth />
        <Optimise />
        <SearchPerformance />
        <Measurements />
        <ServerErrors />
      </div>
      <div className="dos-reveal" style={{ ['--i' as string]: 6 }}>
        <BuildGuide />
      </div>
    </div>
  )
}
