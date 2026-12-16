export interface DonationRepository {
  recordDonation(
    userId: string,
    donationId: string,
  ): Promise<{ donationCount: number; duplicate: boolean }>;

  // Only one concurrent request should successfully claim a user's thank-you.
  claimThankYou(userId: string): Promise<boolean>;
}

export interface ThankYouPublisher {
  publishThankYou(userId: string, donationCount: number): Promise<void>;
}

export interface DonationResult {
  donationCount: number;
  duplicate: boolean;
  thankYouSent: boolean;
}

export class DonationService {
  constructor(
    private readonly repository: DonationRepository,
    private readonly publisher: ThankYouPublisher,
  ) {}

  async recordDonation(
    userId: string,
    donationId: string,
  ): Promise<DonationResult> {
    const recorded = await this.repository.recordDonation(userId, donationId);

    if (recorded.duplicate || recorded.donationCount < 2) {
      return { ...recorded, thankYouSent: false };
    }

    const claimed = await this.repository.claimThankYou(userId);

    if (!claimed) {
      return { ...recorded, thankYouSent: false };
    }

    await this.publisher.publishThankYou(userId, recorded.donationCount);

    return { ...recorded, thankYouSent: true };
  }
}
