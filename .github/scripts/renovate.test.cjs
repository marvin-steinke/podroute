const assert = require('node:assert/strict');
const { test } = require('node:test');
const { shouldRunRenovate } = require('./renovate.cjs');

const repo = { owner: 'owner', repo: 'podroute' };
const full_name = 'owner/podroute';
const appSlug = 'podroute-renovate';
const branch = 'renovate/actions-setup-go-7.x';
const sha = 'current-head';
const run = {
  id: 17, run_attempt: 2, event: 'pull_request', status: 'completed', conclusion: 'success',
  path: '.github/workflows/ci.yml', head_repository: { full_name }, head_branch: branch, head_sha: sha,
  pull_requests: [],
};
const pull = {
  base: { ref: 'main', repo: { full_name } },
  head: { ref: branch, repo: { full_name }, sha },
  user: { login: `${appSlug}[bot]`, type: 'Bot' },
};

function fixture({ ci = run, pulls = [pull], jobs = [{ name: 'CI Gate', conclusion: 'success' }] } = {}) {
  const rest = { pulls: { list() {} }, actions: { listJobsForWorkflowRunAttempt() {} } };
  const calls = [];
  const github = {
    rest,
    async paginate(method, args) {
      calls.push(args);
      if (method === rest.pulls.list) return pulls;
      if (method === rest.actions.listJobsForWorkflowRunAttempt) return jobs;
      throw new Error('Unexpected API call');
    },
  };
  return { github, context: { repo, payload: { workflow_run: ci } }, appSlug, calls };
}

test('successful CI finds the current bot PR even when workflow_run.pull_requests is empty', async () => {
  const input = fixture();
  assert.equal(await shouldRunRenovate(input), true);
  assert.deepEqual(input.calls, [
    { ...repo, state: 'open', base: 'main', head: `owner:${branch}`, per_page: 100 },
    { ...repo, run_id: 17, attempt_number: 2, per_page: 100 },
  ]);
});

test('untrusted or unsuccessful CI events do not look up PRs', async () => {
  for (const patch of [
    { event: 'push' }, { conclusion: 'failure' }, { conclusion: 'cancelled' },
    { head_repository: { full_name: 'fork/podroute' } }, { head_branch: 'feature' },
    { path: '.github/workflows/other.yml' },
  ]) {
    const input = fixture({ ci: { ...run, ...patch } });
    assert.equal(await shouldRunRenovate(input), false);
    assert.deepEqual(input.calls, []);
  }
});

test('stale CI, human PRs, and missing or ambiguous PRs cannot trigger Renovate', async () => {
  for (const pulls of [
    [], [pull, pull],
    [{ ...pull, head: { ...pull.head, sha: 'new-head' } }],
    [{ ...pull, user: { login: 'human', type: 'User' } }],
    [{ ...pull, base: { ...pull.base, ref: 'develop' } }],
    [{ ...pull, head: { ...pull.head, repo: { full_name: 'fork/podroute' } } }],
  ]) {
    const input = fixture({ pulls });
    assert.equal(await shouldRunRenovate(input), false);
    assert.equal(input.calls.length, 1);
  }
});

test('the triggering attempt must explicitly pass CI Gate', async () => {
  for (const jobs of [[], [{ name: 'CI Gate', conclusion: 'skipped' }]]) {
    assert.equal(await shouldRunRenovate(fixture({ jobs })), false);
  }
});
