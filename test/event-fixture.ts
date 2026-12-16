import type { APIGatewayProxyEventV2 } from 'aws-lambda';

export function makeEvent(body: string): APIGatewayProxyEventV2 {
  return {
    version: '2.0',
    routeKey: 'POST /donations',
    rawPath: '/donations',
    rawQueryString: '',
    headers: {},
    body,
    isBase64Encoded: false,
    requestContext: {
      accountId: '123456789012',
      apiId: 'api-123',
      domainName: 'example.com',
      domainPrefix: 'api',
      http: {
        method: 'POST',
        path: '/donations',
        protocol: 'HTTP/1.1',
        sourceIp: '127.0.0.1',
        userAgent: 'test',
      },
      requestId: 'request-123',
      routeKey: 'POST /donations',
      stage: '$default',
      time: '01/Jan/2026:00:00:00 +0000',
      timeEpoch: 1767225600000,
    },
  };
}
