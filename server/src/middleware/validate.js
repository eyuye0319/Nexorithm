import { badRequest } from '../lib/errors.js';

/** Validate req[part] against a zod schema and replace it with the parsed (sanitised) value. */
export const validate = (schema, part = 'body') => (req, _res, next) => {
  const r = schema.safeParse(req[part]);
  if (!r.success) {
    const details = r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return next(badRequest('validation_failed', 'Invalid input', details));
  }
  if (part === 'query') req.validQuery = r.data;
  else req[part] = r.data;
  next();
};
