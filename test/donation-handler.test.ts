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

  test('returns 400 for malformed JSON', async () => {
    const service = { recordDonation: jest.fn() };
    const handler = createDonationHandler(service, logger);

    const result = await handler(makeEvent('{'));

    expect(result.statusCode).toBe(400);
    expect(service.recordDonation).not.toHaveBeenCalled();
  });

  test('returns 400 when an ID is missing', async () => {
    const service = { recordDonation: jest.fn() };
    const handler = createDonationHandler(service, logger);

    const result = await handler(makeEvent(JSON.stringify({ userId: 'U1' })));

    expect(result.statusCode).toBe(400);
    expect(service.recordDonation).not.toHaveBeenCalled();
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
});
