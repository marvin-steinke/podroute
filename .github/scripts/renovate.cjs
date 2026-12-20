async function shouldRunRenovate({ github, context, appSlug }) {
  const run = context.payload.workflow_run;
  const repo = context.repo;
  const repository = `${repo.owner}/${repo.repo}`;
  if (run.event !== 'pull_request' || run.status !== 'completed' || run.conclusion !== 'success' ||
      run.path !== '.github/workflows/ci.yml' || run.head_repository?.full_name !== repository ||
      !run.head_branch?.startsWith('renovate/') || !run.head_sha) return false;

  if (!appSlug || !/^[a-z0-9][a-z0-9-]*$/.test(appSlug)) {
    throw new Error('Set RENOVATE_APP_SLUG to the installed Renovate GitHub App slug without [bot]');
  }

  const pulls = await github.paginate(github.rest.pulls.list, {
    ...repo, state: 'open', base: 'main', head: `${repo.owner}:${run.head_branch}`, per_page: 100,
  });
  if (pulls.length !== 1) return false;
  const [pull] = pulls;
  if (pull.base.repo?.full_name !== repository || pull.base.ref !== 'main' ||
      pull.head.repo?.full_name !== repository || pull.head.ref !== run.head_branch ||
      pull.head.sha !== run.head_sha || pull.user?.login !== `${appSlug}[bot]` ||
      pull.user?.type !== 'Bot') return false;

  const jobs = await github.paginate(github.rest.actions.listJobsForWorkflowRunAttempt, {
    ...repo, run_id: run.id, attempt_number: run.run_attempt, per_page: 100,
  });
  return jobs.some(job => job.name === 'CI Gate' && job.conclusion === 'success');
}

module.exports = { shouldRunRenovate };
