import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import { mockClient } from 'aws-sdk-client-mock';
import { DynamoDonationRepository, SnsThankYouPublisher } from '../src/aws-adapters';
import { createDonationHandler } from '../src/donation-handler';
import { DonationService } from '../src/donation-service';
import { makeEvent } from './event-fixture';

const dynamoMock = mockClient(DynamoDBDocumentClient);
const snsMock = mockClient(SNSClient);

afterAll(() => {
  dynamoMock.restore();
  snsMock.restore();
});

test('publishes a thank-you message after two donations through the API', async () => {
  dynamoMock.on(PutCommand).resolves({});
  dynamoMock.on(QueryCommand)
    .resolvesOnce({ Count: 1 })
    .resolvesOnce({ Count: 2 })
    .resolvesOnce({ Count: 2 });
  snsMock.on(PublishCommand).resolves({ MessageId: 'message-1' });

  const documentClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const service = new DonationService(
    new DynamoDonationRepository(documentClient, 'donations'),
    new SnsThankYouPublisher(new SNSClient({}), 'topic-arn'),
  );
  const handler = createDonationHandler(service, { info: jest.fn(), error: jest.fn() });

  const first = await handler(makeEvent(JSON.stringify({ userId: 'U1', donationId: 'D1' })));

  expect(first.statusCode).toBe(201);
  expect(JSON.parse(first.body ?? '{}').thankYouSent).toBe(false);
  expect(snsMock.commandCalls(PublishCommand)).toHaveLength(0);

  const second = await handler(makeEvent(JSON.stringify({ userId: 'U1', donationId: 'D2' })));

  expect(second.statusCode).toBe(201);
  expect(JSON.parse(second.body ?? '{}').thankYouSent).toBe(true);
  const published = snsMock.commandCalls(PublishCommand);
  expect(published).toHaveLength(1);
  expect(published[0].args[0].input.TopicArn).toBe('topic-arn');
  expect(JSON.parse(published[0].args[0].input.Message ?? '{}')).toEqual({
    type: 'donor-thank-you',
    userId: 'U1',
    donationCount: 2,
    message: 'Thank you for your continued support!',
  });

  const conditionalFailure = Object.assign(new Error('Item already exists'), {
    name: 'ConditionalCheckFailedException',
  });
  dynamoMock.on(PutCommand).rejects(conditionalFailure);
  const duplicate = await handler(makeEvent(JSON.stringify({ userId: 'U1', donationId: 'D2' })));

  expect(duplicate.statusCode).toBe(200);
  expect(JSON.parse(duplicate.body ?? '{}')).toEqual({
    donationCount: 2,
    duplicate: true,
    thankYouSent: false,
    requestId: 'request-123',
  });
  expect(snsMock.commandCalls(PublishCommand)).toHaveLength(1);
});