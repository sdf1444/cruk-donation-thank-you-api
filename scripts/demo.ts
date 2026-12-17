import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import { mockClient } from 'aws-sdk-client-mock';
import { DynamoDonationRepository, SnsThankYouPublisher } from '../src/aws-adapters';
import { createDonationHandler } from '../src/donation-handler';
import { DonationService } from '../src/donation-service';
import { makeEvent } from '../test/event-fixture';

async function main(): Promise<void> {
  const dynamoMock = mockClient(DynamoDBDocumentClient);
  const snsMock = mockClient(SNSClient);
  const conditionalFailure = Object.assign(new Error('Item already exists'), {
    name: 'ConditionalCheckFailedException',
  });

  dynamoMock.on(PutCommand)
    .resolvesOnce({})
    .resolvesOnce({})
    .resolvesOnce({})
    .rejectsOnce(conditionalFailure)
    .rejectsOnce(conditionalFailure);
  dynamoMock.on(QueryCommand)
    .resolvesOnce({ Count: 1 })
    .resolvesOnce({ Count: 2 })
    .resolvesOnce({ Count: 2 });
  snsMock.on(PublishCommand).resolves({ MessageId: 'message-1' });

  try {
    const documentClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
    const service = new DonationService(
      new DynamoDonationRepository(documentClient, 'donations'),
      new SnsThankYouPublisher(new SNSClient({}), 'topic-arn'),
    );
    const handler = createDonationHandler(service, { info: () => {}, error: console.error });
    const donations = [
      { userId: 'U1', donationId: 'D1' },
      { userId: 'U1', donationId: 'D2' },
      { userId: 'U1', donationId: 'D2' },
    ];

    console.log('Local simulation: AWS responses are mocked.');
    for (const [index, donation] of donations.entries()) {
      const event = makeEvent(JSON.stringify(donation));
      event.requestContext.requestId = `r${index + 1}`;
      const response = await handler(event);
      console.log(`${response.statusCode} ${response.body}`);
      if (response.statusCode !== 200 && response.statusCode !== 201) {
        process.exitCode = 1;
        break;
      }
    }
  } finally {
    dynamoMock.restore();
    snsMock.restore();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
