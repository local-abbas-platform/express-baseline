import express from 'express';
import { sendError } from './errors.js';

const RESERVED_KEYS = ['__proto__', 'constructor', 'prototype'];

export const jsonParser = express.json({
  limit: 1024,
  strict: true,
  inflate: false,
  type: 'application/json',
});

// Runs before the parser, which leaves req.body undefined on a type mismatch.
export function requireJson(req, res, next) {
  if (req.is('application/json') !== 'application/json') {
    sendError(res, 415, 'unsupported_media_type');
    return;
  }
  next();
}

// Body keys must equal the allow-list exactly and every value must be a string.
export function validateShape(allowedKeys, rules) {
  const allowed = new Set(allowedKeys);
  return function validate(req, res, next) {
    const body = req.body;

    if (
      typeof body !== 'object' ||
      body === null ||
      Array.isArray(body) ||
      Object.getPrototypeOf(body) !== Object.prototype
    ) {
      sendError(res, 400, 'bad_request');
      return;
    }

    for (const name of RESERVED_KEYS) {
      if (Object.prototype.hasOwnProperty.call(body, name)) {
        sendError(res, 400, 'bad_request');
        return;
      }
    }

    const keys = Object.keys(body);
    if (keys.length !== allowed.size || !keys.every((key) => allowed.has(key))) {
      sendError(res, 400, 'bad_request');
      return;
    }

    for (const [name, accepts] of Object.entries(rules)) {
      const value = body[name];
      if (typeof value !== 'string' || !accepts(value)) {
        sendError(res, 400, 'bad_request');
        return;
      }
    }

    next();
  };
}
