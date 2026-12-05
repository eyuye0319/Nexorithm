import rateLimit from 'express-rate-limit';
import { config } from '../config/env.js';

const make = (windowMs, limit) =>
  rateLimit({
    windowMs,
    limit: config.isTest ? 10_000 : limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'rate_limited', message: 'Too many requests. Please wait and try again.' },
  });

export const globalLimiter = make(60_000, 300);
export const authLimiter = make(15 * 60_000, 20);
export const codeLimiter = make(15 * 60_000, 10);
export const reportLimiter = make(60 * 60_000, 10);
export const chatLimiter = make(60_000, 15);
export const emergencyLimiter = make(10 * 60_000, 5);
export const trackLimiter = make(15 * 60_000, 30);
export const contactLimiter = make(60 * 60_000, 5);
