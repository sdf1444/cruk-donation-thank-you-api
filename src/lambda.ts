import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { SNSClient } from '@aws-sdk/client-sns';
import { DynamoDonationRepository, SnsThankYouPublisher } from './aws-adapters';
import { createDonationHandler } from './donation-handler';
import { DonationService } from './donation-service';

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

const documentClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const snsClient = new SNSClient({});

const service = new DonationService(
  new DynamoDonationRepository(
    documentClient,
    requiredEnv('DONATIONS_TABLE'),
  ),
  new SnsThankYouPublisher(
    snsClient,
    requiredEnv('THANK_YOU_TOPIC_ARN'),
  ),
);

export const handler = createDonationHandler(service);
