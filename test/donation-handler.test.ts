import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { createDonationHandler } from '../src/donation-handler';

function makeEvent(body: string): APIGatewayProxyEventV2 {
  return {
    body,
    isBase64Encoded: false,
    requestContext: {
      http: { method: 'POST' },
      requestId: 'request-123',
    },
  } as unknown as APIGatewayProxyEventV2;
}

const logger = {
  info: jest.fn(),
  error: jest.fn(),
};

describe('donation handler', () => {
  test('returns 201 for a new donation', async () => {
    const service = {
      recordDonation: jest.fn().mockResolvedValue({
        donationCount: 1,
        duplicate: false,
        thankYouSent: false,
      }),
    };

    const handler = createDonationHandler(service, logger);
    const result = await handler(
      makeEvent(JSON.stringify({ userId: 'U1', donationId: 'D1' })),
    );

    expect(result.statusCode).toBe(201);
    expect(JSON.parse(result.body ?? '{}').donationCount).toBe(1);
  });

  test.each([
    { userId: '  ', donationId: 'D1' },
    { userId: 'U1', donationId: '  ' },
  ])('rejects whitespace-only IDs', async (body) => {
    const service = { recordDonation: jest.fn() };
    const handler = createDonationHandler(service, logger);

    const result = await handler(makeEvent(JSON.stringify(body)));

    expect(result.statusCode).toBe(400);
    expect(service.recordDonation).not.toHaveBeenCalled();
  });

  test('accepts a base64-encoded body', async () => {
    const service = {
      recordDonation: jest.fn().mockResolvedValue({
        donationCount: 1,
        duplicate: false,
        thankYouSent: false,
      }),
    };
    const handler = createDonationHandler(service, logger);
    const body = Buffer.from(JSON.stringify({ userId: 'U1', donationId: 'D1' })).toString('base64');
    const event = makeEvent(body);
    event.isBase64Encoded = true;

    const result = await handler(event);

    expect(result.statusCode).toBe(201);
    expect(service.recordDonation).toHaveBeenCalledWith('U1', 'D1');
  });

  test('accepts IDs longer than 100 characters', async () => {
    const service = {
      recordDonation: jest.fn().mockResolvedValue({
        donationCount: 1,
        duplicate: false,
        thankYouSent: false,
      }),
    };
    const handler = createDonationHandler(service, logger);
    const userId = 'u'.repeat(101);
    const donationId = 'd'.repeat(101);

    const result = await handler(makeEvent(JSON.stringify({ userId, donationId })));

    expect(result.statusCode).toBe(201);
    expect(service.recordDonation).toHaveBeenCalledWith(userId, donationId);
  });

  test('returns 200 for a duplicate donation', async () => {
    const service = {
      recordDonation: jest.fn().mockResolvedValue({
        donationCount: 1,
        duplicate: true,
        thankYouSent: false,
      }),
    };

    const handler = createDonationHandler(service, logger);
    const result = await handler(
      makeEvent(JSON.stringify({ userId: 'U1', donationId: 'D1' })),
    );

    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body ?? '{}').duplicate).toBe(true);
  });

  test('returns a generic 500 and logs if the service fails', async () => {
    const service = {
      recordDonation: jest.fn().mockRejectedValue(new Error('private AWS detail')),
    };

    const handler = createDonationHandler(service, logger);
    const result = await handler(
      makeEvent(JSON.stringify({ userId: 'U1', donationId: 'D1' })),
    );

    expect(result.statusCode).toBe(500);
    expect(result.body).not.toContain('private AWS detail');
    expect(logger.error).toHaveBeenCalled();
  });

  test.each([
    ['malformed JSON', '{', 'POST', 400, 'invalid_json'],
    ['non-object body', '[]', 'POST', 400, 'invalid_body'],
    ['missing ID', '{"userId":"U1"}', 'POST', 400, 'invalid_ids'],
    ['unsupported method', '{}', 'GET', 405, 'invalid_method'],
  ])('logs a rejected request for %s', async (_case, body, method, statusCode, reason) => {
    const service = { recordDonation: jest.fn() };
    const logger = { info: jest.fn(), error: jest.fn() };
    const handler = createDonationHandler(service, logger);
    const event = makeEvent(body);
    event.requestContext.http.method = method;

    const result = await handler(event);

    expect(result.statusCode).toBe(statusCode);
    if (method === 'GET') {
      expect(result.headers).toEqual(expect.objectContaining({ allow: 'POST' }));
    }
    expect(service.recordDonation).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(JSON.parse(logger.info.mock.calls[0][0])).toEqual({
      event: 'donation_request_rejected',
      requestId: 'request-123',
      reason,
    });
  });
});
