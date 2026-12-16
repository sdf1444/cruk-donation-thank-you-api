import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import {
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
  type QueryCommandInput,
} from '@aws-sdk/lib-dynamodb';
import { DONATION_KEY_PREFIX } from './donation-keys';
import type {
  DonationRepository,
  ThankYouPublisher,
} from './donation-service';

function isConditionalFailure(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.name === 'ConditionalCheckFailedException'
  );
}

export class DynamoDonationRepository implements DonationRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {}

  async recordDonation(
    userId: string,
    donationId: string,
  ): Promise<{ donationCount: number; duplicate: boolean }> {
    try {
      await this.client.send(
        new PutCommand({
          TableName: this.tableName,
          Item: {
            userId,
            donationId: `${DONATION_KEY_PREFIX}${donationId}`,
            createdAt: new Date().toISOString(),
          },
          ConditionExpression:
            'attribute_not_exists(#userId) AND attribute_not_exists(#donationId)',
          ExpressionAttributeNames: {
            '#userId': 'userId',
            '#donationId': 'donationId',
          },
        }),
      );
    } catch (error) {
      if (!isConditionalFailure(error)) throw error;

      return {
        donationCount: await this.countDonations(userId),
        duplicate: true,
      };
    }

    return {
      donationCount: await this.countDonations(userId),
      duplicate: false,
    };
  }

  async claimThankYou(userId: string): Promise<boolean> {
    try {
      await this.client.send(
        new PutCommand({
          TableName: this.tableName,
          Item: {
            userId,
            donationId: 'THANK_YOU_SENT',
            createdAt: new Date().toISOString(),
          },
          ConditionExpression:
            'attribute_not_exists(#userId) AND attribute_not_exists(#donationId)',
          ExpressionAttributeNames: {
            '#userId': 'userId',
            '#donationId': 'donationId',
          },
        }),
      );

      return true;
    } catch (error) {
      if (isConditionalFailure(error)) return false;
      throw error;
    }
  }

  private async countDonations(userId: string): Promise<number> {
    let count = 0;
    let startKey: QueryCommandInput['ExclusiveStartKey'];

    do {
      const page = await this.client.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression:
            '#userId = :userId AND begins_with(#donationId, :prefix)',
          ExpressionAttributeNames: {
            '#userId': 'userId',
            '#donationId': 'donationId',
          },
          ExpressionAttributeValues: {
            ':userId': userId,
            ':prefix': DONATION_KEY_PREFIX,
          },
          Select: 'COUNT',
          ConsistentRead: true,
          ExclusiveStartKey: startKey,
        }),
      );

      count += page.Count ?? 0;
      startKey = page.LastEvaluatedKey;
    } while (startKey);

    return count;
  }
}

export class SnsThankYouPublisher implements ThankYouPublisher {
  constructor(
    private readonly client: SNSClient,
    private readonly topicArn: string,
  ) {}

  async publishThankYou(
    userId: string,
    donationCount: number,
  ): Promise<void> {
    await this.client.send(
      new PublishCommand({
        TopicArn: this.topicArn,
        Message: JSON.stringify({
          type: 'donor-thank-you',
          userId,
          donationCount,
          message: 'Thank you for your continued support!',
        }),
      }),
    );
  }
}
