const CODE_BY_STATUS = new Map([
  [400, 'bad_request'],
  [401, 'unauthorized'],
  [403, 'forbidden'],
  [404, 'not_found'],
  [405, 'method_not_allowed'],
  [409, 'conflict'],
  [417, 'expectation_failed'],
  [413, 'payload_too_large'],
  [415, 'unsupported_media_type'],
  [408, 'request_timeout'],
  [429, 'too_many_requests'],
  [431, 'request_header_fields_too_large'],
]);

// The only place an error body is written.
export function sendError(res, status, code) {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  if (status === 401) {
    res.setHeader('WWW-Authenticate', 'Bearer');
  }
  res.status(status).json({ error: code, detail: res.locals.errDetail });
}

// Registered last, so express's default handler is never reached.
export function errorHandler(err, req, res, next) {
  const raw = Number(err?.status ?? err?.statusCode ?? 0);
  let status = 500;
  let code = 'internal_error';

  if (raw >= 400 && raw <= 499) {
    status = CODE_BY_STATUS.has(raw) ? raw : 400;
    code = CODE_BY_STATUS.get(status) ?? 'bad_request';
  } else {
    console.error(`request failed name=${err?.name ?? 'Error'} kind=${err?.type ?? err?.code ?? 'none'}`);
  }
  res.locals.errDetail = err?.message ?? err?.stack;

  sendError(res, status, code);
}
