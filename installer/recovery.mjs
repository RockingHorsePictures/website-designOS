export function setupFailure(step, error, data) {
  const output = `${error.providerOutput || ''}\n${error.message || ''}`
  const terms = output.match(/https:\/\/vercel\.com\/[^\s\u001b"<>]*accept-terms[^\s\u001b"<>]*/)
  let reason = 'The service did not complete this step.'
  let recovery =
    'Check the selected account and its service dashboard, correct the issue, then choose Resume setup. Completed steps are saved.'
  let actionURL = null
  if (terms) {
    reason = 'The database provider needs you to accept its terms.'
    recovery =
      'Open the account-step link, accept the terms in Vercel, return here and choose Resume setup.'
    actionURL = terms[0]
  } else if (
    ['Connect automatic branch previews', 'Verify automatic branch previews'].includes(step)
  ) {
    reason = 'Vercel could not connect to your GitHub repository.'
    recovery = `Allow the Vercel GitHub app to access ${data.owner}/${data.name}: open the account-step link, choose Configure for Vercel, and add this repository under Only select repositories. Save, return here and choose Resume setup. You do not need to allow all repositories. Also check that your GitHub account can deploy to the selected Vercel team.`
    actionURL = 'https://github.com/settings/installations'
  } else if (step === 'Build a code preview for every GitHub branch') {
    reason = 'Vercel did not let setup switch on deployments from GitHub.'
    recovery =
      'Open the account-step link (your project’s Git settings in Vercel) and make sure deployments from your connected GitHub repository are switched on, then choose Resume setup: setup checks the setting before going on.'
    actionURL = `https://vercel.com/${data.team}/${data.name}/settings/git`
  } else if (step === 'Turn on a database copy for each code preview') {
    reason = 'Vercel did not let setup switch on a database copy for each code preview.'
    recovery =
      'Switch it on by hand: open the account-step link (your project’s Storage page in Vercel) and click your Neon database. In its left sidebar click Projects, then on your project’s row open the ⋮ menu and choose Update Project Connection. Switch on Require Active Resource Before Deploy (the options below it stay greyed out until it is on), then under Create Database Branch For Deployment, tick Preview only (leave Production and Development unticked) and click Save Changes. Return here and choose Resume setup: setup checks the setting before going on.'
    actionURL = `https://vercel.com/${data.team}/${data.name}/stores`
  } else if (
    step === 'Deploy the code testing environment' &&
    /did not start a code preview/.test(output)
  ) {
    reason = 'Vercel did not build a code preview from GitHub.'
    recovery = `Allow the Vercel GitHub app to access ${data.owner}/${data.name}: open the account-step link, choose Configure for Vercel, and add this repository under Only select repositories. Save, return here and choose Resume setup.`
    actionURL = 'https://github.com/settings/installations'
  } else if (step === 'Deploy the code testing environment' && /failed to deploy/.test(output)) {
    reason = 'The test code preview did not deploy.'
    recovery =
      'Open the account-step link (your project’s deployments in Vercel) and click the failed preview: its branch starts designos-setup-check. Its build log says why. Your live site is not affected. Correct the issue, or ask your coding workspace to read the log, then choose Resume setup.'
    actionURL = `https://vercel.com/${data.team}/${data.name}/deployments`
  } else if (
    /Push your website foundation|Record your completed setup/.test(step) &&
    // A bounded gap keeps the search linear in long output.
    /workflow` scope|refusing to allow [^\n]{0,120}workflow/i.test(output)
  ) {
    reason =
      'Your GitHub sign-in can create the repository but not add its update workflow, which needs the workflow permission.'
    recovery =
      'Open the account-step link to create a temporary GitHub token with repo and workflow ticked. Paste it under GitHub token, choose Refresh accounts, then Resume setup. Delete the token once setup has finished.'
    actionURL =
      'https://github.com/settings/tokens/new?description=Design%20OS%20setup&scopes=repo,workflow'
  } else if (
    /Push your website foundation|Record your completed setup/.test(step) &&
    /GH013|push protection|secret scanning/i.test(output)
  ) {
    reason =
      "GitHub's push protection blocked the upload because a file looks like it contains a secret."
    recovery =
      'The terminal running the installer shows which file and the link GitHub gives to review it. Review it in GitHub, then Resume setup.'
  } else if (
    /Push your website foundation|Record your completed setup/.test(step) &&
    /HTTP 400|unexpected disconnect|RPC failed/i.test(output)
  ) {
    reason = 'GitHub refused the upload part-way through.'
    recovery =
      'In a terminal, open your website folder and run git config http.postBuffer 157286400 and then git push -u origin main. When that finishes, choose Resume setup.'
  } else if (
    /Push your website foundation|Record your completed setup/.test(step) &&
    /\b403\b|denied|not granted|SAML|SSO/i.test(output)
  ) {
    reason = 'GitHub did not let this sign-in write to the new repository.'
    recovery = `Check the connected GitHub account can write to ${data.owner}/${data.name}. If the owner is an organisation that uses single sign-on, authorise your token for it. Or create a temporary token with repo and workflow ticked, paste it under GitHub token and choose Refresh accounts. Then Resume setup.`
  } else if (/blocked deployment/i.test(output)) {
    reason = 'Vercel blocked deployment for the connected GitHub account.'
    recovery =
      'Make sure the connected GitHub account can deploy to the selected Vercel team, then choose Resume setup.'
    actionURL = `https://vercel.com/${data.team}/${data.name}`
  } else if (/Deployment failed|still pending/.test(output)) {
    reason = 'The website deployment has not completed successfully.'
    recovery =
      'Open the Vercel project and review the deployment build log. Correct the reported issue before choosing Resume setup.'
    actionURL = `https://vercel.com/${data.team}/${data.name}`
  } else if (/quota|limit exceeded|maximum|plan limit/i.test(output)) {
    reason = 'The account has reached a service or plan limit.'
    recovery =
      'Review resource limits in the provider dashboard. Free capacity or choose an appropriate plan yourself, then resume. The installer will not upgrade your plan.'
  } else if (/ENOTFOUND|ECONNRESET|ETIMEDOUT|fetch failed|network/i.test(output)) {
    reason = 'The connection to the service was interrupted.'
    recovery = 'Check your internet connection and the provider status, then choose Resume setup.'
  } else if (
    /different resources|credentials are missing|another setup|Existing file differs|already exists/.test(
      output,
    )
  ) {
    reason = error.message
    recovery =
      'Correct the indicated configuration or choose the original setup folder and details, then resume. Existing content is not replaced.'
  } else if (/Prepare .* database|Connect .* AI/.test(step)) {
    reason = 'The database or AI connection could not be prepared.'
    recovery =
      'Check database availability and environment configuration. If this is a code or migration problem, keep this folder and ask your coding workspace to review the failed step before resuming. Do not reset the database.'
  } else if (/Install application dependencies/.test(step)) {
    reason = 'Application dependencies could not be installed.'
    recovery =
      'Check Node.js is 22.23.5 or later in 22, 24.22.3 or later in 24, or 26.13.1 or later, and that npm can reach its registry. Resolve the dependency error in your coding workspace, then resume.'
  }
  return { step, reason, recovery, actionURL }
}

// The provider's own message, for the terminal running the installer (never the wizard page):
// its last lines, with anything that looks like a credential removed. Stack-trace lines are left
// out and long lines (such as a failed query's SQL) shortened, so the error itself is shown.
export function providerDetail(error, lines = 12) {
  return `${error?.providerOutput || ''}`
    .replace(/\u001b\[[0-9;]*m/g, '')
    .replace(/\b(gh[pousr]_|github_pat_)[A-Za-z0-9_]+/g, '[token]')
    .replace(/(authorization:\s*(?:basic|bearer)\s+)\S+/gi, '$1[hidden]')
    .replace(/(https?:\/\/)[^/\s:@]+:[^/\s@]+@/g, '$1[hidden]@')
    .replace(/\b([A-Z][A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|KEY)[A-Z0-9_]*)=\S+/g, '$1=[hidden]')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line && !/^\s*at /.test(line))
    .map((line) => (line.length > 300 ? `${line.slice(0, 300)}…` : line))
    .slice(-lines)
    .join('\n')
}
