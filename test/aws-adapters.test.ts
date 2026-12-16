import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import { mockClient } from 'aws-sdk-client-mock';
import {
  DynamoDonationRepository,
  SnsThankYouPublisher,
} from '../src/aws-adapters';

const dynamoMock = mockClient(DynamoDBDocumentClient);
const snsMock = mockClient(SNSClient);

function makeRepository() {
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  return new DynamoDonationRepository(client, 'donations');
}

beforeEach(() => {
  dynamoMock.reset();
  snsMock.reset();
});

test('stores a donation and returns its count', async () => {
  dynamoMock.on(PutCommand).resolves({});
  dynamoMock.on(QueryCommand).resolves({ Count: 2 });

  const repository = makeRepository();

  const result = await repository.recordDonation('U1', 'D2');

  expect(result).toEqual({ donationCount: 2, duplicate: false });

  const putCall = dynamoMock.commandCalls(PutCommand)[0];
  expect(putCall.args[0].input).toMatchObject({
    TableName: 'donations',
    Item: { userId: 'U1', donationId: 'DONATION#D2' },
    ConditionExpression: expect.stringMatching(/attribute_not_exists/i),
  });
});

test('treats a conditional write failure as a duplicate', async () => {
  const duplicateError = Object.assign(new Error('duplicate'), {
    name: 'ConditionalCheckFailedException',
  });

  dynamoMock.on(PutCommand).rejects(duplicateError);
  dynamoMock.on(QueryCommand).resolves({ Count: 1 });

  const repository = makeRepository();

  await expect(repository.recordDonation('U1', 'D1')).resolves.toEqual({
    donationCount: 1,
    duplicate: true,
  });
});

test('claims the thank-you marker', async () => {
  dynamoMock.on(PutCommand).resolves({});

  const repository = makeRepository();

  await expect(repository.claimThankYou('U1')).resolves.toBe(true);

  const putCall = dynamoMock.commandCalls(PutCommand)[0];
  expect(putCall.args[0].input.ConditionExpression).toEqual(
    expect.stringMatching(/attribute_not_exists/i),
  );
});

test('does not claim a thank-you marker that already exists', async () => {
  const duplicateError = Object.assign(new Error('already claimed'), {
    name: 'ConditionalCheckFailedException',
  });
  dynamoMock.on(PutCommand).rejects(duplicateError);

  const repository = makeRepository();

  await expect(repository.claimThankYou('U1')).resolves.toBe(false);
});

test('propagates unexpected DynamoDB write errors', async () => {
  const error = new Error('DynamoDB unavailable');
  dynamoMock.on(PutCommand).rejects(error);

  const repository = makeRepository();

  await expect(repository.recordDonation('U1', 'D1')).rejects.toThrow(error);
});

test('counts donations across DynamoDB query pages', async () => {
  const lastKey = { userId: 'U1', donationId: 'DONATION#D1' };
  dynamoMock.on(PutCommand).resolves({});
  dynamoMock.on(QueryCommand)
    .resolvesOnce({ Count: 1, LastEvaluatedKey: lastKey })
    .resolvesOnce({ Count: 1 });

  const repository = makeRepository();

  await expect(repository.recordDonation('U1', 'D2')).resolves.toEqual({
    donationCount: 2,
    duplicate: false,
  });
  const queries = dynamoMock.commandCalls(QueryCommand);
  expect(queries).toHaveLength(2);
  expect(queries[1].args[0].input.ExclusiveStartKey).toEqual(lastKey);
});

test('publishes the expected message to the SNS topic', async () => {
  snsMock.on(PublishCommand).resolves({ MessageId: 'message-1' });

  const publisher = new SnsThankYouPublisher(new SNSClient({}), 'topic-arn');

  await publisher.publishThankYou('U1', 2);

  const call = snsMock.commandCalls(PublishCommand)[0];
  expect(call.args[0].input.TopicArn).toBe('topic-arn');
  expect(JSON.parse(call.args[0].input.Message ?? '{}')).toEqual({
    type: 'donor-thank-you',
    userId: 'U1',
    donationCount: 2,
  });
});

test('propagates SNS publish errors', async () => {
  const error = new Error('SNS unavailable');
  snsMock.on(PublishCommand).rejects(error);

  const publisher = new SnsThankYouPublisher(new SNSClient({}), 'topic-arn');

  await expect(publisher.publishThankYou('U1', 2)).rejects.toThrow(error);
});
