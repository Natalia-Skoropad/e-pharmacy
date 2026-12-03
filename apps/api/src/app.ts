import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import path from 'path';

import { env } from './config/env';
import { API_JSON_BODY_LIMITS } from './constants/http/request-body';

import { errorMiddleware } from './middlewares/http/error.middleware';
import { notFoundMiddleware } from './middlewares/http/notFound.middleware';
import { validateMutationOrigin } from './middlewares/security/origin.middleware';
import { attachRequestContext } from './middlewares/http/request-context.middleware';
import { attachPharmacySelection } from './middlewares/pharmacies/pharmacy-selection.middleware';

import { routes } from './routes';

//===============================================================

export const app = express();

const publicImagesPath = path.resolve(__dirname, '..', 'public', 'images');

//===============================================================

// Render and Vercel sit behind proxies and send X-Forwarded-* headers.
// Security rate-limit middleware uses req.ip as one of its distributed Mongo
// keys, so Express must trust the first deployment proxy to resolve client IPs
// correctly in production.
app.set('trust proxy', 1);

//===============================================================

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

//===============================================================

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || env.TRUSTED_APP_ORIGINS.includes(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error(`CORS blocked origin: ${origin}`));
    },

    credentials: true,
  })
);

//===============================================================

app.use(attachRequestContext);
app.use(attachPharmacySelection);
app.use(validateMutationOrigin);

//===============================================================

app.use(
  '/images',

  express.static(publicImagesPath, {
    immutable: true,
    maxAge: '30d',
  })
);

//===============================================================

// Large base64 document/attachment payloads are opt-in. All ordinary JSON
// requests use the much smaller standard limit so auth/cart/profile endpoints
// cannot make Express buffer tens of megabytes before route middleware runs.
for (const routePath of [
  '/auth/pharmacy-documents',
  '/pharmacies/me/documents',
  '/pharmacy-owners/me/documents',
  '/admin/employees/me/documents',
  '/product-requests',
  '/media/photos',
]) {
  app.use(
    routePath,
    express.json({ limit: API_JSON_BODY_LIMITS.documentUpload })
  );
}

//===================================================================

// The explicit multi-pharmacy upload endpoint is not under
// /pharmacies/me/documents. Opt this POST into the document budget before
// the global 1 MB parser or valid Base64 files are rejected with HTTP 413.
app.post(
  '/admin/products',
  express.json({ limit: API_JSON_BODY_LIMITS.documentUpload })
);

app.post(
  '/admin/products/documents',
  express.json({ limit: API_JSON_BODY_LIMITS.documentUpload })
);

app.patch(
  '/admin/products/:productId',
  express.json({ limit: API_JSON_BODY_LIMITS.documentUpload })
);

app.post(
  '/pharmacies/me/pharmacies/:pharmacyId/documents',
  express.json({ limit: API_JSON_BODY_LIMITS.documentUpload })
);

//===================================================================

// Profile photo updates are sent as a base64 data URL. A 450 KB image expands
// to roughly 600 KB in JSON, so the current-user PATCH route needs the normal
// profile budget before the smaller auth parser runs.
app.patch(
  '/auth/current',
  express.json({ limit: API_JSON_BODY_LIMITS.profileJson })
);

//===================================================================

// Auth payloads are intentionally much smaller than general business JSON.
// The registration document upload route above is parsed first with the
// document preset, so this middleware does not re-read its already-consumed
// request body.
app.use('/auth', express.json({ limit: API_JSON_BODY_LIMITS.smallJson }));

//===================================================================

app.use(express.json({ limit: API_JSON_BODY_LIMITS.standardJson }));

//===============================================================

app.use(routes);

//===============================================================

app.use(notFoundMiddleware);
app.use(errorMiddleware);
