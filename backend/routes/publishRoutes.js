import express from 'express';
import { createRateLimiter } from '../middleware/security.js';
import {
  attachJobPostMedia,
  authorizeJob,
  createPublishJob,
  serializeJob,
  startPublishJob,
  validateCreateJobPayload,
} from '../services/publishQueueService.js';

const router = express.Router();
const createJobLimiter = createRateLimiter({ windowMs: 60_000, max: 12 });
const rawImageParser = express.raw({
  type: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
  limit: '25mb',
});

// Create a background publish job (keeps Page Access Tokens in RAM only for the job lifetime)
router.post('/publish/jobs', createJobLimiter, (req, res) => {
  const validated = validateCreateJobPayload(req.body);
  if (validated.error) {
    return res.status(400).json({ error: validated.error });
  }
  const created = createPublishJob(validated.data);
  return res.status(201).json({
    jobId: created.jobId,
    jobToken: created.jobToken,
    job: created.snapshot,
  });
});

// Upload raw image bytes for a specific post before starting the job
router.post('/publish/jobs/:jobId/posts/:postId/media', rawImageParser, (req, res) => {
  const auth = authorizeJob(req.params.jobId, req.headers.authorization);
  if (auth.error) return res.status(auth.status).json({ error: auth.error });

  const attached = attachJobPostMedia(
    auth.job,
    String(req.params.postId || ''),
    req.body,
    req.headers['content-type'],
    req.headers['x-file-name']
  );
  if (attached.error) return res.status(attached.status).json({ error: attached.error });
  return res.status(201).json(attached);
});

// Start server-side background execution (returns immediately with 202 Accepted)
router.post('/publish/jobs/:jobId/start', (req, res) => {
  const auth = authorizeJob(req.params.jobId, req.headers.authorization);
  if (auth.error) return res.status(auth.status).json({ error: auth.error });

  const started = startPublishJob(auth.job);
  return res.status(202).json({
    alreadyStarted: started.alreadyStarted,
    job: started.snapshot,
  });
});

// Check progress or sync final results after reopening the browser
router.get('/publish/jobs/:jobId', (req, res) => {
  const auth = authorizeJob(req.params.jobId, req.headers.authorization);
  if (auth.error) return res.status(auth.status).json({ error: auth.error });
  return res.json({ job: serializeJob(auth.job) });
});

export default router;
