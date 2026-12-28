# Hackathon evidence checks

The worker screens one eligible entry per minute during judging. Organisers can request a deeper follow-up after the quick screen or retry a failed attempt. Queued work has priority. Refresh the submission to see results. Eligible assigned judges can read the questions alongside their own scorecard. People verify evidence, contact teams, score and decide advancement. Nothing is sent to builders automatically.

## Enable one stage

1. Keep the hackathon AI flag off. Set HACKATHON_AI_STAGE_ID on web and worker. Review the event, ordered criterion names, descriptions and weights with the privacy owner. Remove personal data and confidential instructions from the rubric. The provider also gets five booleans for demo links, source repositories, deployment addresses, build disclosure and video. It cannot inspect the work. No project text, IDs, links, team details, answers, scores or review text go into the prompt.
2. Obtain explicit privacy and zero data retention approval for this use and route. Configure the shared AI endpoint, model, credentials and expiring AI_ZDR_ROUTE on both services. Use the existing worker check in /admin/ai-inference. The exact current route must pass. Grants settings remain independent.
3. After approval, copy the stage fingerprint from /admin/ai-inference to HACKATHON_AI_APPROVAL. Set positive integer HACKATHON_AI_SCREEN_LIMIT and HACKATHON_AI_DEEP_LIMIT on both services. Each is a lifetime stage attempt cap, including failed attempts and retries. The fingerprint pins the stage, rubric and outbound policy. It does not grant consent. Bump the policy version for changes to instructions or outbound fields and obtain new approval.
4. Enable hackathon AI in /admin/flags. Only active submissions with sealed versions in a published event and hackathon qualify. A changed rubric pauses processing. Entry, version or model changes invalidate previous results. Closing judging or publishing results hides notes and stops new calls.

## Pause and recovery

Disable the flag first. An already dispatched request cannot be recalled. The worker rechecks before saving. Queued work can resume if the same configuration is re-enabled. A running attempt left behind for two minutes is marked failed on the next active run. Review failures in /admin/jobs, correct the configuration and retry from the submission. A retry consumes another attempt. Old results stay attached to their entry until deletion. Roll back worker and web with the additive migration in place.

## Local verification

Use a disposable empty PostgreSQL database whose name ends in _test. Apply migrations with pnpm db:migrate:deploy using that DATABASE_URL. Set HACKATHON_TEST_DATABASE_URL to the same database and run pnpm exec vitest run tests/hackathon-ai.test.ts. The tests replace provider HTTP with synthetic responses.
