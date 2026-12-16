import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from 'aws-lambda';
import { MAX_DONATION_ID_BYTES, MAX_USER_ID_BYTES } from './donation-keys';
import type { DonationResult } from './donation-service';

export interface DonationUseCase {
  recordDonation(userId: string, donationId: string): Promise<DonationResult>;
}

export type RequestLogger = Pick<Console, 'info' | 'error'>;

function jsonResponse(
  statusCode: number,
  body: Record<string, unknown>,
): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

export function createDonationHandler(
  service: DonationUseCase,
  logger: RequestLogger = console,
) {
  return async (
    event: APIGatewayProxyEventV2,
  ): Promise<APIGatewayProxyStructuredResultV2> => {
    const requestId = event.requestContext.requestId ?? 'unknown';

    function rejectRequest(statusCode: number, error: string, reason: string) {
      logger.info(JSON.stringify({
        event: 'donation_request_rejected',
        requestId,
        reason,
      }));
      return jsonResponse(statusCode, { error, requestId });
    }

    if (event.requestContext.http.method !== 'POST') {
      const response = rejectRequest(405, 'Method not allowed', 'invalid_method');
      return { ...response, headers: { ...response.headers, allow: 'POST' } };
    }

    let bodyText = event.body ?? '';

    if (event.isBase64Encoded) {
      bodyText = Buffer.from(bodyText, 'base64').toString('utf8');
    }

    let parsed: unknown;

    try {
      parsed = JSON.parse(bodyText);
    } catch {
      return rejectRequest(400, 'Invalid JSON body', 'invalid_json');
    }

    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return rejectRequest(400, 'Invalid request body', 'invalid_body');
    }

    const body = parsed as Record<string, unknown>;
    const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
    const donationId =
      typeof body.donationId === 'string' ? body.donationId.trim() : '';

    if (userId.length === 0 || donationId.length === 0) {
      return rejectRequest(
        400,
        'userId and donationId must be non-empty strings',
        'invalid_ids',
      );
    }

    if (
      Buffer.byteLength(userId, 'utf8') > MAX_USER_ID_BYTES ||
      Buffer.byteLength(donationId, 'utf8') > MAX_DONATION_ID_BYTES
    ) {
      return rejectRequest(
        400,
        `userId must be at most ${MAX_USER_ID_BYTES} UTF-8 bytes and donationId at most ${MAX_DONATION_ID_BYTES} UTF-8 bytes`,
        'ids_too_long',
      );
    }

    try {
      const result = await service.recordDonation(userId, donationId);

      logger.info(JSON.stringify({
        event: 'donation_request_processed',
        requestId,
        donationCount: result.donationCount,
        duplicate: result.duplicate,
        thankYouSent: result.thankYouSent,
      }));

      return jsonResponse(result.duplicate ? 200 : 201, {
        ...result,
        requestId,
      });
    } catch (error) {
      logger.error(JSON.stringify({
        event: 'donation_request_failed',
        requestId,
        errorName: error instanceof Error ? error.name : 'UnknownError',
      }));

      return jsonResponse(500, {
        error: 'Internal server error',
        requestId,
      });
    }
  };
}
